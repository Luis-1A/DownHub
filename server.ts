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

// Rule 8: Mandatory technical validation helper before delivering media
async function validateMediaFile(
  filePath: string,
  isAudio = false,
  expectAudio = true
): Promise<{ valid: boolean; error?: string; width?: number; height?: number; hasAudio?: boolean }> {
  try {
    if (!fs.existsSync(filePath)) {
      return { valid: false, error: 'Arquivo temporário não foi gerado.' };
    }
    const stat = fs.statSync(filePath);
    if (stat.size < 4096) {
      // Check if it's HTML text returned instead of media
      const headBuf = Buffer.alloc(Math.min(stat.size, 1024));
      const fd = fs.openSync(filePath, 'r');
      fs.readSync(fd, headBuf, 0, headBuf.length, 0);
      fs.closeSync(fd);
      const str = headBuf.toString('utf-8').toLowerCase();
      if (str.includes('<!doctype') || str.includes('<html') || str.includes('<head') || str.includes('access denied')) {
        return { valid: false, error: 'A publicação retornou resposta HTML protegida em vez do arquivo de mídia.' };
      }
      return { valid: false, error: 'Arquivo incompleto ou corrompido.' };
    }

    // Inspect container and streams using ffprobe
    const { stdout } = await execFileAsync('/usr/bin/ffprobe', [
      '-v', 'error',
      '-show_entries', 'stream=codec_type,codec_name,width,height',
      '-show_entries', 'format=format_name,duration,size',
      '-of', 'json',
      filePath
    ], { timeout: 10000 });

    const info = JSON.parse(stdout);
    const streams = info.streams || [];
    const hasVideo = streams.some((s: any) => s.codec_type === 'video');
    const hasAudioStream = streams.some((s: any) => s.codec_type === 'audio');
    const videoStream = streams.find((s: any) => s.codec_type === 'video');

    if (isAudio && !hasAudioStream) {
      return { valid: false, error: 'Nenhuma faixa de áudio válida foi encontrada no arquivo gerado.' };
    }

    if (!isAudio && !hasVideo) {
      return { valid: false, error: 'Nenhum fluxo de vídeo válido foi encontrado no arquivo gerado.' };
    }

    return {
      valid: true,
      width: videoStream?.width,
      height: videoStream?.height,
      hasAudio: hasAudioStream
    };
  } catch (err: any) {
    return { valid: false, error: err?.message || 'Falha na validação técnica do arquivo.' };
  }
}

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

// Streaming & Direct File Download Proxy (Supports Quality selection, Volume control with limiter, and validation)
app.all('/api/proxy', async (req, res) => {
  try {
    const rawSource = Array.isArray(req.query.source) ? req.query.source[0] : req.query.source;
    const sourceUrl = typeof rawSource === 'string' ? rawSource.trim() : '';

    const rawUrl = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url;
    const targetUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';

    const rawAudioUrl = Array.isArray(req.query.audioUrl) ? req.query.audioUrl[0] : req.query.audioUrl;
    const separateAudioUrl = typeof rawAudioUrl === 'string' ? rawAudioUrl.trim() : '';

    // Safely extract single string filename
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

    // 1. Parse Volume parameter (50%, 75%, 100%, 125%, 150%)
    const rawVolume = Array.isArray(req.query.volume) ? req.query.volume[0] : req.query.volume;
    let volumePercent = 100;
    if (typeof rawVolume === 'string' && ['50', '75', '100', '125', '150'].includes(rawVolume)) {
      volumePercent = parseInt(rawVolume, 10);
    }

    // Spec 3: Peak control limiter on amplification (>100%) to avoid distortion and clipping
    let audioFilter: string | null = null;
    if (volumePercent > 100) {
      const volFactor = (volumePercent / 100).toFixed(2);
      audioFilter = `volume=${volFactor},alimiter=level_in=1:level_out=0.98:limit=0.98:attack=5:release=50`;
    } else if (volumePercent < 100) {
      const volFactor = (volumePercent / 100).toFixed(2);
      audioFilter = `volume=${volFactor}`;
    }

    // 2. Parse Quality parameter ('auto', 'max', '1080p', '720p', '480p', '360p')
    const rawQuality = Array.isArray(req.query.quality) ? req.query.quality[0] : req.query.quality;
    const qualityStr = typeof rawQuality === 'string' ? rawQuality.toLowerCase().trim() : 'auto';
    let targetHeight = 0;
    if (qualityStr === '360p') targetHeight = 360;
    else if (qualityStr === '480p') targetHeight = 480;
    else if (qualityStr === '720p') targetHeight = 720;
    else if (qualityStr === '1080p') targetHeight = 1080;

    // ============================================================
    // A. SOURCE URL (e.g. YouTube or platforms handled via yt-dlp)
    // ============================================================
    if (sourceUrl) {
      const YTDLP_PATH = path.resolve(process.cwd(), 'bin/yt-dlp');
      const ext = isAudio ? 'mp3' : 'mp4';
      const tmpRaw = path.resolve('/tmp', `ph3_raw_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`);
      const tmpFinal = path.resolve('/tmp', `ph3_final_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`);

      const nodePath = process.execPath;
      const commonArgs: string[] = [];
      if (nodePath && fs.existsSync(nodePath)) {
        commonArgs.push('--js-runtimes', `node:${nodePath}`);
      }
      if (fs.existsSync('/usr/bin/ffmpeg')) {
        commonArgs.push('--ffmpeg-location', '/usr/bin/ffmpeg');
      }

      let formatSelector = 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/best';
      if (targetHeight > 0) {
        formatSelector = `bv*[height<=${targetHeight}][ext=mp4]+ba[ext=m4a]/b[height<=${targetHeight}][ext=mp4]/b[height<=${targetHeight}]/best`;
      }

      const args = isAudio
        ? [
            ...commonArgs,
            '-x', '--audio-format', 'mp3',
            '--audio-quality', '0',
            '-o', tmpRaw,
            sourceUrl
          ]
        : [
            ...commonArgs,
            '-f', formatSelector,
            '-o', tmpRaw,
            sourceUrl
          ];

      try {
        await execFileAsync(YTDLP_PATH, args, { timeout: 50000 });
        if (fs.existsSync(tmpRaw)) {
          let deliverFile = tmpRaw;

          // If volume adjustment is requested, process with FFmpeg
          if (audioFilter) {
            const ffmpegArgs = isAudio
              ? ['-y', '-i', tmpRaw, '-af', audioFilter, '-c:a', 'libmp3lame', '-q:a', '0', tmpFinal]
              : ['-y', '-i', tmpRaw, '-c:v', 'copy', '-af', audioFilter, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmpFinal];

            await execFileAsync('/usr/bin/ffmpeg', ffmpegArgs, { timeout: 35000 });
            if (fs.existsSync(tmpFinal)) {
              deliverFile = tmpFinal;
            }
          }

          // Rule 8: Mandatory validation
          const validation = await validateMediaFile(deliverFile, isAudio, !isAudio);
          if (!validation.valid) {
            try { if (fs.existsSync(tmpRaw)) fs.unlinkSync(tmpRaw); } catch {}
            try { if (fs.existsSync(tmpFinal)) fs.unlinkSync(tmpFinal); } catch {}
            return res.status(422).json({ success: false, error: validation.error || 'Falha na validação técnica do arquivo.' });
          }

          const safeFilename = filename.replace(/["\r\n/\\]/g, '_').trim() || (isAudio ? 'pornhub3.0_audio.mp3' : 'pornhub3.0_video.mp4');
          res.setHeader('Content-Type', isAudio ? 'audio/mpeg' : 'video/mp4');
          res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFilename)}"`);
          return res.sendFile(deliverFile, () => {
            try { if (fs.existsSync(tmpRaw)) fs.unlinkSync(tmpRaw); } catch {}
            try { if (fs.existsSync(tmpFinal)) fs.unlinkSync(tmpFinal); } catch {}
          });
        }
      } catch (err: any) {
        console.warn('[pornhub3.0] yt-dlp proxy download failed, falling back:', err?.message || err);
        try { if (fs.existsSync(tmpRaw)) fs.unlinkSync(tmpRaw); } catch {}
        try { if (fs.existsSync(tmpFinal)) fs.unlinkSync(tmpFinal); } catch {}
        if (sourceUrl.includes('youtube.com') || sourceUrl.includes('youtu.be')) {
          return res.redirect(sourceUrl);
        }
      }
    }

    if (!targetUrl) {
      return res.status(400).send('URL necessária.');
    }

    // ============================================================
    // B. TARGET URL (Direct video / platform extracted streams)
    // ============================================================

    // Check if re-encoding / conversion is needed:
    // Needed if:
    // - Audio volume adjustment is active (audioFilter !== null)
    // - Video downscaling is requested (targetHeight > 0)
    // - Separate audio stream needs to be merged with video
    const needsConversion = Boolean(audioFilter || targetHeight > 0 || separateAudioUrl);

    if (isDownload && needsConversion) {
      const ext = isAudio ? 'mp3' : 'mp4';
      const tmpInput = path.resolve('/tmp', `ph3_in_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`);
      const tmpAudio = path.resolve('/tmp', `ph3_in_a_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.mp3`);
      const tmpOutput = path.resolve('/tmp', `ph3_out_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`);

      try {
        // 1. Download source video to temp file
        const videoRes = await fetch(targetUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
          signal: AbortSignal.timeout(35000)
        });
        if (!videoRes.ok) throw new Error('Não foi possível obter mídia upstream');
        const arrayBuf = await videoRes.arrayBuffer();
        fs.writeFileSync(tmpInput, Buffer.from(arrayBuf));

        // 2. Download separate audio if provided
        let hasSeparateAudio = false;
        if (separateAudioUrl && !isAudio) {
          try {
            const aRes = await fetch(separateAudioUrl, {
              headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
              signal: AbortSignal.timeout(20000)
            });
            if (aRes.ok) {
              fs.writeFileSync(tmpAudio, Buffer.from(await aRes.arrayBuffer()));
              hasSeparateAudio = true;
            }
          } catch {}
        }

        // 3. Inspect video dimensions with ffprobe
        const probed = await validateMediaFile(tmpInput, isAudio, false);
        const sourceHeight = probed.height || 1080;

        // 4. Construct FFmpeg command
        const ffmpegArgs: string[] = ['-y', '-i', tmpInput];
        if (hasSeparateAudio) {
          ffmpegArgs.push('-i', tmpAudio);
        }

        if (isAudio) {
          // Audio only conversion
          if (audioFilter) {
            ffmpegArgs.push('-af', audioFilter);
          }
          ffmpegArgs.push('-c:a', 'libmp3lame', '-q:a', '0', tmpOutput);
        } else {
          // Video conversion
          // Downscaling logic (Rule 1 & Rule 2: only downscale, never upscale!)
          if (targetHeight > 0 && targetHeight < sourceHeight) {
            ffmpegArgs.push('-vf', `scale=-2:${targetHeight}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'fast', '-crf', '22');
          } else {
            // Rule 2: Prioritize original video without re-encoding!
            ffmpegArgs.push('-c:v', 'copy');
          }

          // Audio track handling & volume limiter
          if (audioFilter) {
            ffmpegArgs.push('-af', audioFilter, '-c:a', 'aac', '-b:a', '192k');
          } else if (hasSeparateAudio) {
            ffmpegArgs.push('-c:a', 'aac', '-b:a', '192k');
          } else {
            ffmpegArgs.push('-c:a', 'copy');
          }

          ffmpegArgs.push('-movflags', '+faststart', tmpOutput);
        }

        await execFileAsync('/usr/bin/ffmpeg', ffmpegArgs, { timeout: 45000 });

        // Rule 8: Validation
        const valOut = await validateMediaFile(tmpOutput, isAudio, !isAudio);
        if (!valOut.valid) {
          throw new Error(valOut.error || 'Arquivo final inválido.');
        }

        const safeFilename = filename.replace(/["\r\n/\\]/g, '_').trim() || (isAudio ? 'pornhub3.0_audio.mp3' : 'pornhub3.0_video.mp4');
        res.setHeader('Content-Type', isAudio ? 'audio/mpeg' : 'video/mp4');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFilename)}"`);
        return res.sendFile(tmpOutput, () => {
          try { if (fs.existsSync(tmpInput)) fs.unlinkSync(tmpInput); } catch {}
          try { if (fs.existsSync(tmpAudio)) fs.unlinkSync(tmpAudio); } catch {}
          try { if (fs.existsSync(tmpOutput)) fs.unlinkSync(tmpOutput); } catch {}
        });
      } catch (convErr: any) {
        console.warn('[pornhub3.0] FFmpeg conversion issue, falling back to direct stream:', convErr?.message || convErr);
        try { if (fs.existsSync(tmpInput)) fs.unlinkSync(tmpInput); } catch {}
        try { if (fs.existsSync(tmpAudio)) fs.unlinkSync(tmpAudio); } catch {}
        try { if (fs.existsSync(tmpOutput)) fs.unlinkSync(tmpOutput); } catch {}
        // Fallthrough to direct stream proxy below
      }
    }

    // Default fast streaming / direct download pass-through (Rule 2: bit-for-bit original quality)
    const headers: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      'Accept': '*/*'
    };

    const isTunnel = targetUrl.includes('/tunnel?') || targetUrl.includes('cobalt') || targetUrl.includes('otomir23.me');
    if (req.headers.range && !isTunnel) {
      headers['Range'] = req.headers.range;
    }

    try {
      const u = new URL(targetUrl);
      headers['Referer'] = `${u.protocol}//${u.hostname}/`;
    } catch {}

    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(35000)
    });

    if (!upstream.ok && upstream.status !== 206) {
      return res.redirect(targetUrl);
    }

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
