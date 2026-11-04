import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Readable } from 'stream';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { detectPlatform, resolveMediaUrl, ensureStandaloneYtDlp } from './server/extractors.ts';

const execFileAsync = promisify(execFile);

// Verify yt-dlp is standalone ELF binary on server start
try {
  ensureStandaloneYtDlp();
} catch {}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());

// CORS & Security headers
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, HEAD');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Range, Authorization');
  res.header('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, Content-Disposition');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    name: 'pornhub3.0',
    version: '3.0.0',
    tagline: 'High-Speed Multimedia Engine',
    authRequired: false,
    paymentsEnabled: false,
    directDownloads: true,
    timestamp: new Date().toISOString()
  });
});

// Samples for 1-click test
app.get('/api/samples', (req, res) => {
  res.json([
    {
      title: 'Big Buck Bunny (Direct HD MP4)',
      platform: 'direct',
      platformLabel: 'Direct MP4',
      url: 'https://www.w3schools.com/html/mov_bbb.mp4'
    },
    {
      title: 'Sintel Open Movie Trailer (HD 720p)',
      platform: 'direct',
      platformLabel: 'Direct HD',
      url: 'https://media.w3.org/2010/05/sintel/trailer.mp4'
    },
    {
      title: 'Sample Video 960x540 (High Speed)',
      platform: 'direct',
      platformLabel: 'Direct 540p',
      url: 'https://filesamples.com/samples/video/mp4/sample_960x540.mp4'
    }
  ]);
});

// Core Resolve / Download endpoint
app.post(['/api/resolve', '/api/download'], async (req, res) => {
  try {
    const { url, format = 'video', quality = 'best', mode: reqMode } = req.body || {};

    if (!url || typeof url !== 'string' || !url.trim()) {
      return res.status(400).json({ success: false, error: 'Por favor, insira uma URL válida.' });
    }

    const cleanUrl = url.trim();
    const mode = (reqMode === 'audio' || format === 'audio') ? 'audio' : 'auto';

    console.log(`[pornhub3.0] Resolving: ${cleanUrl} (mode: ${mode}, quality: ${quality})`);
    const media = await resolveMediaUrl(cleanUrl, mode);

    if (!media || (!media.directVideoUrl && (!media.qualities || media.qualities.length === 0))) {
      return res.status(422).json({
        success: false,
        error: 'Não foi possível extrair o vídeo ou áudio deste link. Verifique se a postagem é pública ou tente outro link.'
      });
    }

    // Attach same-origin streaming proxy paths
    const isSpecialSource = cleanUrl.includes('youtube.com') || cleanUrl.includes('youtu.be') || media.platform === 'youtube' || media.botChallenge || !media.directVideoUrl?.startsWith('http') || media.directVideoUrl?.includes('/embed/');
    const topQuality = (media.qualities && media.qualities.length > 0) ? media.qualities[0].quality : '1080p';

    const proxyVideoUrl = isSpecialSource
      ? `/api/proxy?source=${encodeURIComponent(cleanUrl)}&quality=${encodeURIComponent(topQuality)}&filename=${encodeURIComponent(media.title + '.mp4')}&download=true`
      : `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&filename=${encodeURIComponent(media.title + '.mp4')}`;

    const proxyAudioUrl = isSpecialSource
      ? `/api/proxy?source=${encodeURIComponent(cleanUrl)}&asAudio=true&filename=${encodeURIComponent(media.title + '.mp3')}&download=true`
      : (media.audioUrl
          ? `/api/proxy?url=${encodeURIComponent(media.audioUrl)}&filename=${encodeURIComponent(media.title + '.mp3')}`
          : `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&filename=${encodeURIComponent(media.title + '.mp3')}&asAudio=true`);

    return res.json({
      success: true,
      media: {
        ...media,
        proxyVideoUrl,
        proxyAudioUrl,
        qualities: (media.qualities || []).map((q) => ({
          ...q,
          proxyUrl: isSpecialSource
            ? `/api/proxy?source=${encodeURIComponent(cleanUrl)}&quality=${encodeURIComponent(q.quality)}&filename=${encodeURIComponent(media.title + `_${q.quality}.mp4`)}&download=true`
            : `/api/proxy?url=${encodeURIComponent(q.url)}&filename=${encodeURIComponent(media.title + `_${q.quality}.mp4`)}`
        }))
      }
    });
  } catch (err: any) {
    console.log('[pornhub3.0] Resolve media issue:', err?.message || err);
    return res.status(500).json({
      success: false,
      error: 'Erro interno ao processar download. Tente novamente em alguns instantes.'
    });
  }
});

// Batch download resolver
app.post('/api/batch', async (req, res) => {
  try {
    const { urls } = req.body;
    if (!Array.isArray(urls) || urls.length === 0) {
      return res.status(400).json({ success: false, error: 'Lista de URLs necessária.' });
    }

    const cleanUrls = urls.filter((u) => typeof u === 'string' && u.trim()).slice(0, 15);
    const results = await Promise.allSettled(
      cleanUrls.map(async (u) => {
        const item = await resolveMediaUrl(u);
        if (!item) throw new Error('Não encontrado');
        return item;
      })
    );

    const items = results.map((r, i) => {
      if (r.status === 'fulfilled') {
        const media = r.value;
        return {
          url: cleanUrls[i],
          success: true,
          media: {
            ...media,
            proxyVideoUrl: `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&filename=${encodeURIComponent(media.title + '.mp4')}`
          }
        };
      } else {
        return {
          url: cleanUrls[i],
          success: false,
          error: 'Falha ao processar link'
        };
      }
    });

    res.json({ success: true, items });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Streaming & Direct File Download Proxy (Supports Range requests and high-definition yt-dlp downloads)
app.all('/api/proxy', async (req, res) => {
  try {
    const rawSource = Array.isArray(req.query.source) ? req.query.source[0] : req.query.source;
    const sourceUrl = typeof rawSource === 'string' ? rawSource.trim() : '';

    const rawUrl = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url;
    const targetUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';

    // Safely extract single string filename, handling arrays if parameter was repeated
    const rawFilename = Array.isArray(req.query.filename)
      ? req.query.filename[req.query.filename.length - 1]
      : req.query.filename;
    let filename = typeof rawFilename === 'string' && rawFilename.trim()
      ? rawFilename.trim()
      : 'pornhub3.0_video.mp4';

    filename = String(filename);

    const isDownload = req.query.download === 'true' || req.query.download === '1';
    const isAudioParam = req.query.asAudio === 'true' || req.query.asAudio === '1';
    const isAudio = isAudioParam || filename.toLowerCase().endsWith('.mp3');

    // 1. If sourceUrl is provided (e.g. YouTube or platform requiring high-definition server merge)
    if (sourceUrl) {
      const YTDLP_PATH = path.resolve(process.cwd(), 'bin/yt-dlp');
      const ext = isAudio ? 'mp3' : 'mp4';
      const tmpFile = path.resolve('/tmp', `ph3_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`);
      const rawQuality = Array.isArray(req.query.quality) ? req.query.quality[0] : req.query.quality;
      const qualityStr = typeof rawQuality === 'string' ? rawQuality.toLowerCase() : '1080p';

      const height = qualityStr.includes('720') ? 720 : qualityStr.includes('480') ? 480 : qualityStr.includes('360') ? 360 : 1080;

      const nodePath = process.execPath;
      const commonArgs: string[] = [];
      if (nodePath && fs.existsSync(nodePath)) {
        commonArgs.push('--js-runtimes', `node:${nodePath}`);
      }
      if (fs.existsSync('/usr/bin/ffmpeg')) {
        commonArgs.push('--ffmpeg-location', '/usr/bin/ffmpeg');
      }

      const args = isAudio
        ? [
            ...commonArgs,
            '-x', '--audio-format', 'mp3',
            '--audio-quality', '0',
            '-o', tmpFile,
            sourceUrl
          ]
        : [
            ...commonArgs,
            '-f', `bv*[height<=${height}][ext=mp4]+ba[ext=m4a]/b[height<=${height}][ext=mp4]/b[height<=${height}]/best`,
            '-o', tmpFile,
            sourceUrl
          ];

      try {
        await execFileAsync(YTDLP_PATH, args, { timeout: 45000 });
        if (fs.existsSync(tmpFile)) {
          const safeFilename = filename.replace(/["\r\n/\\]/g, '_').trim() || (isAudio ? 'pornhub3.0_audio.mp3' : 'pornhub3.0_video.mp4');
          res.setHeader('Content-Type', isAudio ? 'audio/mpeg' : 'video/mp4');
          res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFilename)}"`);
          return res.sendFile(tmpFile, () => {
            try { fs.unlinkSync(tmpFile); } catch {}
          });
        }
      } catch (err: any) {
        console.warn('[pornhub3.0] yt-dlp proxy download failed, falling back:', err?.message || err);
        try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
        if (sourceUrl.includes('youtube.com') || sourceUrl.includes('youtu.be')) {
          return res.redirect(sourceUrl);
        }
      }
    }

    if (!targetUrl) {
      return res.status(400).send('URL necessária.');
    }

    const headers: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      'Accept': '*/*'
    };

    // Forward range header for normal video streams (skip for one-shot streaming tunnels like cobalt)
    const isTunnel = targetUrl.includes('/tunnel?') || targetUrl.includes('cobalt') || targetUrl.includes('otomir23.me');
    if (req.headers.range && !isTunnel) {
      headers['Range'] = req.headers.range;
    }

    // Pass appropriate referer to avoid hotlink blocks
    try {
      const u = new URL(targetUrl);
      headers['Referer'] = `${u.protocol}//${u.hostname}/`;
    } catch {}

    // Upstream fetch: always GET upstream because several CDNs reject HEAD requests with 401/405
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(35000)
    });

    if (!upstream.ok && upstream.status !== 206) {
      return res.redirect(targetUrl);
    }

    // Set response headers
    res.status(upstream.status);
    const upstreamContentType = upstream.headers.get('content-type');
    const defaultContentType = isAudio ? 'audio/mpeg' : 'video/mp4';
    const contentType = upstreamContentType && !upstreamContentType.includes('application/octet-stream')
      ? upstreamContentType
      : defaultContentType;
    res.setHeader('Content-Type', contentType);

    const contentLength = upstream.headers.get('content-length') || upstream.headers.get('estimated-content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    const acceptRanges = upstream.headers.get('accept-ranges') || 'bytes';
    res.setHeader('Accept-Ranges', acceptRanges);

    if (isDownload) {
      const safeFilename = filename.replace(/["\r\n/\\]/g, '_').trim() || (isAudio ? 'pornhub3.0_audio.mp3' : 'pornhub3.0_video.mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFilename)}"`);
    } else {
      res.setHeader('Content-Disposition', 'inline');
    }

    if (req.method === 'HEAD') {
      return res.end();
    }

    // Stream upstream body using Readable.fromWeb
    if (upstream.body) {
      const nodeStream = Readable.fromWeb(upstream.body as any);
      nodeStream.on('error', (err) => {
        console.warn('Stream pipe error:', err.message);
        if (!res.headersSent) res.status(500).end();
      });
      res.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (err: any) {
    console.log('[pornhub3.0] Proxy note:', err?.message || err);
    if (!res.headersSent) {
      res.status(502).send('Falha ao transmitir mídia.');
    }
  }
});

// Setup Vite middleware in dev or static files in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[pornhub3.0] Engine online at http://localhost:${PORT}`);
  });
}

startServer();
