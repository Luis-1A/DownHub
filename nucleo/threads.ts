// Threads público — extrator próprio, puro e testável (20/12/2026).
//
// O que a página pública entrega sem login (medido ao vivo em 20/12/2026):
// - GET threads.com/@user/post/<code> com UA simples e honesto
//   ("Mozilla/5.0") + Accept: text/html devolve SSR completo (~0,9–1,5 MB)
//   com <script> JSON parseável: o objeto do post (code == code da URL)
//   traz media_type (1 foto, 2 vídeo, 8 carrossel, 19 texto),
//   video_versions (MP4 progressivo já com áudio), image_versions2
//   (candidatas até o tamanho original), carousel_media e og:image.
// - UA completo de Chrome devolve só a casca do app (~285 KB, sem og,
//   sem video_versions). Sem Accept: text/html também perde o JSON.
//   UA vazio idem. Não é fingir crawler: é UA mínimo e honesto.
// - og:video NÃO vem (0/12 na amostra): a rede genérica og sozinha só
//   pegaria a capa. O arquivo mora no JSON embutido.
// - video_versions traz 3 itens (type 101/102/103) que são o MESMO
//   arquivo (mesmo tamanho): deduplicar por dimensão, senão a tela
//   mostra 3 qualidades falsas.
// - Embed público /@user/post/<code>/embed (~43 KB) traz 1 MP4 (mesmo
//   arquivo) + 1 JPG: segunda via barata. oEmbed tokenless só devolve
//   o blockquote do player, sem mídia/capa — não serve pra baixar.
// - threads.net redireciona pra threads.com; /t/<code> (link de
//   compartilhar) redireciona pro permalink com @user.
//
// Regras: só conteúdo público, sem login, sem cookie de conta, sem
// terceiro. Fetcher nunca lança; sem vídeo mas com capa, entrega a
// capa. URL de mídia só sai com host cdninstagram.com/fbcdn.net.
// O MP4 já vem com áudio; a sonda MP4 do núcleo mede o bitrate real
// depois (ver wiring em extractors.ts).
import type { ExtractedMedia, MediaQuality } from './extractors.ts';
import { limparTexto, metaConteudo, urlMidiaPlataforma } from './plataformas-novas.ts';

export type FetchFn = (
  url: string,
  init?: { headers?: Record<string, string>; redirect?: string; signal?: AbortSignal }
) => Promise<{
  status: number;
  url?: string;
  text(): Promise<string>;
}>;

const SUFIXOS_MIDIA = ['cdninstagram.com', 'fbcdn.net'];
const UA_SIMPLES = 'Mozilla/5.0';
const LIMITE_HTML = 4_000_000;

export interface ThreadsUrlInfo {
  usuario?: string;
  code: string;
}

export function parseThreadsUrl(rawUrl: string): ThreadsUrlInfo | null {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== '80' && u.port !== '443') return null;
  const host = u.hostname.toLowerCase();
  if (host !== 'threads.com' && host !== 'www.threads.com' &&
      host !== 'threads.net' && host !== 'www.threads.net') {
    return null;
  }
  let partes: string[];
  try {
    partes = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  // /@usuario/post/<code>
  if (partes.length >= 3 && partes[0].startsWith('@') && partes[1] === 'post') {
    const code = partes[2];
    if (/^[A-Za-z0-9_-]{5,}$/.test(code)) {
      return { usuario: partes[0].slice(1), code };
    }
    return null;
  }
  // /t/<code> — link curto de compartilhar
  if (partes.length >= 2 && partes[0] === 't' && /^[A-Za-z0-9_-]{5,}$/.test(partes[1])) {
    return { code: partes[1] };
  }
  return null;
}

type Obj = Record<string, unknown>;

function ehObj(v: unknown): v is Obj {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function truncar(texto: string, limite: number): string {
  if (texto.length <= limite) return texto;
  return `${texto.slice(0, limite - 1).trimEnd()}…`;
}

/**
 * Acha o objeto do post no JSON embutido: scripts <script>{...}</script>
 * são JSON válido; o alvo é o objeto com code == code da URL e
 * media_type. A página também traz respostas de outros posts — casar
 * pelo code é o que impede pegar a mídia de um comentário.
 */
export function acharPostThreads(html: string, code: string): Obj | null {
  let melhor: Obj | null = null;
  let melhorScore = -1;
  let visitados = 0;
  const visitar = (o: unknown): void => {
    if (!o || typeof o !== 'object' || ++visitados > 400_000) return;
    if (ehObj(o) && o.code === code && 'media_type' in o) {
      // Prefere o objeto mais completo (o do data.media, não um resumo).
      const score =
        Object.keys(o).length +
        (o.video_versions ? 50 : 0) +
        (o.image_versions2 ? 50 : 0) +
        (Array.isArray(o.carousel_media) ? 50 : 0);
      if (score > melhorScore) {
        melhor = o;
        melhorScore = score;
      }
    }
    for (const v of Object.values(o as Obj)) visitar(v);
  };
  for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
    const s = m[1].trim();
    if (!s.startsWith('{')) continue;
    try {
      visitar(JSON.parse(s));
    } catch {
      // script não-JSON: ignora
    }
  }
  return melhor;
}

interface Candidata {
  url: string;
  width: number;
  height: number;
}

function candidatasImagem(media: Obj): Candidata[] {
  const iv = ehObj(media.image_versions2) ? media.image_versions2 : null;
  const lista = iv && Array.isArray(iv.candidates) ? iv.candidates : [];
  const out: Candidata[] = [];
  for (const c of lista) {
    if (!ehObj(c)) continue;
    const url = urlMidiaPlataforma(c.url, SUFIXOS_MIDIA);
    if (!url) continue;
    out.push({
      url,
      width: typeof c.width === 'number' ? c.width : 0,
      height: typeof c.height === 'number' ? c.height : 0
    });
  }
  return out.sort((a, b) => b.width * b.height - a.width * a.height);
}

interface VersaoVideo {
  url: string;
  width: number;
  height: number;
}

function versoesVideo(media: Obj): VersaoVideo[] {
  const lista = Array.isArray(media.video_versions) ? media.video_versions : [];
  const vistos = new Set<string>();
  const out: VersaoVideo[] = [];
  for (const v of lista) {
    if (!ehObj(v)) continue;
    const url = urlMidiaPlataforma(v.url, SUFIXOS_MIDIA);
    if (!url) continue;
    const width = typeof v.width === 'number' ? v.width : 0;
    const height = typeof v.height === 'number' ? v.height : 0;
    // type 101/102/103 são o mesmo arquivo: uma entrada por dimensão.
    const chave = `${width}x${height}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push({ url, width, height });
  }
  return out.sort((a, b) => b.width * b.height - a.width * a.height);
}

function duracaoDoPost(media: Obj): number {
  if (typeof media.video_duration === 'number' && media.video_duration > 0) {
    return Math.round(media.video_duration);
  }
  const manifest = typeof media.video_dash_manifest === 'string'
    ? media.video_dash_manifest
    : '';
  const m = manifest.match(/mediaPresentationDuration="PT([\d.]+)S"/);
  return m ? Math.round(parseFloat(m[1])) : 0;
}

function qualidadesDe(versoes: VersaoVideo[]): MediaQuality[] {
  return versoes.map((v, i) => {
    const menor = Math.min(v.width, v.height) || v.height;
    return {
      quality: i === 0 ? 'original' : `${menor}p`,
      label: menor ? `MP4 ${menor}p` : 'MP4',
      url: v.url,
      format: 'MP4'
    };
  });
}

export function parseThreadsHtml(
  html: string,
  info: ThreadsUrlInfo,
  sourceUrl: string
): ExtractedMedia | null {
  const ogImage = metaConteudo(html, 'og:image');
  const ogDesc = metaConteudo(html, 'og:description');
  const post = acharPostThreads(html, info.code);

  const capaOg = urlMidiaPlataforma(ogImage, SUFIXOS_MIDIA);

  if (!post) {
    // Sem o objeto do post, a capa og é reserva: o wiring ainda deixa
    // o fallback tentar o arquivo atrás dela antes de devolvê-la.
    if (!capaOg) return null;
    return {
      id: info.code,
      title: truncar(ogDesc || 'Post do Threads', 120),
      author: info.usuario ? `@${info.usuario}` : 'Threads',
      duration: 0,
      thumbnail: capaOg,
      platform: 'threads',
      platformLabel: 'Threads',
      directVideoUrl: '',
      mediaType: 'image',
      imageUrl: capaOg,
      images: [capaOg],
      qualities: [],
      description: ogDesc || undefined,
      sourceUrl,
      note: 'Só a capa pública veio nesta página.'
    };
  }

  const user = ehObj(post.user) ? post.user : {};
  const username = limparTexto(user.username) || info.usuario || '';
  const caption = ehObj(post.caption) ? limparTexto(post.caption.text) : '';
  const imagens = candidatasImagem(post);
  const capa = imagens[0]?.url || capaOg;
  const base: ExtractedMedia = {
    id: info.code,
    title: truncar(caption.split('\n')[0] || ogDesc || `Post de @${username} no Threads`, 120),
    author: username ? `@${username}` : 'Threads',
    duration: duracaoDoPost(post),
    thumbnail: capa,
    platform: 'threads',
    platformLabel: 'Threads',
    directVideoUrl: '',
    qualities: [],
    description: caption || ogDesc || undefined,
    sourceUrl,
    width: typeof post.original_width === 'number' ? post.original_width : undefined,
    height: typeof post.original_height === 'number' ? post.original_height : undefined
  };

  const mediaType = typeof post.media_type === 'number' ? post.media_type : 0;

  // Vídeo (2) ou qualquer post com video_versions.
  const versoes = versoesVideo(post);
  if (versoes.length > 0) {
    return {
      ...base,
      mediaType: 'video',
      directVideoUrl: versoes[0].url,
      qualities: qualidadesDe(versoes),
      width: versoes[0].width || base.width,
      height: versoes[0].height || base.height,
      hasAudio: typeof post.has_audio === 'boolean' ? post.has_audio : undefined,
      format: 'MP4'
    };
  }

  // Carrossel (8): fotos na ordem; vídeo dentro vira directVideoUrl.
  if (Array.isArray(post.carousel_media) && post.carousel_media.length > 0) {
    const fotos: string[] = [];
    let video: VersaoVideo | undefined;
    let videoAudio: boolean | undefined;
    for (const item of post.carousel_media) {
      if (!ehObj(item)) continue;
      const vs = versoesVideo(item);
      if (vs.length > 0 && !video) {
        video = vs[0];
        videoAudio = typeof item.has_audio === 'boolean' ? item.has_audio : undefined;
      }
      const img = candidatasImagem(item)[0];
      if (img) fotos.push(img.url);
    }
    if (video) {
      // Carrossel misto: vídeo principal + fotos baixáveis ao lado.
      // imageUrl/photoCount acompanham images pra tela e histórico
      // enxergarem as fotos; isPhotoMode NÃO entra aqui (isso é o
      // slideshow do TikTok e trocaria o vídeo de verdade por ele).
      return {
        ...base,
        mediaType: 'video',
        directVideoUrl: video.url,
        qualities: qualidadesDe([video]),
        thumbnail: fotos[0] || capa,
        imageUrl: fotos[0],
        images: fotos.length ? fotos : undefined,
        photoCount: fotos.length || undefined,
        hasAudio: videoAudio,
        format: 'MP4',
        note: fotos.length > 0
          ? 'Carrossel com vídeo: o vídeo principal está aqui embaixo e as fotos também, uma a uma.'
          : undefined
      };
    }
    if (fotos.length > 0) {
      return {
        ...base,
        mediaType: 'image',
        imageUrl: fotos[0],
        images: fotos,
        thumbnail: fotos[0],
        isPhotoMode: fotos.length > 1,
        photoCount: fotos.length,
        // Fotos reais do post: nenhum fallback entrega mais que isso.
        somenteCapaDefinitiva: true
      };
    }
  }

  // Foto (1) — candidata maior é o tamanho original.
  if (mediaType === 1 && imagens.length > 0) {
    return {
      ...base,
      mediaType: 'image',
      imageUrl: imagens[0].url,
      images: [imagens[0].url],
      thumbnail: imagens[0].url,
      width: imagens[0].width || base.width,
      height: imagens[0].height || base.height,
      somenteCapaDefinitiva: true
    };
  }

  // Texto (19) ou mídia não reconhecida: capa garantida se existir.
  // Texto é definitivo (não há arquivo atrás); mídia estranha fica de
  // reserva pro fallback tentar.
  if (capa) {
    return {
      ...base,
      mediaType: 'image',
      imageUrl: capa,
      images: [capa],
      thumbnail: capa,
      somenteCapaDefinitiva: mediaType === 19 || undefined,
      note: mediaType === 19
        ? 'Post só de texto: vai a capa pública.'
        : 'Só a capa pública veio nesta página.'
    };
  }
  return null;
}

/** Embed público: 1 MP4 + 1 JPG em HTML pequeno. Segunda via. */
export function parseThreadsEmbedHtml(
  html: string,
  info: ThreadsUrlInfo,
  sourceUrl: string
): ExtractedMedia | null {
  const urls = [...html.matchAll(/https:[^"\\\s<>]+/g)]
    .map((m) => urlMidiaPlataforma(m[0].replace(/&amp;/g, '&'), SUFIXOS_MIDIA))
    .filter(Boolean);
  const mp4 = urls.find((u) => /\.mp4(\?|$)/.test(u));
  const jpg = urls.find((u) => /\.jpg(\?|$)/.test(u));
  if (!mp4 && !jpg) return null;
  const base: ExtractedMedia = {
    id: info.code,
    title: info.usuario ? `Post de @${info.usuario} no Threads` : 'Post do Threads',
    author: info.usuario ? `@${info.usuario}` : 'Threads',
    duration: 0,
    thumbnail: jpg || '',
    platform: 'threads',
    platformLabel: 'Threads',
    directVideoUrl: mp4 || '',
    qualities: mp4
      ? [{ quality: 'original', label: 'MP4', url: mp4, format: 'MP4' }]
      : [],
    sourceUrl
  };
  if (!mp4 && jpg) {
    return { ...base, mediaType: 'image', imageUrl: jpg, images: [jpg] };
  }
  return { ...base, mediaType: 'video', format: 'MP4' };
}

const HEADERS = {
  'User-Agent': UA_SIMPLES,
  Accept: 'text/html',
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8'
};

async function baixar(fetchFn: FetchFn, url: string): Promise<string | null> {
  try {
    const resp = await fetchFn(url, {
      headers: HEADERS,
      redirect: 'follow',
      signal: AbortSignal.timeout(12000)
    });
    if (resp.status !== 200) return null;
    return (await resp.text()).slice(0, LIMITE_HTML);
  } catch {
    return null;
  }
}

export async function tryThreads(
  rawUrl: string,
  fetchFn: FetchFn = fetch as unknown as FetchFn
): Promise<ExtractedMedia | null> {
  try {
    const info = parseThreadsUrl(rawUrl);
    if (!info) return null;
    const pagina = info.usuario
      ? `https://www.threads.com/@${encodeURIComponent(info.usuario)}/post/${info.code}`
      : `https://www.threads.com/t/${info.code}`;
    const html = await baixar(fetchFn, pagina);
    if (html) {
      const media = parseThreadsHtml(html, info, rawUrl);
      if (media && (media.directVideoUrl || media.somenteCapaDefinitiva)) return media;
      // Página veio mas só com capa de reserva (ou nada): tenta o embed
      // pelo arquivo antes de devolver a reserva.
      if (info.usuario) {
        const emb = await baixar(fetchFn, `${pagina}/embed`);
        if (emb) {
          const viaEmbed = parseThreadsEmbedHtml(emb, info, rawUrl);
          if (viaEmbed?.directVideoUrl) {
            return { ...viaEmbed, thumbnail: viaEmbed.thumbnail || media?.thumbnail || '' };
          }
        }
      }
      return media;
    }
    // Página principal falhou: embed direto (quando há @usuario).
    if (info.usuario) {
      const emb = await baixar(fetchFn, `${pagina}/embed`);
      if (emb) return parseThreadsEmbedHtml(emb, info, rawUrl);
    }
    return null;
  } catch {
    return null;
  }
}
