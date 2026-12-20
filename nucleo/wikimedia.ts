// Wikimedia Commons sem login — extrator próprio, puro e testável.
//
// Método medido ao vivo em 20/12/2026: API pública oficial do
// Commons, uma chamada só:
//   action=query&titles=File:<nome>&prop=imageinfo|videoinfo
//   &iiprop=url|size|mime|mediatype&iiurlwidth=640
//   &viprop=url|size|mime|mediatype|derivatives
// imageinfo traz original (upload.wikimedia.org) + thumburl (capa JPG
// do frame); videoinfo traz os transcodificados (WebM VP9/Opus em
// 240p–1080p com bandwidth; DASH/HLS .mpd/.m3u8 ficam de fora, não
// são arquivo). Sem MP4 H.264: vídeo é WebM/OGV/MOV, com aviso de
// formato na tela. Original pode ser gigante (2,96 GB medido): o
// principal é o maior transcodificado e o original entra por último,
// rotulado e com tamanho. Arquivo inexistente: página "missing".
// UA identificável é exigência de etiqueta da Wikimedia.
//
// Regras: só arquivo público, sem login, sem cookie, sem terceiro.
// Fetcher nunca lança; capa JPG sempre que a API entrega thumb.

import type { ExtractedMedia, MediaQuality } from './extractors.ts';
import { limparTexto } from './plataformas-novas.ts';
import { hostPermitido, semRastreio, tamanhoLegivel, truncar, type FetchFn } from './abertas-comum.ts';

export type { FetchFn };

export const UA_WIKIMEDIA = 'DownHub/1.0 (baixador publico; https://downhub-five.vercel.app)';

/**
 * Extrai "File:<nome>" de: página do Commons/Wikipedia
 * (/wiki/File:X, /wiki/Special:FilePath/X) ou arquivo direto em
 * upload.wikimedia.org / thumb.wikimedia.org (inclusive /thumb/…).
 */
export function extrairTituloWikimedia(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  const host = u.hostname;
  let caminho: string;
  try {
    caminho = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }

  if (host === 'commons.wikimedia.org' || host.endsWith('.wikipedia.org')) {
    const m = caminho.match(/\/(?:wiki|w\/index\.php)\/(?:File:|Special:FilePath\/)(.+)$/i);
    if (m) return `File:${m[1].replace(/ /g, '_')}`;
    const titulo = u.searchParams.get('title');
    if (titulo && /^File:/i.test(titulo)) return `File:${titulo.slice(5).replace(/ /g, '_')}`;
    return null;
  }

  if (host === 'upload.wikimedia.org' || host === 'thumb.wikimedia.org') {
    // /wikipedia/commons/a/ab/Nome.ext
    // /wikipedia/commons/thumb/a/ab/Nome.ext/640px-Nome.ext.jpg
    // /wikipedia/commons/transcoded/a/ab/Nome.ext/Nome.ext.480p.vp9.webm
    const partes = caminho.split('/').filter(Boolean);
    const idx = partes.findIndex((p) => p === 'commons');
    if (idx < 0) return null;
    const resto = partes.slice(idx + 1);
    let nome = '';
    if (resto[0] === 'thumb' || resto[0] === 'transcoded') nome = resto[3] || '';
    else nome = resto[2] || '';
    if (!nome || !nome.includes('.')) return null;
    return `File:${nome}`;
  }
  return null;
}

interface InfoWikimedia {
  url?: string;
  thumburl?: string;
  size?: number;
  width?: number;
  height?: number;
  duration?: number;
  mime?: string;
  mediatype?: string;
  derivatives?: {
    src?: string;
    type?: string;
    transcodekey?: string;
    width?: number;
    height?: number;
    bandwidth?: number;
  }[];
}

function tituloLegivel(titulo: string): string {
  return titulo.replace(/^File:/i, '').replace(/_/g, ' ').replace(/\.[^.]+$/, '');
}

function extensaoUrl(url: string): string {
  return (url.split('?')[0].match(/\.([a-z0-9]+)$/i)?.[1] || '').toUpperCase();
}

export function parseWikimedia(
  dados: unknown,
  titulo: string,
  sourceUrl: string
): ExtractedMedia | null {
  if (!dados || typeof dados !== 'object') return null;
  const pages = (dados as Record<string, unknown>).query as
    | Record<string, unknown>
    | undefined;
  const paginas = pages?.pages as Record<string, Record<string, unknown>> | undefined;
  if (!paginas) return null;
  const pagina = Object.values(paginas)[0];
  if (!pagina || 'missing' in pagina) return null;

  const imageinfo = (Array.isArray(pagina.imageinfo)
    ? pagina.imageinfo[0]
    : undefined) as InfoWikimedia | undefined;
  const videoinfo = (Array.isArray(pagina.videoinfo)
    ? pagina.videoinfo[0]
    : undefined) as InfoWikimedia | undefined;
  const info = videoinfo || imageinfo;
  if (!info?.url) return null;

  const original = semRastreio(info.url);
  if (!hostPermitido(original, ['wikimedia.org'])) return null;
  const capaBruta = imageinfo?.thumburl ? semRastreio(imageinfo.thumburl) : '';
  const capa = capaBruta && hostPermitido(capaBruta, ['wikimedia.org']) ? capaBruta : '';
  const mediatype = (info.mediatype || '').toUpperCase();
  const nome = tituloLegivel(limparTexto(pagina.title) || titulo);
  const duracao = Math.round(info.duration || 0);

  const base = {
    id: titulo,
    title: truncar(nome, 120),
    author: 'Wikimedia Commons',
    duration: duracao,
    thumbnail: capa,
    platform: 'wikimedia',
    platformLabel: 'Wikimedia Commons',
    sourceUrl,
    width: info.width || undefined,
    height: info.height || undefined,
    filesize: info.size || undefined,
  };

  if (mediatype === 'VIDEO') {
    const derivs = (videoinfo?.derivatives || [])
      .filter(
        (d) =>
          d.src &&
          /\.(webm|mp4|mov|ogv)$/i.test(d.src.split('?')[0]) &&
          hostPermitido(d.src, ['wikimedia.org'])
      )
      .sort((a, b) => (b.height || 0) - (a.height || 0));
    // Tamanho do transcodificado: bandwidth oficial × duração
    // (conferido com ffprobe: bateu no byte). Sem bandwidth/duração,
    // nenhum número inventado.
    const tamanhoDeriv = (d: { bandwidth?: number }) =>
      d.bandwidth && duracao > 0 ? Math.round((d.bandwidth * duracao) / 8) : 0;
    const qualities: MediaQuality[] = derivs.map((d) => {
      const ext = extensaoUrl(d.src!);
      return {
        quality: d.height ? `${d.height}p` : ext,
        label: d.height ? `${d.height}p · ${ext}` : ext,
        url: semRastreio(d.src!),
        format: ext,
        size: tamanhoLegivel(tamanhoDeriv(d)) || undefined,
      };
    });
    // Original gigante entra por último, rotulado e com tamanho —
    // nunca é o principal quando há transcodificado razoável.
    const extOriginal = extensaoUrl(original);
    const qualidadeOriginal: MediaQuality = {
      quality: info.height ? `${info.height}p` : extOriginal,
      label: `Original · ${extOriginal}`,
      url: original,
      format: extOriginal,
      size: tamanhoLegivel(info.size || 0) || undefined,
    };
    const todas = [...qualities, qualidadeOriginal];
    const principal = qualities[0]?.url || original;
    return {
      ...base,
      thumbnail: capa || '',
      directVideoUrl: principal,
      mediaType: 'video',
      qualities: todas,
      // Tamanho/formato do principal, não do original gigante.
      filesize: derivs[0] ? tamanhoDeriv(derivs[0]) || undefined : info.size || undefined,
      format: qualities[0]?.format || extOriginal,
      hasAudio: true,
      note: 'Vídeo do Commons em WebM/OGV (sem MP4) — toca no Android/Chrome; capa em JPG também disponível.',
    };
  }

  if (mediatype === 'AUDIO') {
    const ext = extensaoUrl(original);
    return {
      ...base,
      thumbnail: capa,
      directVideoUrl: '',
      audioUrl: original,
      mediaType: 'audio',
      imageUrl: capa || undefined,
      qualities: [{
        quality: 'Original',
        label: 'Original',
        url: original,
        format: ext,
        size: tamanhoLegivel(info.size || 0) || undefined,
      }],
      format: ext || undefined,
      hasAudio: true,
    };
  }

  // BITMAP / DRAWING / etc: imagem original + thumb como reserva.
  return {
    ...base,
    thumbnail: capa || original,
    directVideoUrl: '',
    mediaType: 'image',
    imageUrl: original,
    images: capa && capa !== original ? [original, capa] : [original],
    qualities: [],
    format: extensaoUrl(original) || 'JPG',
    somenteCapaDefinitiva: true,
  };
}

export async function tryWikimedia(
  url: string,
  fetchFn: FetchFn = fetch as unknown as FetchFn
): Promise<ExtractedMedia | null> {
  const titulo = extrairTituloWikimedia(url);
  if (!titulo) return null;
  const params = new URLSearchParams({
    action: 'query',
    titles: titulo,
    prop: 'imageinfo|videoinfo',
    iiprop: 'url|size|mime|mediatype',
    iiurlwidth: '640',
    viprop: 'url|size|mime|mediatype|derivatives',
    format: 'json',
  });
  try {
    const resp = await fetchFn(`https://commons.wikimedia.org/w/api.php?${params}`, {
      headers: { 'User-Agent': UA_WIKIMEDIA, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (resp.status !== 200) return null;
    return parseWikimedia(await resp.json(), titulo, url);
  } catch {
    return null;
  }
}
