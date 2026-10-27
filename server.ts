import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { Readable } from 'stream';
import { detectPlatform, resolveMediaUrl } from './server/extractors.ts';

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
    const { url, format = 'video', quality = 'best' } = req.body;

    if (!url || typeof url !== 'string' || !url.trim()) {
      return res.status(400).json({ success: false, error: 'Por favor, insira uma URL válida.' });
    }

    const cleanUrl = url.trim();
    const mode = format === 'audio' ? 'audio' : 'auto';

    console.log(`[pornhub3.0] Resolving: ${cleanUrl} (mode: ${mode}, quality: ${quality})`);
    const media = await resolveMediaUrl(cleanUrl, mode);

    if (!media || (!media.directVideoUrl && (!media.qualities || media.qualities.length === 0))) {
      return res.status(422).json({
        success: false,
        error: 'Não foi possível extrair o vídeo ou áudio deste link. Verifique se a postagem é pública ou tente outro link.'
      });
    }

    // Attach same-origin streaming proxy paths
    const proxyVideoUrl = `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&filename=${encodeURIComponent(media.title + '.mp4')}`;
    const proxyAudioUrl = media.audioUrl
      ? `/api/proxy?url=${encodeURIComponent(media.audioUrl)}&filename=${encodeURIComponent(media.title + '.mp3')}`
      : `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&filename=${encodeURIComponent(media.title + '.mp3')}&asAudio=true`;

    return res.json({
      success: true,
      media: {
        ...media,
        proxyVideoUrl,
        proxyAudioUrl,
        qualities: (media.qualities || []).map((q) => ({
          ...q,
          proxyUrl: `/api/proxy?url=${encodeURIComponent(q.url)}&filename=${encodeURIComponent(media.title + `_${q.quality}.mp4`)}`
        }))
      }
    });
  } catch (err: any) {
    console.error('[pornhub3.0] Error resolving media:', err);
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

// Streaming & Direct File Download Proxy (Supports Range requests and downloads)
app.all('/api/proxy', async (req, res) => {
  try {
    // Safely extract single string targetUrl
    const rawUrl = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url;
    const targetUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';

    if (!targetUrl) {
      return res.status(400).send('URL necessária.');
    }

    // Safely extract single string filename, handling arrays if parameter was repeated
    const rawFilename = Array.isArray(req.query.filename)
      ? req.query.filename[req.query.filename.length - 1]
      : req.query.filename;
    let filename = typeof rawFilename === 'string' && rawFilename.trim()
      ? rawFilename.trim()
      : 'pornhub3.0_video.mp4';

    // Ensure filename is guaranteed to be a primitive string
    filename = String(filename);

    const isDownload = req.query.download === 'true' || req.query.download === '1';
    const isAudioParam = req.query.asAudio === 'true' || req.query.asAudio === '1';
    const isAudio = isAudioParam || filename.toLowerCase().endsWith('.mp3');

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
    console.error('[pornhub3.0] Proxy error:', err);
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
