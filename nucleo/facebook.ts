// Facebook público — extrator próprio, puro e testável (20/12/2026).
//
// O que a página pública entrega sem login (medido ao vivo em 20/12/2026):
// - HTML do vídeo/reel traz JSON embutido com browser_native_hd_url e
//   browser_native_sd_url (MP4 progressivo já com áudio) + og:image.
// - og:video NÃO vem (0/11 na amostra): a rede genérica og sozinha só
//   pegaria a capa. O arquivo mora no JSON embutido.
// - UA completo de Chrome tomou HTTP 400 em reel/share; UA simples e
//   honesto + Accept: text/html entregou a página completa. Sem Accept
//   de HTML, vem versão enxuta sem os campos de vídeo.
// - Foto pública redireciona pra /login na página principal, mas o
//   embed público (plugins/post.php) expõe a imagem. Embed de vídeo
//   (plugins/video.php) traz hd_src/sd_src e serve de segunda via.
// - m.facebook.com / mbasic: login-wall (deprecados). oEmbed tokenless
//   só devolve o HTML do player, sem mídia nem capa.
//
// Regras: só conteúdo público, sem login, sem cookie de conta, sem
// terceiro. Fetcher nunca lança; sem vídeo mas com capa, entrega a
// capa. URL de mídia só sai com host fbcdn.net/facebook.com. O MP4 já
// vem com áudio; a sonda MP4 do núcleo mede o bitrate real depois.
import type { ExtractedMedia, MediaQuality } from './extractors.ts';
import { limparTexto, metaConteudo, urlMidiaPlataforma } from './plataformas-novas.ts';

export type FetchFn = (
  url: string,
  init?: { headers?: Record<string, string>; redirect?: string; signal?: AbortSignal }
) => Promise<{
  status: number;
  url: string;
  text(): Promise<string>;
}>;

export interface FacebookUrlInfo {
  tipo: 'video' | 'reel' | 'foto' | 'share-video' | 'share-reel' | 'share-post' | 'curto';
  id: string; // id numérico quando conhecido; código do share/fb.watch senão
  pagina?: string;
}

const HOSTS_FACEBOOK = ['facebook.com', 'fb.watch', 'fb.me'];
const SUFIXOS_MIDIA = ['fbcdn.net', 'facebook.com'];

function hostComSufixo(host: string, sufixo: string): boolean {
  return host === sufixo || host.endsWith(`.${sufixo}`);
}

export function parseFacebookUrl(rawUrl: string): FacebookUrlInfo | null {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase();
  if (!HOSTS_FACEBOOK.some((s) => hostComSufixo(host, s))) return null;

  const partes = u.pathname.split('/').filter(Boolean);

  if (host === 'fb.watch' || host === 'fb.me') {
    return partes[0] ? { tipo: 'curto', id: partes[0] } : null;
  }
  // /reel/<id>
  if (partes[0] === 'reel' && /^\d+$/.test(partes[1] || '')) {
    return { tipo: 'reel', id: partes[1] };
  }
  // /watch/?v=<id> e /video.php?v=<id>
  if ((partes[0] === 'watch' || partes[0] === 'video.php') && /^\d+$/.test(u.searchParams.get('v') || '')) {
    return { tipo: 'video', id: u.searchParams.get('v') as string };
  }
  // /share/(r|v|p)/<código>
  if (partes[0] === 'share' && partes[2]) {
    const mapa = { r: 'share-reel', v: 'share-video', p: 'share-post' } as const;
    const tipo = mapa[partes[1] as keyof typeof mapa];
    if (tipo) return { tipo, id: partes[2] };
    return null;
  }
  // /photo/?fbid=<id> e /photo.php?fbid=<id>
  if ((partes[0] === 'photo' || partes[0] === 'photo.php') && /^\d+$/.test(u.searchParams.get('fbid') || '')) {
    return { tipo: 'foto', id: u.searchParams.get('fbid') as string };
  }
  // /<página>/videos/(<slug>/)?<id>
  const idxVideos = partes.indexOf('videos');
  if (idxVideos > 0) {
    const ultimo = partes[partes.length - 1];
    if (/^\d+$/.test(ultimo)) return { tipo: 'video', id: ultimo, pagina: partes[0] };
  }
  // /<página>/photos/.../<id>
  const idxPhotos = partes.indexOf('photos');
  if (idxPhotos > 0) {
    const ultimo = partes[partes.length - 1];
    if (/^\d+$/.test(ultimo)) return { tipo: 'foto', id: ultimo, pagina: partes[0] };
  }
  // Perfil/página/feed não apontam pra uma mídia: recusar em vez de
  // entregar a capa do perfil como se fosse a do vídeo.
  return null;
}

// ---------------------------------------------------------------------------
// Parser puro
// ---------------------------------------------------------------------------

/** Campo string do JSON embutido: "chave":"valor" (com escapes). */
export function campoJson(html: string, chave: string): string {
  const m = html.match(new RegExp(`"${chave}":"((?:[^"\\\\]|\\\\.)*)"`));
  if (!m) return '';
  try {
    return limparTexto(JSON.parse(`"${m[1]}"`));
  } catch {
    return limparTexto(m[1]);
  }
}

export function urlMidiaFacebook(valor: string): string {
  return urlMidiaPlataforma(valor, SUFIXOS_MIDIA);
}

/**
 * Título do og:title vem como "10 mil visualizações · 387 reações |
 * <legenda> | Facebook" (ou "… | <legenda> | <Página>"). Tira o prefixo
 * de métricas e o sufixo da plataforma; a legenda é o título útil.
 */
export function tituloLimpo(ogTitle: string): string {
  let t = limparTexto(ogTitle);
  const partes = t.split(' | ').map((p) => p.trim()).filter(Boolean);
  if (partes.length >= 2 && /visualiza|reaç|views|reactions/i.test(partes[0])) {
    partes.shift();
  }
  if (partes.length >= 2 && partes[partes.length - 1] === 'Facebook') {
    partes.pop();
  }
  t = partes.join(' | ') || t;
  return t.length > 300 ? `${t.slice(0, 299).trimEnd()}…` : t;
}

export function parseFacebookHtml(
  html: string,
  sourceUrl: string,
  info?: FacebookUrlInfo | null
): ExtractedMedia | null {
  try {
    if (!html || html.length < 100) return null;

    const hd =
      urlMidiaFacebook(campoJson(html, 'browser_native_hd_url')) ||
      urlMidiaFacebook(campoJson(html, 'hd_src')) ||
      urlMidiaFacebook(campoJson(html, 'playable_url_quality_hd'));
    const sd =
      urlMidiaFacebook(campoJson(html, 'browser_native_sd_url')) ||
      urlMidiaFacebook(campoJson(html, 'sd_src')) ||
      urlMidiaFacebook(campoJson(html, 'playable_url'));
    // Capa: og:image ou preferred_thumbnail. Nunca "qualquer jpg da
    // página" — a página traz thumbs de outros vídeos e avatares.
    let capa = urlMidiaFacebook(metaConteudo(html, 'og:image'));
    if (!capa) {
      const m = html.match(/"preferred_thumbnail":\{"image":\{"uri":"((?:[^"\\]|\\.)*)"/);
      if (m) {
        try {
          capa = urlMidiaFacebook(limparTexto(JSON.parse(`"${m[1]}"`)));
        } catch {
          capa = '';
        }
      }
    }
    // Embed de foto (plugins/post.php): a imagem do post é o jpg de
    // scontent com t39.30808 (foto) — avatar é t39.30808-1, capa de
    // vídeo é t15/t51. Só usar quando o link é de foto/post.
    let foto = '';
    if (!hd && !sd && (info?.tipo === 'foto' || info?.tipo === 'share-post')) {
      const imgs = html
        .replace(/\\\//g, '/')
        .match(/https:\/\/scontent[^"'\s]+\.jpg[^"'\s]*/g) || [];
      for (const bruta of imgs) {
        const limpa = urlMidiaFacebook(limparTexto(bruta));
        if (limpa && /\/t39\.30808-6\//.test(limpa)) {
          foto = limpa;
          break;
        }
      }
    }

    const duracaoMs = Number((html.match(/"playable_duration_in_ms":(\d+)/) || [])[1] || 0);
    const titulo =
      tituloLimpo(metaConteudo(html, 'og:title')) ||
      (foto ? 'Foto do Facebook' : 'Vídeo do Facebook');
    const descricao = limparTexto(metaConteudo(html, 'og:description')) || undefined;
    const id =
      (info && /^\d+$/.test(info.id) ? info.id : '') ||
      campoJson(html, 'video_id') ||
      'facebook';

    const base: ExtractedMedia = {
      id,
      title: titulo,
      author: info?.pagina || 'Facebook',
      duration: duracaoMs > 0 ? Math.round(duracaoMs / 1000) : 0,
      thumbnail: capa || foto,
      platform: 'facebook',
      platformLabel: 'Facebook',
      directVideoUrl: '',
      qualities: [],
      description: descricao,
      sourceUrl
    };

    const qualities: MediaQuality[] = [];
    if (hd) qualities.push({ quality: 'hd', label: 'HD (MP4)', url: hd, format: 'MP4' });
    if (sd && sd !== hd) qualities.push({ quality: 'sd', label: 'SD (MP4)', url: sd, format: 'MP4' });

    if (qualities.length > 0) {
      return {
        ...base,
        mediaType: 'video',
        directVideoUrl: qualities[0].url,
        imageUrl: capa || undefined,
        qualities,
        availableResolutions: qualities.map((q) => q.quality),
        format: 'MP4',
        hasAudio: true,
        note: capa
          ? undefined
          : 'O Facebook não anunciou a capa deste vídeo; o arquivo continua baixável.'
      };
    }
    if (foto) {
      return {
        ...base,
        mediaType: 'image',
        thumbnail: foto,
        imageUrl: foto,
        images: [foto],
        format: 'JPG',
        // Foto do embed é o que há sem login: fallback não melhora.
        somenteCapaDefinitiva: true,
        note: 'Foto pública entregue pelo embed do Facebook, no tamanho que ele anuncia.'
      };
    }
    if (capa) {
      return {
        ...base,
        mediaType: 'image',
        imageUrl: capa,
        images: [capa],
        format: 'JPG',
        note: 'O Facebook só anunciou a capa deste conteúdo sem login. A capa continua baixável.'
      };
    }
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Fetcher (nunca lança)
// ---------------------------------------------------------------------------

// UA simples e honesto: o UA completo de Chrome tomou 400 em reel/share
// na medição; este entregou a página completa. Accept de HTML é o que
// faz vir o JSON com os campos de vídeo.
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; DownHub/1.0)',
  Accept: 'text/html,application/xhtml+xml',
  'Accept-Language': 'pt-BR,pt;q=0.9'
};
const LIMITE_HTML = 4_000_000;

async function baixar(
  fetchFn: FetchFn,
  url: string
): Promise<{ html: string; urlFinal: string } | null> {
  try {
    const resp = await fetchFn(url, { headers: HEADERS, redirect: 'follow', signal: AbortSignal.timeout(12000) });
    if (resp.status < 200 || resp.status >= 400) return null;
    const html = (await resp.text()).slice(0, LIMITE_HTML);
    return { html, urlFinal: resp.url || url };
  } catch {
    return null;
  }
}

function ehLogin(urlFinal: string): boolean {
  try {
    return new URL(urlFinal).pathname.startsWith('/login');
  } catch {
    return false;
  }
}

export async function tryFacebook(
  rawUrl: string,
  fetchFn: FetchFn = fetch as unknown as FetchFn
): Promise<ExtractedMedia | null> {
  try {
    const info = parseFacebookUrl(rawUrl);
    if (!info) return null;
    const url = rawUrl.trim();

    // Foto/share-post: a página principal redireciona pra login sem
    // sessão; o embed público é a via que entrega a imagem.
    if (info.tipo === 'foto' || info.tipo === 'share-post') {
      const embed = `https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(url)}`;
      const pagina = await baixar(fetchFn, embed);
      if (pagina) {
        const resultado = parseFacebookHtml(pagina.html, url, info);
        if (resultado) return resultado;
      }
      return null;
    }

    const pagina = await baixar(fetchFn, url);
    if (pagina && !ehLogin(pagina.urlFinal)) {
      const resultado = parseFacebookHtml(pagina.html, url, info);
      if (resultado && resultado.directVideoUrl) return resultado;
      // Só capa na página principal: guardar e tentar o embed pelo
      // arquivo antes de desistir do vídeo.
      const soCapa = resultado;
      const embed = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false`;
      const paginaEmbed = await baixar(fetchFn, embed);
      if (paginaEmbed) {
        const doEmbed = parseFacebookHtml(paginaEmbed.html, url, info);
        if (doEmbed && doEmbed.directVideoUrl) {
          return { ...doEmbed, thumbnail: doEmbed.thumbnail || soCapa?.thumbnail || '' };
        }
      }
      return soCapa;
    }

    // Página principal caiu em login/erro: embed público como última via.
    const embed = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false`;
    const paginaEmbed = await baixar(fetchFn, embed);
    if (paginaEmbed) return parseFacebookHtml(paginaEmbed.html, url, info);
    return null;
  } catch {
    return null;
  }
}
