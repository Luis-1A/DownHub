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
    // Concorrência limitada: 15 resolves pesados em paralelo estouram
    // rate-limit (TikWM ~1 req/s) e o tempo da função; 3 por vez.
    const results: PromiseSettledResult<any>[] = new Array(cleanUrls.length);
    let proximo = 0;
    await Promise.all(Array.from({ length: Math.min(3, cleanUrls.length) }, async () => {
      while (proximo < cleanUrls.length) {
        const i = proximo++;
        try {
          const item = await resolveMediaUrl(cleanUrls[i].trim());
          if (!item) throw new Error('Não encontrado');
          results[i] = { status: 'fulfilled', value: item };
        } catch (reason) {
          results[i] = { status: 'rejected', reason };
        }
      }
    }));

    const items = results.map((r, i) => {
      if (r.status === 'fulfilled') {
        const media = r.value;
        const safeTitle = (typeof media.title === 'string' && media.title.trim())
          ? media.title.replace(/[/\\?%*:|"<>]/g, '_').trim()
          : 'downhub_video';

        // TikTok Photo Mode é post de fotos + música, não vídeo: no
        // lote ele cai no ramo de foto abaixo (primeira foto), com
        // todas as fotos e a música nos campos do item. Nada de URL
        // de slideshow — essa rota não existe em produção.
        // URL interna (/api/stream) passa direto; embrulhar no proxy
        // gerava /api/proxy?url=%2Fapi%2Fstream... que o proxy recusa.
        const urlEntrega = (u: string, filename: string) =>
          u.startsWith('/api/')
            ? `${u}${u.includes('?') ? '&' : '?'}filename=${encodeURIComponent(filename)}&download=true`
            : `/api/proxy?url=${encodeURIComponent(u)}&filename=${encodeURIComponent(filename)}&download=true`;
        let proxyVideoUrl: string | undefined;
        if (media.precisaMuxAudio && media.directVideoUrl && media.audioUrl
            && /^https?:\/\//.test(media.directVideoUrl)) {
          // Melhor vídeo + melhor áudio pelo remux do servidor.
          proxyVideoUrl = montarUrlRemux(media.directVideoUrl, media.audioUrl, safeTitle + '.mp4');
        } else if (media.directVideoUrl) {
          // Extensão real (WebM/OGV/AVI não saem disfarçados de .mp4).
          const ext = ['MP4', 'M4V', 'WEBM', 'OGV', 'MOV', 'MKV', 'AVI'].includes(media.format || '')
            ? `.${(media.format as string).toLowerCase()}` : '.mp4';
          proxyVideoUrl = urlEntrega(media.directVideoUrl, safeTitle + ext);
        } else if (media.qualities && media.qualities.length > 0) {
          // Melhor sem marca, não qualities[0] cego (nem sempre ordenado).
          const limpas = media.qualities.filter((q: any) => !q.hasWatermark);
          const ordenadas = [...(limpas.length ? limpas : media.qualities)].sort((a: any, b: any) =>
            (parseInt(String(b.quality).match(/\d+/)?.[0] || '0', 10) - parseInt(String(a.quality).match(/\d+/)?.[0] || '0', 10))
            || (b.videoBitrateKbps || 0) - (a.videoBitrateKbps || 0));
          const melhorQ = ordenadas[0];
          const extQ = ['MP4', 'M4V', 'WEBM', 'OGV', 'MOV', 'MKV', 'AVI'].includes(melhorQ.format || '')
            ? `.${(melhorQ.format as string).toLowerCase()}` : '.mp4';
          proxyVideoUrl = urlEntrega(melhorQ.url, safeTitle + extQ);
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

        // Fotos na ordem + música também no lote (Photo Mode e
        // carrosséis): o arquivo principal do item é um só, mas nada
        // do que o resolve entregou fica sem endereço baixável.
        const proxyImages = Array.isArray(media.images)
          ? media.images.map((u: string, j: number) => u.startsWith('http')
              ? `/api/proxy?url=${encodeURIComponent(u)}&filename=${encodeURIComponent(safeTitle + `_${j + 1}.jpg`)}&download=true`
              : u)
          : undefined;
        const proxyAudioUrl = media.audioUrl
          ? (media.audioUrl.startsWith('/api/')
              ? `${media.audioUrl}${media.audioUrl.includes('?') ? '&' : '?'}filename=${encodeURIComponent(safeTitle + '.mp3')}`
              : `/api/proxy?url=${encodeURIComponent(media.audioUrl)}&filename=${encodeURIComponent(safeTitle + '.mp3')}&download=true`)
          : undefined;

        return {
          url: cleanUrls[i],
          success: true,
          media: {
            ...media,
            proxyVideoUrl,
            downloadVideoUrl: proxyVideoUrl,
            proxyImages,
            proxyAudioUrl,
            downloadAudioUrl: proxyAudioUrl,
            qualities: (media.qualities || []).map((q: any) => ({
              ...q,
              proxyUrl: urlEntrega(q.url, `${safeTitle}_${q.quality}.${(q.format || 'MP4').toLowerCase()}`),
            })),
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
    console.error('[downhub] batch erro:', err?.message || err);
    res.status(500).json({ success: false, error: 'Erro no servidor ao processar o lote.' });
  }
}
