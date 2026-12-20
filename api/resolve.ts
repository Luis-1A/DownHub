import { resolveMediaUrl } from '../nucleo/extractors.ts';
import { montarUrlRemux } from '../nucleo/remux.ts';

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

    // YouTube desativado (decisão do Luis, 11/12/2026): o aviso é dado pelo
    // urso na interface; aqui o fluxo só é bloqueado, sem apagar o código de
    // extração do YouTube (nucleo/extractors.ts, PR #5 tv_embedded, PO Token
    // e cookies continuam intactos para reativar depois).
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

    const mode = format === 'audio' ? 'audio' : 'auto';

    const media = await resolveMediaUrl(cleanUrl, mode);
    // Auditoria silenciosa da qualidade entregue (logs da Vercel)
    if (media) console.log('[downhub] resolve', media.platform, media.mediaType || 'video', 'qualities:', (media.qualities || []).map((q: any) => q.quality).join(',') || '-', 'direct:', media.directVideoUrl ? 'sim' : 'não');
    if (!media || (!media.directVideoUrl && !media.audioUrl && !media.imageUrl && !media.embedUrl && (!media.qualities || media.qualities.length === 0))) {
      return res.status(422).json({
        success: false,
        error: 'Não foi possível extrair a mídia deste link. Verifique se a postagem é pública.'
      });
    }

    const safeTitleBruto = (typeof media.title === 'string' && media.title.trim())
      ? media.title.replace(/[/\\?%*:|"<>]/g, '_').trim()
      : 'downhub_media'; const safeTitle = (media.mediaType === 'audio' || media.mediaType === 'image') ? (safeTitleBruto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9-_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'downhub_media') : safeTitleBruto;

    // Prévia sempre pelo proxy normal; o download, quando o áudio embutido
    // é ruim e a faixa separada é bem melhor (precisaMuxAudio), vai pelo
    // remux do servidor (melhor vídeo + melhor áudio, cópia de bytes).
    const streamUrl = media.directVideoUrl
      ? `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&filename=${encodeURIComponent(safeTitle + '.mp4')}`
      : '';
    const proxyVideoUrl = media.precisaMuxAudio && media.directVideoUrl && media.audioUrl
      ? montarUrlRemux(media.directVideoUrl, media.audioUrl, safeTitle + '.mp4')
      : streamUrl;
    const proxyAudioUrl = media.audioUrl
      ? `/api/proxy?url=${encodeURIComponent(media.audioUrl)}&filename=${encodeURIComponent(safeTitle + (media.mediaType === 'audio' ? '.m4a' : '.mp3'))}`
      : media.directVideoUrl
        ? `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&filename=${encodeURIComponent(safeTitle + (media.mediaType === 'audio' ? '.m4a' : '.mp3'))}&asAudio=true`
        : '';
    // Post de foto: proxy da imagem (download e uso no canvas sem CORS)
    const proxyImageUrl = media.imageUrl?.startsWith('data:') ? media.imageUrl : media.imageUrl
      ? `/api/proxy?url=${encodeURIComponent(media.imageUrl)}&filename=${encodeURIComponent(safeTitle + '.jpg')}`
      : '';
    const proxyImages = Array.isArray(media.images)
      ? media.images.map((u: string, i: number) => `/api/proxy?url=${encodeURIComponent(u)}&filename=${encodeURIComponent(safeTitle + `_${i + 1}.jpg`)}`)
      : undefined;

    return res.status(200).json({
      success: true,
      media: {
        ...media,
        streamUrl,
        downloadVideoUrl: proxyVideoUrl,
        proxyVideoUrl,
        proxyAudioUrl,
        proxyImageUrl,
        proxyImages,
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
