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
    // O App manda { url, mode }; clientes antigos mandam { format }.
    // Aceitar os dois (antes mode:'audio' era ignorado em produção).
    const { url, format, mode: reqMode } = req.body || {};
    if (!url || typeof url !== 'string' || !url.trim()) {
      return res.status(400).json({ success: false, error: 'Por favor, insira uma URL válida.' });
    }

    const cleanUrl = url.trim();

    // YouTube reativado (22/12/2026, pedido do Luis): yt-dlp sem cookies
    // com solver EJS; antibot vira fallback honesto no extrator.

    const mode = (reqMode === 'audio' || format === 'audio') ? 'audio' : 'auto';

    const media = await resolveMediaUrl(cleanUrl, mode);
    // Auditoria silenciosa da qualidade entregue (logs da Vercel)
    if (media) console.log('[downhub] resolve', media.platform, media.mediaType || 'video', 'qualities:', (media.qualities || []).map((q: any) => q.quality).join(',') || '-', 'direct:', media.directVideoUrl ? 'sim' : 'não');
    if (!media || (!media.directVideoUrl && !media.imageUrl && !media.audioUrl && !media.embedUrl && (!media.qualities || media.qualities.length === 0))) {
      return res.status(422).json({
        success: false,
        error: 'Não foi possível extrair a mídia deste link. Verifique se a postagem é pública.'
      });
    }

    const safeTitle = ((typeof media.title === 'string' && media.title.trim())
      ? media.title.replace(/[/\\?%*:|"<>]/g, '_').trim()
      : 'downhub_media').slice(0, 80).trim() || 'downhub_media';

    // URL interna (/api/stream do TikTok próprio/SoundCloud) já é a rota
    // de entrega: embrulhar no proxy quebraria (o proxy só aceita URL
    // pública absoluta). Ela passa direto, só ganhando o filename.
    const urlEntrega = (u: string, filename: string) =>
      u.startsWith('/api/')
        ? `${u}${u.includes('?') ? '&' : '?'}filename=${encodeURIComponent(filename)}`
        : `/api/proxy?url=${encodeURIComponent(u)}&filename=${encodeURIComponent(filename)}`;

    // Prévia sempre pelo proxy normal; o download, quando o áudio embutido
    // é ruim e a faixa separada é bem melhor (precisaMuxAudio), vai pelo
    // remux do servidor (melhor vídeo + melhor áudio, cópia de bytes).
    // Extensão real do arquivo principal: WebM/OGV do Commons e
    // AVI/OGV do Archive não podem sair disfarçados de .mp4.
    const extVideo = ['MP4', 'M4V', 'WEBM', 'OGV', 'MOV', 'MKV', 'AVI'].includes(media.format || '')
      ? `.${(media.format as string).toLowerCase()}`
      : '.mp4';
    const streamUrl = media.directVideoUrl
      ? urlEntrega(media.directVideoUrl, safeTitle + extVideo)
      : '';
    const proxyVideoUrl = media.precisaMuxAudio && media.directVideoUrl && media.audioUrl
        && /^https?:\/\//.test(media.directVideoUrl) && /^https?:\/\//.test(media.audioUrl)
      ? montarUrlRemux(media.directVideoUrl, media.audioUrl, safeTitle + '.mp4')
      : streamUrl;
    // Extensão pelo arquivo real (mime_type da URL do CDN ou caminho),
    // nunca .mp3 fixo pra faixa M4A/Opus nem vídeo disfarçado de MP3.
    const extDaUrl = (u: string, padrao: string) => {
      try {
        const parsed = new URL(u, 'https://downhub.local');
        const mime = (parsed.searchParams.get('mime_type') || '').toLowerCase();
        const doMime: Record<string, string> = {
          audio_mpeg: '.mp3', audio_mp4: '.m4a', audio_aac: '.aac',
          audio_ogg: '.ogg', audio_webm: '.webm', audio_wav: '.wav',
          image_jpeg: '.jpg', image_png: '.png', image_webp: '.webp',
        };
        if (doMime[mime]) return doMime[mime];
        const m = parsed.pathname.match(/\.(mp3|m4a|aac|ogg|opus|wav|flac|jpg|jpeg|png|webp|avif|gif)$/i);
        if (m) return '.' + m[1].toLowerCase().replace('jpeg', 'jpg');
      } catch {}
      return padrao;
    };
    const extAudio = media.audioUrl
      ? extDaUrl(media.audioUrl, media.mediaType === 'audio' ? `.${(media.format || 'M4A').toLowerCase()}` : '.m4a')
      : extVideo;
    const proxyAudioUrl = media.audioUrl
      ? urlEntrega(media.audioUrl, safeTitle + extAudio)
      : (media.directVideoUrl && media.hasAudio)
        // Sem faixa separada: entrega o arquivo original com a extensão
        // real (o som vai embutido); renomear pra .mp3 era disfarce.
        ? urlEntrega(media.directVideoUrl, safeTitle + extVideo)
        : '';
    // Post de foto: proxy da imagem (download e uso no canvas sem CORS)
    const proxyImageUrl = media.imageUrl
      ? (media.imageUrl.startsWith('http')
          ? `/api/proxy?url=${encodeURIComponent(media.imageUrl)}&filename=${encodeURIComponent(safeTitle + extDaUrl(media.imageUrl, '.jpg'))}`
          : media.imageUrl)
      : '';
    const proxyImages = Array.isArray(media.images)
      ? media.images.map((u: string, i: number) => u.startsWith('http') ? `/api/proxy?url=${encodeURIComponent(u)}&filename=${encodeURIComponent(safeTitle + `_${i + 1}` + extDaUrl(u, '.jpg'))}` : u)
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
          // Qualidade específica também sai com o melhor áudio quando o
          // embutido é ruim (antes proxyUrl era o arquivo cru de 33 kbps;
          // só o App corrigia por fora).
          proxyUrl: (media.precisaMuxAudio && media.audioUrl && /^https?:\/\//.test(q.url) && !q.hasWatermark)
            ? montarUrlRemux(q.url, media.audioUrl, `${safeTitle}_${q.quality}.mp4`)
            : urlEntrega(
                q.url,
                `${safeTitle}_${q.quality}.${(q.format || (media.mediaType === 'audio' ? 'M4A' : 'MP4')).toLowerCase()}`
              )
        }))
      }
    });
  } catch (err: any) {
    console.error('[downhub] resolve erro:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Erro no servidor ao processar o link. Tente de novo.' });
  }
}
