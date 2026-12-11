import { resolveMediaUrl } from '../server/extractors.ts';

// Vercel Serverless Function: /api/resolve
export default async function handler(req: any, res: any) {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const { url, format = 'video', quality = 'best' } = req.body || {};
    if (!url || typeof url !== 'string' || !url.trim()) {
      return res.status(400).json({ success: false, error: 'Por favor, insira uma URL válida.' });
    }

    const cleanUrl = url.trim();
    const mode = format === 'audio' ? 'audio' : 'auto';

    const media = await resolveMediaUrl(cleanUrl, mode);
    if (!media || (!media.directVideoUrl && (!media.qualities || media.qualities.length === 0))) {
      return res.status(422).json({
        success: false,
        error: 'Não foi possível extrair a mídia deste link. Verifique se a postagem é pública.'
      });
    }

    // QUALITY FIX: the `quality` parameter used to be parsed and then
    // ignored, so every download was the top URL no matter what the
    // user picked in the UI. Honor an explicit choice (e.g. '720p',
    // '1080p'): use that quality entry's URL as the default download.
    // 'best' / 'max' / 'auto' keep the extractor's default, which is
    // the best stream WITH audio (see tryYtDlp).
    const requestedQuality = typeof quality === 'string' ? quality.toLowerCase().trim() : 'best';
    if (requestedQuality && !['best', 'max', 'auto'].includes(requestedQuality) && Array.isArray(media.qualities)) {
      const wanted = media.qualities.find((q) => q.quality.toLowerCase() === requestedQuality)
        || media.qualities.find((q) => q.quality.toLowerCase().includes(requestedQuality));
      if (wanted) media.directVideoUrl = wanted.url;
    }

    const safeTitle = (typeof media.title === 'string' && media.title.trim())
      ? media.title.replace(/[/\\?%*:|"<>]/g, '_').trim()
      : 'downhub_media';

    const proxyVideoUrl = `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&filename=${encodeURIComponent(safeTitle + '.mp4')}`;
    const proxyAudioUrl = media.audioUrl
      ? `/api/proxy?url=${encodeURIComponent(media.audioUrl)}&filename=${encodeURIComponent(safeTitle + '.mp3')}`
      : `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&filename=${encodeURIComponent(safeTitle + '.mp3')}&asAudio=true`;

    return res.status(200).json({
      success: true,
      media: {
        ...media,
        proxyVideoUrl,
        proxyAudioUrl,
        qualities: (media.qualities || []).map((q) => ({
          ...q,
          proxyUrl: `/api/proxy?url=${encodeURIComponent(q.url)}&filename=${encodeURIComponent(safeTitle + `_${q.quality}.mp4`)}`
        }))
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'Erro no servidor' });
  }
}
