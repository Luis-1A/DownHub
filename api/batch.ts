import { resolveMediaUrl } from '../nucleo/extractors.ts';
import { montarUrlRemux } from '../nucleo/remux.ts';

// Vercel Serverless Function: /api/batch
//
// O /api/batch só existia no servidor Express local (server.ts). No deploy
// do Vercel não havia nenhuma função em api/ para ele, então o POST caía
// no fallback do SPA (vercel.json) e voltava o index.html — o fetch do
// lote falhava sempre, mesmo com links que funcionam sozinhos no
// /api/resolve. Esta função espelha o /api/batch do server.ts, com duas
// correções a mais:
//  - proxyVideoUrl inclui download=true (igual ao download individual), e
//  - nunca gera "/api/proxy?url=undefined": sem directVideoUrl, usa a
//    melhor qualidade; sem nenhuma URL, o item falha com erro claro.
export default async function handler(req: any, res: any) {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const { urls } = req.body || {};
    if (!Array.isArray(urls) || urls.length === 0) {
      return res.status(400).json({ success: false, error: 'Lista de URLs necessária.' });
    }

    const cleanUrls = urls.filter((u) => typeof u === 'string' && u.trim()).slice(0, 15);
    const results = await Promise.allSettled(
      cleanUrls.map(async (u) => {
        // YouTube desativado (11/12/2026): nem tenta resolver; o urso avisa na UI.
        if (/youtu\.?be|youtube\.com/i.test(u)) throw new Error('YOUTUBE_DISABLED');
        const item = await resolveMediaUrl(u.trim());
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

        // TikTok Photo Mode: o vídeo é o slideshow gerado pelo servidor
        // (mesmo endereço do fluxo individual em server.ts). isPhotoMode
        // sozinho não basta: carrossel de Instagram/Bluesky/Telegram
        // também marca isPhotoMode e cairia num slideshow inexistente.
        let proxyVideoUrl: string | undefined;
        if (media.isPhotoMode && media.platform === 'tiktok' && media.id) {
          proxyVideoUrl = `/api/slideshow/${media.id}.mp4?download=true&filename=${encodeURIComponent(safeTitle + '.mp4')}`;
        } else if (media.precisaMuxAudio && media.directVideoUrl && media.audioUrl) {
          // Melhor vídeo + melhor áudio pelo remux do servidor.
          proxyVideoUrl = montarUrlRemux(media.directVideoUrl, media.audioUrl, safeTitle + '.mp4');
        } else if (media.directVideoUrl) {
          proxyVideoUrl = `/api/proxy?url=${encodeURIComponent(media.directVideoUrl)}&filename=${encodeURIComponent(safeTitle + '.mp4')}&download=true`;
        } else if (media.qualities && media.qualities.length > 0) {
          proxyVideoUrl = `/api/proxy?url=${encodeURIComponent(media.qualities[0].url)}&filename=${encodeURIComponent(safeTitle + '.mp4')}&download=true`;
        } else if (media.imageUrl || (media.images && media.images.length > 0)) {
          // Foto/carrossel sem vídeo: a foto baixa no lote também
          // (nunca impedir baixar, nem que seja só a foto/capa).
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
}
