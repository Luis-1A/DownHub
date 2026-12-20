import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Readable } from 'stream';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { detectPlatform, resolveMediaUrl, ensureStandaloneYtDlp, resolveYtDlpPath, buildYouTubeAuthArgs } from './nucleo/extractors.ts';
import { renderTikTokSlideshowToMp4 } from './nucleo/slideshow.ts';
import remuxHandler, { montarUrlRemux } from './nucleo/remux.ts';
import { handlerStreamTikTok } from './nucleo/tiktok-proprio.ts';
import { handlerStreamSoundCloud } from './nucleo/soundcloud.ts';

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
    name: 'downhub',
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

    // YouTube desativado (decisão do Luis, 11/12/2026): bloqueio só no fluxo.
    // O código de extração do YouTube em nucleo/extractors.ts não foi mexido.
    const ytHost = (() => {
      try {
        return new URL(cleanUrl).hostname.replace(/^www\./, '');
      } catch {
        return '';
      }
    })();
    if (ytHost === 'youtube.com' || ytHost.endsWith('.youtube.com') || ytHost === 'youtu.be') {
      return res.status(503).json({
        success: false,
        youtubeDisabled: true,
        error: 'O YouTube não está funcionando no momento. 🐻 Tente um link do TikTok ou do Instagram!'
      });
    }

    const mode = (reqMode === 'audio' || format === 'audio') ? 'audio' : 'auto';

    console.log(`[downhub] Resolving: ${cleanUrl} (mode: ${mode}, quality: ${quality})`);
    const media = await resolveMediaUrl(cleanUrl, mode);

    if (!media || (!media.directVideoUrl && !media.imageUrl && !media.audioUrl && !media.embedUrl && (!media.qualities || media.qualities.length === 0))) {
      return res.status(422).json({
        success: false,
        error: 'Não foi possível extrair o vídeo ou áudio deste link. Verifique se a postagem é pública ou tente outro link.'
      });
    }

    // Foto ou link de áudio (Instagram): capa sempre baixável; áudio só
    // entra quando o Instagram entregou o arquivo sem login.
    if ((media.mediaType === 'image' || media.mediaType === 'audio') && media.imageUrl) {
      // Título vira nome de arquivo: sem barra nem caractere de caminho.
      const nomeArquivo = (media.title || 'downhub_media').replace(/[/\\?%*:|"<>]/g, '_').trim() || 'downhub_media';
      const proxyImageUrl = media.imageUrl.startsWith('http')
        ? `/api/proxy?url=${encodeURIComponent(media.imageUrl)}&filename=${encodeURIComponent(nomeArquivo + '.jpg')}`
        : media.imageUrl;
      const extAudio = media.mediaType === 'audio' ? `.${(media.format || 'M4A').toLowerCase()}` : '.mp3';
      const proxyAudioUrl = media.audioUrl
        ? (media.audioUrl.startsWith('/api/')
            ? `${media.audioUrl}&filename=${encodeURIComponent(nomeArquivo + extAudio)}`
            : `/api/proxy?url=${encodeURIComponent(media.audioUrl)}&filename=${encodeURIComponent(nomeArquivo + extAudio)}`)
        : undefined;
      const proxyImages = Array.isArray(media.images)
        ? media.images.map((u: string, i: number) => u.startsWith('http')
            ? `/api/proxy?url=${encodeURIComponent(u)}&filename=${encodeURIComponent(nomeArquivo + `_${i + 1}.jpg`)}`
            : u)
        : undefined;
      return res.json({
        success: true,
        media: { ...media, proxyImageUrl, proxyImages, proxyAudioUrl, downloadAudioUrl: proxyAudioUrl }
      });
    }

    // Special Case: TikTok Photo Mode (Synthesized MP4 video).
    // isPhotoMode sozinho não basta: carrossel misto do Instagram/
    // Threads também marca e o vídeo de verdade seria trocado pelo
    // slideshow (que nem está registrado pra essas plataformas).
    if (media.isPhotoMode && media.platform === 'tiktok') {
      const streamUrl = `/api/slideshow/${media.id}.mp4`;
      const downloadVideoUrl = `/api/slideshow/${media.id}.mp4?download=true&filename=${encodeURIComponent(media.title + '.mp4')}`;
      const downloadAudioUrl = media.audioUrl
        ? `/api/proxy?url=${encodeURIComponent(media.audioUrl)}&asAudio=true&download=true&filename=${encodeURIComponent(media.title + '.mp3')}`
        : undefined;

      return res.json({
        success: true,
        media: {
          ...media,
          streamUrl,
          directVideoUrl: streamUrl,
          proxyVideoUrl: downloadVideoUrl,
          downloadVideoUrl,
          proxyAudioUrl: downloadAudioUrl,
          downloadAudioUrl,
          proxyImageUrl: media.imageUrl
            ? `/api/proxy?url=${encodeURIComponent(media.imageUrl)}&filename=${encodeURIComponent(media.title + '.jpg')}`
            : undefined,
          proxyImages: Array.isArray(media.images)
            ? media.images.map((u: string, i: number) => `/api/proxy?url=${encodeURIComponent(u)}&filename=${encodeURIComponent(media.title + `_${i + 1}.jpg`)}`)
            : undefined,
          qualities: [
            {
              quality: '1080p',
              label: `Vídeo MP4 HD (${media.photoCount || 'Carrossel'} fotos + áudio)`,
              url: streamUrl,
              proxyUrl: downloadVideoUrl
            }
          ]
        }
      });
    }

    const isYouTubeSource = cleanUrl.includes('youtube.com') || cleanUrl.includes('youtu.be') || media.platform === 'youtube';
    const isRestricted = Boolean(media.botChallenge || (!media.directVideoUrl && !isYouTubeSource));

    const topQuality = (media.qualities && media.qualities.length > 0) ? media.qualities[0].quality : '1080p';

    // streamUrl: always proxies via same-origin for smooth HTML5 player playback with CORS and Range headers
    const streamUrl = isRestricted
      ? (media.embedUrl || media.directVideoUrl || '')
      : (media.directVideoUrl ? `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}` : '');

    // downloadVideoUrl: always includes download=true and filename with .mp4 extension.
    // Áudio embutido ruim + faixa separada bem melhor: baixa pelo remux do
    // servidor (melhor vídeo + melhor áudio); a prévia segue pelo streamUrl.
    const downloadVideoUrl = isRestricted
      ? undefined
      : (media.precisaMuxAudio && media.directVideoUrl && media.audioUrl
          ? montarUrlRemux(media.directVideoUrl, media.audioUrl, media.title + '.mp4')
          : (isYouTubeSource
          ? `/api/proxy?source=${encodeURIComponent(cleanUrl)}&url=${encodeURIComponent(media.directVideoUrl || '')}&quality=${encodeURIComponent(topQuality)}&filename=${encodeURIComponent(media.title + '.mp4')}&download=true`
          : `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&source=${encodeURIComponent(cleanUrl)}&filename=${encodeURIComponent(media.title + '.mp4')}&download=true`));

    // downloadAudioUrl: always includes download=true and asAudio=true with .mp3 extension
    const downloadAudioUrl = isRestricted
      ? undefined
      : (isYouTubeSource
          ? `/api/proxy?source=${encodeURIComponent(cleanUrl)}&asAudio=true&filename=${encodeURIComponent(media.title + '.mp3')}&download=true`
          : (media.audioUrl
              ? `/api/proxy?url=${encodeURIComponent(media.audioUrl)}&asAudio=true&filename=${encodeURIComponent(media.title + '.mp3')}&download=true`
              : (media.directVideoUrl ? `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&source=${encodeURIComponent(cleanUrl)}&asAudio=true&filename=${encodeURIComponent(media.title + '.mp3')}&download=true` : undefined)));

    const nomeSeguro = (media.title || 'downhub_media').replace(/[/\\?%*:|"<>]/g, '_').trim() || 'downhub_media';
    const proxyImageUrl = media.imageUrl
      ? (media.imageUrl.startsWith('http')
          ? `/api/proxy?url=${encodeURIComponent(media.imageUrl)}&filename=${encodeURIComponent(nomeSeguro + '.jpg')}`
          : media.imageUrl)
      : undefined;
    const proxyImages = Array.isArray(media.images)
      ? media.images.map((u: string, i: number) => u.startsWith('http')
          ? `/api/proxy?url=${encodeURIComponent(u)}&filename=${encodeURIComponent(nomeSeguro + `_${i + 1}.jpg`)}`
          : u)
      : undefined;

    return res.json({
      success: true,
      media: {
        ...media,
        streamUrl,
        proxyVideoUrl: downloadVideoUrl,
        downloadVideoUrl,
        proxyAudioUrl: downloadAudioUrl,
        downloadAudioUrl,
        proxyImageUrl,
        proxyImages,
        qualities: (media.qualities || []).map((q) => ({
          ...q,
          proxyUrl: isRestricted
            ? q.url
            : `/api/proxy?url=${encodeURIComponent(q.url)}&source=${encodeURIComponent(cleanUrl)}&quality=${encodeURIComponent(q.quality)}&filename=${encodeURIComponent(media.title + `_${q.quality}.mp4`)}&download=true`
        }))
      }
    });
  } catch (err: any) {
    console.log('[downhub] Resolve media issue:', err?.message || err);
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
        // YouTube desativado (11/12/2026): nem tenta resolver; o urso avisa na UI.
        if (/youtu\.?be|youtube\.com/i.test(u)) throw new Error('YOUTUBE_DISABLED');
        const item = await resolveMediaUrl(u);
        if (!item) throw new Error('Não encontrado');
        return item;
      })
    );

    const items = results.map((r, i) => {
      if (r.status === 'fulfilled') {
        const media = r.value;
        const safeTitle = (typeof media.title === 'string' && media.title.trim())
          ? media.title.replace(/[/\\?%*:|"<>]/g, '_').trim()
          : 'downhub_video';

        // Igual ao /api/batch do Vercel (api/batch.ts): nunca gera
        // "/api/proxy?url=undefined" e o link já vem com download=true.
        // TikTok Photo Mode usa o slideshow direto, como no fluxo individual.
        let proxyVideoUrl: string | undefined;
        if (media.isPhotoMode && media.platform === 'tiktok' && media.id) {
          proxyVideoUrl = `/api/slideshow/${media.id}.mp4?download=true&filename=${encodeURIComponent(safeTitle + '.mp4')}`;
        } else if (media.precisaMuxAudio && media.directVideoUrl && media.audioUrl) {
          proxyVideoUrl = montarUrlRemux(media.directVideoUrl, media.audioUrl, safeTitle + '.mp4');
        } else if (media.directVideoUrl) {
          proxyVideoUrl = `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&filename=${encodeURIComponent(safeTitle + '.mp4')}&download=true`;
        } else if (media.qualities && media.qualities.length > 0) {
          proxyVideoUrl = `/api/proxy?url=${encodeURIComponent(media.qualities[0].url)}&filename=${encodeURIComponent(safeTitle + '.mp4')}&download=true`;
        } else if (media.imageUrl || (media.images && media.images.length > 0)) {
          const foto = media.imageUrl || (media.images as string[])[0];
          proxyVideoUrl = foto.startsWith('http')
            ? `/api/proxy?url=${encodeURIComponent(foto)}&filename=${encodeURIComponent(safeTitle + '.jpg')}&download=true`
            : foto;
        }

        if (!proxyVideoUrl) {
          return { url: cleanUrls[i], success: false, error: 'Falha ao processar link' };
        }

        return {
          url: cleanUrls[i],
          success: true,
          media: {
            ...media,
            proxyVideoUrl,
            downloadVideoUrl: proxyVideoUrl
          }
        };
      } else {
        const isYt = (r as any).reason?.message === 'YOUTUBE_DISABLED';
        return {
          url: cleanUrls[i],
          success: false,
          error: isYt ? 'YouTube desativado no momento 🐻' : 'Falha ao processar link'
        };
      }
    });

    res.json({ success: true, items });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// TikTok Photo Mode Synthesized Video Endpoint (Streamable MP4 with full Range support)
app.get('/api/slideshow/:id', async (req, res) => {
  try {
    const rawId = req.params.id;
    const id = rawId.replace(/\.mp4$/i, '');
    if (!id) return res.status(400).send('ID do vídeo necessário.');

    const rawDuration = req.query.duration || req.query.photoDuration;
    const durationPerPhoto = typeof rawDuration === 'string' ? parseFloat(rawDuration) : 3.0;

    console.log(`[downhub] Processing /api/slideshow/${id}.mp4 (duration: ${durationPerPhoto}s/foto)`);
    const filePath = await renderTikTokSlideshowToMp4(id, undefined, durationPerPhoto);

    const isDownload = req.query.download === 'true' || req.query.download === '1';
    const rawFilename = Array.isArray(req.query.filename)
      ? req.query.filename[req.query.filename.length - 1]
      : req.query.filename;
    const filename = typeof rawFilename === 'string' && rawFilename.trim()
      ? rawFilename.trim()
      : `tiktok_slideshow_${id}.mp4`;

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    if (isDownload) {
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
    } else {
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(filename)}"`);
    }

    return res.sendFile(filePath);
  } catch (err: any) {
    console.error('[downhub] Erro ao renderizar vídeo do TikTok Photo Mode:', err?.message || err);
    return res.status(500).json({
      success: false,
      error: `Não foi possível gerar o vídeo das fotografias: ${err?.message || 'Erro no processamento'}`
    });
  }
});

// Remux melhor vídeo + melhor áudio (núcleo); falha cai no vídeo normal.
app.all('/api/remux', (req, res) => remuxHandler(req, res));

// Stream próprio (TikTok/SoundCloud): relê a página e transmite na hora.
app.all('/api/stream', (req, res) => {
  const fonte = Array.isArray(req.query.fonte) ? req.query.fonte[0] : req.query.fonte;
  if (fonte === 'tiktok') return handlerStreamTikTok(req, res);
  if (fonte === 'soundcloud') return handlerStreamSoundCloud(req, res);
  return res.status(400).send('Fonte não suportada.');
});

// Streaming & Direct File Download Proxy (Supports Range requests, Quality downscaling, and Volume control)
app.all('/api/proxy', async (req, res) => {
  try {
    const rawSource = Array.isArray(req.query.source) ? req.query.source[0] : req.query.source;
    const sourceUrl = typeof rawSource === 'string' ? rawSource.trim() : '';

    const rawUrl = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url;
    const targetUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';

    const rawFilename = Array.isArray(req.query.filename)
      ? req.query.filename[req.query.filename.length - 1]
      : req.query.filename;
    let filename = typeof rawFilename === 'string' && rawFilename.trim()
      ? rawFilename.trim()
      : 'video.mp4';

    filename = String(filename);

    const isDownload = req.query.download === 'true' || req.query.download === '1';
    const isAudioParam = req.query.asAudio === 'true' || req.query.asAudio === '1';
    const isAudio = isAudioParam || filename.toLowerCase().endsWith('.mp3');

    const rawQuality = Array.isArray(req.query.quality) ? req.query.quality[0] : req.query.quality;
    const qualityStr = typeof rawQuality === 'string' ? rawQuality.toLowerCase().trim() : 'auto';

    const rawVolume = Array.isArray(req.query.volume) ? req.query.volume[0] : req.query.volume;
    const volumeStr = typeof rawVolume === 'string' ? rawVolume.trim() : '100';
    const volumePercent = parseInt(volumeStr, 10) || 100;
    const volFactor = Math.max(0.2, Math.min(2.5, volumePercent / 100));

    // Audio filter with peak limiter to avoid clipping when volume > 100%
    const afFilter = volFactor > 1.0
      ? `volume=${volFactor.toFixed(2)},alimiter=level_in=1:level_out=0.98:limit=0.98`
      : `volume=${volFactor.toFixed(2)}`;

    // 1. If sourceUrl is YouTube, download via yt-dlp with exact resolution selection
    const isYouTubeSource = sourceUrl.includes('youtube.com') || sourceUrl.includes('youtu.be');
    if (sourceUrl && (isYouTubeSource || (isDownload && !targetUrl))) {
      // Same yt-dlp resolution as the extractors: standalone ELF in /tmp
      // when the repo's Python script can't run on this box.
      const YTDLP_PATH = (await resolveYtDlpPath()) ?? path.resolve(process.cwd(), 'bin/yt-dlp');
      const ext = isAudio ? 'mp3' : 'mp4';
      let tmpFile = path.resolve('/tmp', `ph3_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`);

      const targetHeight = qualityStr === '360p' ? 360
        : qualityStr === '480p' ? 480
        : qualityStr === '720p' ? 720
        : qualityStr === '1080p' ? 1080
        : qualityStr === '1440p' ? 1440
        : qualityStr === '2160p' ? 2160
        : 2160;

      const nodePath = process.execPath;
      const commonArgs: string[] = ['--no-warnings', '--no-playlist', '--socket-timeout', '20'];
      // YouTube downloads use the same auth as extraction: cookies + PO
      // Token together (values are never logged).
      if (isYouTubeSource) commonArgs.push(...await buildYouTubeAuthArgs(sourceUrl));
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
            '-f', `bv*[height<=${targetHeight}][ext=mp4]+ba[ext=m4a]/b[height<=${targetHeight}][ext=mp4]/b[height<=${targetHeight}]/best[ext=mp4]/best`,
            '--merge-output-format', 'mp4',
            '-o', tmpFile,
            sourceUrl
          ];

      try {
        await execFileAsync(YTDLP_PATH, args, { timeout: 45000 });

        if (fs.existsSync(tmpFile) && fs.statSync(tmpFile).size > 1000) {
          // If volume adjustment requested, apply FFmpeg volume filter
          if (volumePercent !== 100 && fs.existsSync('/usr/bin/ffmpeg')) {
            const volFile = path.resolve('/tmp', `ph3_vol_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`);
            const ffmpegVolArgs = isAudio
              ? ['-y', '-i', tmpFile, '-af', afFilter, '-c:a', 'libmp3lame', '-q:a', '0', volFile]
              : ['-y', '-i', tmpFile, '-c:v', 'copy', '-af', afFilter, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', volFile];

            try {
              await execFileAsync('/usr/bin/ffmpeg', ffmpegVolArgs, { timeout: 35000 });
              if (fs.existsSync(volFile) && fs.statSync(volFile).size > 1000) {
                try { fs.unlinkSync(tmpFile); } catch {}
                tmpFile = volFile;
              }
            } catch (volErr) {
              console.warn('[downhub] Volume post-process notice:', volErr);
            }
          }

          const safeFilename = filename.replace(/["\r\n/\\]/g, '_').trim() || (isAudio ? 'audio.mp3' : 'video.mp4');
          res.setHeader('Content-Type', isAudio ? 'audio/mpeg' : 'video/mp4');
          res.setHeader('Accept-Ranges', 'bytes');
          if (isDownload) {
            res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFilename)}"`);
          } else {
            res.setHeader('Content-Disposition', 'inline');
          }
          return res.sendFile(tmpFile, () => {
            try { fs.unlinkSync(tmpFile); } catch {}
          });
        }
      } catch (err: any) {
        console.warn('[downhub] yt-dlp server-side download failed, falling back to direct stream:', err?.message || err);
        try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
      }
    }

    if (!targetUrl) {
      return res.status(404).send('URL do vídeo não encontrada.');
    }

    const headers: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': '*/*'
    };

    if (req.headers.range) {
      headers['Range'] = req.headers.range;
    }

    try {
      const u = new URL(targetUrl);
      if (u.hostname.includes('tiktok') || u.hostname.includes('byteoversea')) {
        headers['Referer'] = 'https://www.tiktok.com/';
      } else if (u.hostname.includes('instagram')) {
        headers['Referer'] = 'https://www.instagram.com/';
      } else if (u.hostname.includes('xvideos')) {
        headers['Referer'] = 'https://www.xvideos.com/';
      } else if (u.hostname.includes('twimg') || u.hostname.includes('twitter')) {
        headers['Referer'] = 'https://twitter.com/';
      } else if (u.hostname.includes('reddit')) {
        headers['Referer'] = 'https://www.reddit.com/';
      }
    } catch {}

    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(35000)
    });

    const upstreamContentType = upstream.headers.get('content-type') || '';

    // If upstream returns an HTML error page, NEVER deliver it as a video download!
    if (upstreamContentType.includes('text/html') || (upstreamContentType.includes('text/plain') && !upstream.ok)) {
      console.warn('[downhub] Upstream returned HTML instead of media:', targetUrl.slice(0, 80));
      return res.status(502).json({
        success: false,
        error: 'A plataforma de origem não disponibilizou o stream de vídeo diretamente. Tente outra resolução ou link público.'
      });
    }

    if (!upstream.ok && upstream.status !== 206) {
      return res.status(upstream.status).send('Erro ao obter vídeo da plataforma.');
    }

    const safeFilename = filename.replace(/["\r\n/\\]/g, '_').trim() || (isAudio ? 'audio.mp3' : 'video.mp4');

    // 2. FFmpeg Transcoding Pipeline for direct streams when customization requested:
    // - User asked for lower resolution (360p, 480p, 720p) to save bandwidth/space
    // - User asked for audio volume adjustment (50%, 75%, 125%, 150%)
    // - User asked for audio MP3 conversion from a video stream
    const targetHeight = qualityStr === '360p' ? 360
      : qualityStr === '480p' ? 480
      : qualityStr === '720p' ? 720
      : qualityStr === '1080p' ? 1080
      : 0;

    const needsTranscode = isDownload && (
      targetHeight > 0 ||
      volumePercent !== 100 ||
      isAudio
    );

    if (needsTranscode && fs.existsSync('/usr/bin/ffmpeg')) {
      const inExt = isAudio ? 'mp3' : 'mp4';
      const outExt = isAudio ? 'mp3' : 'mp4';
      const rawInFile = path.resolve('/tmp', `ph3_in_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${inExt}`);
      const rawOutFile = path.resolve('/tmp', `ph3_out_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${outExt}`);

      try {
        const streamBuffer = await upstream.arrayBuffer();
        fs.writeFileSync(rawInFile, Buffer.from(streamBuffer));

        const ffmpegArgs: string[] = ['-y', '-i', rawInFile];

        if (isAudio) {
          ffmpegArgs.push('-vn');
          if (volumePercent !== 100) {
            ffmpegArgs.push('-af', afFilter);
          }
          ffmpegArgs.push('-c:a', 'libmp3lame', '-q:a', '0', rawOutFile);
        } else {
          // Video processing: Scale without upscaling, preserving aspect ratio and even dimensions
          if (targetHeight > 0) {
            ffmpegArgs.push('-vf', `scale=-2:'min(ih,${targetHeight})':flags=lanczos`, '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p');
          } else {
            ffmpegArgs.push('-c:v', 'copy');
          }

          // Audio processing: Apply volume with peak limiter if modified, else copy untouched
          if (volumePercent !== 100) {
            ffmpegArgs.push('-af', afFilter, '-c:a', 'aac', '-b:a', '192k');
          } else {
            ffmpegArgs.push('-c:a', 'copy');
          }

          ffmpegArgs.push('-movflags', '+faststart', rawOutFile);
        }

        await execFileAsync('/usr/bin/ffmpeg', ffmpegArgs, { timeout: 45000 });

        if (fs.existsSync(rawOutFile) && fs.statSync(rawOutFile).size > 1000) {
          try { fs.unlinkSync(rawInFile); } catch {}
          res.setHeader('Content-Type', isAudio ? 'audio/mpeg' : 'video/mp4');
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFilename)}"`);
          return res.sendFile(rawOutFile, () => {
            try { fs.unlinkSync(rawOutFile); } catch {}
          });
        }
      } catch (transcodeErr) {
        console.warn('[downhub] FFmpeg conversion failed, falling back to direct stream:', transcodeErr);
        try { if (fs.existsSync(rawInFile)) fs.unlinkSync(rawInFile); } catch {}
        try { if (fs.existsSync(rawOutFile)) fs.unlinkSync(rawOutFile); } catch {}
      }
    }

    // 3. Direct Zero-Loss Stream (preserves 100% original quality, resolution, and FPS without re-encoding)
    res.status(upstream.status);
    const defaultContentType = isAudio ? 'audio/mpeg' : 'video/mp4';
    const contentType = isAudio
      ? 'audio/mpeg'
      : (upstreamContentType && !upstreamContentType.includes('application/octet-stream')
          ? upstreamContentType
          : defaultContentType);
    res.setHeader('Content-Type', contentType);

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Access-Control-Allow-Origin', '*');

    if (isDownload) {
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
    console.error('[downhub] Proxy error:', err?.message || err);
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
    console.log(`[downhub] Engine online at http://localhost:${PORT}`);
  });
}

startServer();
