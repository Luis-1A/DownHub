// Regras puras de apresentação do resultado (sem React, testável).
//
// Nasceram das ressalvas da tela de 20/12/2026:
// (a) Carrossel misto do Threads (vídeo + fotos) chegava com
//     mediaType 'video' e images[] cheio, mas a seção de fotos da
//     tela só abria para foto principal — as fotos existiam no
//     resolve e não tinham botão nenhum. Regra da casa: nunca
//     impedir baixar, nem foto ao lado de vídeo.
// (b) Foto única do Threads/Bluesky mostrava "a música da
//     publicação não veio junto" — foto dessas plataformas não tem
//     música; o aviso só faz sentido onde foto pode ter música
//     (Instagram/TikTok) e mesmo assim só sem áudio de verdade.
// (c) Histórico local repetia a mesma mídia quando o link colado
//     variava (barra final, www, parâmetro de compartilhamento):
//     a deduplicação era por URL exata. Agora compara a URL
//     canônica e, como segunda chave, plataforma + id estável +
//     título (cobre handle x DID, /t/ x permalink etc.).
//
// isPhotoMode sozinho NÃO quer dizer slideshow: carrossel de
// Instagram/Bluesky/Telegram/Threads também marca isPhotoMode.
// Photo Mode do TikTok é post de fotos + música separada: a tela
// entrega as fotos na ordem e a música, sem prometer vídeo montado
// (o renderizador de slideshow precisa de ffmpeg e de estado em
// memória — nenhum dos dois existe numa função serverless; o código
// dele fica mantido no núcleo, fora da promessa da tela).

export interface MidiaTela {
  platform?: string;
  mediaType?: string;
  isPhotoMode?: boolean;
  directVideoUrl?: string;
  imageUrl?: string;
  proxyImageUrl?: string;
  images?: string[];
  proxyImages?: string[];
  audioUrl?: string;
  proxyAudioUrl?: string;
  downloadAudioUrl?: string;
  thumbnail?: string;
}

const limpas = (lista?: string[]): string[] =>
  Array.isArray(lista) ? [...new Set(lista.filter((u) => typeof u === 'string' && u.trim()))] : [];

/** Fotos da publicação, na ordem, preferindo as URLs via proxy. */
export function fotosDaPublicacao(media: MidiaTela | null | undefined): string[] {
  if (!media) return [];
  const viaProxy = limpas(media.proxyImages);
  const diretas = limpas(media.images);
  // A lista MAIS LONGA vence: proxyImages parcial (1 foto) não pode
  // encolher um carrossel de 10 fotos que veio em images[] — o vídeo
  // da foto tem que levar TODAS, em sequência. Empate: proxy (sem CORS).
  if (viaProxy.length > 0 && viaProxy.length >= diretas.length) return viaProxy;
  if (diretas.length > 0) return diretas;
  if (media.proxyImageUrl) return [media.proxyImageUrl];
  if (media.imageUrl) return [media.imageUrl];
  // Último recurso, nunca bloquear: post de foto que só trouxe a capa
  // (thumbnail) ainda baixa a capa, rotulada como capa na tela. Só pra
  // foto principal/Photo Mode — capa de vídeo não vira "foto do post"
  // (fotosAoLadoDoVideo continua exigindo a lista explícita).
  if ((media.mediaType === 'image' || ehPhotoModeTikTok(media)) && media.thumbnail) {
    return [media.thumbnail];
  }
  return [];
}

/**
 * Photo Mode do TikTok: post de fotos com música separada.
 * NÃO é vídeo: nenhum caminho da tela pode montar URL de slideshow
 * a partir daqui. O directVideoUrl antigo (/api/slideshow/...) só
 * entra como reconhecimento de resposta velha em cache, pra ela
 * também cair no fluxo de fotos + música em vez de num botão quebrado.
 */
export function ehPhotoModeTikTok(media: MidiaTela | null | undefined): boolean {
  if (!media?.isPhotoMode) return false;
  return media.platform === 'tiktok'
    || (media.directVideoUrl || '').startsWith('/api/slideshow/');
}

/** Nome antigo, mantido pros chamadores atuais: é o Photo Mode acima. */
export function ehSlideshowFotos(media: MidiaTela | null | undefined): boolean {
  return ehPhotoModeTikTok(media);
}

/** A foto é a mídia principal (player mostra foto, não vídeo). */
export function ehFotoPrincipal(media: MidiaTela | null | undefined): boolean {
  if (!media) return false;
  if (media.mediaType === 'image') return true;
  // Photo Mode do TikTok é foto principal mesmo se uma resposta
  // antiga vier sem mediaType.
  // Photo Mode é foto mesmo se a resposta antiga marcar mediaType
  // 'video' (slideshow): sem isto as fotos ficavam sem botão nenhum
  // (bestVideoUrl vazio + seção de foto fechada) e só a capa baixava.
  return ehPhotoModeTikTok(media);
}

/**
 * Fotos baixáveis ao lado de um vídeo de verdade (carrossel misto).
 * Só a lista explícita images/proxyImages conta: imageUrl/thumbnail
 * sozinhos são capa do vídeo, não foto do post.
 */
export function fotosAoLadoDoVideo(media: MidiaTela | null | undefined): string[] {
  if (!media || ehSlideshowFotos(media)) return [];
  if (media.mediaType === 'image' || media.mediaType === 'audio') return [];
  const temVideo = media.mediaType === 'video' || Boolean(media.directVideoUrl);
  if (!temVideo) return [];
  const viaProxy = limpas(media.proxyImages);
  const diretas = limpas(media.images);
  return viaProxy.length >= diretas.length ? viaProxy : diretas;
}

/**
 * Música da publicação de verdade: só quando o extrator entregou
 * audioUrl. proxyAudioUrl sozinho pode ser o áudio extraído do
 * próprio vídeo (api/resolve monta asAudio a partir do MP4) — isso
 * não é "música da publicação" e não pode virar player/aviso.
 */
export function musicaDaPublicacao(media: MidiaTela | null | undefined): string {
  if (!media) return '';
  if (media.audioUrl) return media.proxyAudioUrl || media.downloadAudioUrl || media.audioUrl;
  // Foto principal não tem vídeo de onde extrair áudio: se veio
  // proxy/download de áudio, é a música da publicação mesmo sem
  // audioUrl — antes ela sumia e ainda aparecia o aviso falso de
  // "a música não veio junto".
  if (ehFotoPrincipal(media)) return media.proxyAudioUrl || media.downloadAudioUrl || '';
  return '';
}

/**
 * Aviso "a música não veio junto": só em plataforma onde foto pode
 * ter música (Instagram/TikTok), foto principal e sem áudio real.
 * Threads/Bluesky/Facebook/Pinterest/Telegram/Kwai: foto é foto.
 */
export function mostrarAvisoMusicaFoto(media: MidiaTela | null | undefined): boolean {
  if (!media || !ehFotoPrincipal(media)) return false;
  if (musicaDaPublicacao(media)) return false;
  return media.platform === 'instagram' || media.platform === 'tiktok';
}

/**
 * Bloco "Som do vídeo" (enviar áudio do aparelho / música da
 * publicação / sem som): é o seletor de som do vídeo construído a
 * partir da foto. Sem vídeo de verdade — Photo Mode, post de fotos
 * (mediaType 'image') ou resposta sem directVideoUrl — ele só
 * confunde: promete um vídeo que não existe pra baixar na tela
 * (ressalva da tela de 20/12/2026 no Photo Mode). Só faz sentido
 * com vídeo de verdade; a URL antiga de slideshow não conta.
 */
export function mostrarSomDoVideo(media: MidiaTela | null | undefined): boolean {
  if (!media) return false;
  if (media.mediaType === 'image' || media.mediaType === 'audio') return false;
  if (ehPhotoModeTikTok(media)) return false;
  const url = (media.directVideoUrl || '').trim();
  return Boolean(url) && !url.startsWith('/api/slideshow/');
}

// ---------------------------------------------------------------------------
// Histórico local: deduplicação canônica
// ---------------------------------------------------------------------------

export interface ItemHistoricoMinimo {
  id?: string;
  title?: string;
  platform?: string;
  url: string;
}

// Parâmetros de rastreio/compartilhamento: não mudam a mídia.
const PARAMS_DESCARTAVEIS = new Set([
  'igsh', 'igshid', 'fbclid', 'gclid', 'dclid', 'msclkid', 'si', 'feature',
  'xmt', 's', 't', 'ref', 'ref_src', 'ref_url', 'mibextid', '__tn__', '__cft__',
  '_t', '_r', 'share_id', 'share_app_id', 'sender_device', 'is_from_webapp',
  'sender_web_id', 'web_id', 'checkpoint_src', 'locale', 'hl', 'ig_mid'
]);

const HOSTS_EQUIVALENTES: Record<string, string> = {
  'threads.net': 'threads.com',
  'twitter.com': 'x.com',
  'mobile.twitter.com': 'x.com',
  'telegram.me': 't.me'
};

/** URL canônica pra comparar histórico: mesmo post, link colado de jeitos diferentes. */
export function canonicalizarUrlHistorico(rawUrl: string): string {
  const bruto = (rawUrl || '').trim();
  let u: URL;
  try {
    u = new URL(bruto);
  } catch {
    return bruto.toLowerCase();
  }
  let host = u.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.)/, '');
  host = HOSTS_EQUIVALENTES[host] || host;
  let caminho = u.pathname.replace(/\/+$/, '') || '/';
  // Instagram, link de áudio: /reel/audio/<id> e /reels/audio/<id> são
  // o mesmo áudio (o extrator aceita as duas formas). Sem isto, a
  // entrada antiga numa forma não colapsava com a nova na outra.
  const igAudio = caminho.match(/^\/(?:reel|reels)\/audio\/(\d+)$/i);
  if (host === 'instagram.com' && igAudio) caminho = `/reels/audio/${igAudio[1]}`;
  // Instagram: /reel/<code>, /reels/<code>, /p/<code> e /tv/<code> são o mesmo post.
  const ig = caminho.match(/^(?:\/[^/]+)?\/(?:reel|reels|p|tv)\/([^/]+)$/);
  if (host === 'instagram.com' && ig) caminho = `/p/${ig[1]}`;
  // X: /usuario/status/<id> e /i/status/<id> são o mesmo post.
  const x = caminho.match(/^\/[^/]+\/status\/(\d+)$/);
  if (host === 'x.com' && x) caminho = `/status/${x[1]}`;
  // TikTok: /@usuario/video/<id> e /@usuario/photo/<id> pelo id.
  const tt = caminho.match(/^\/@[^/]+\/(?:video|photo)\/(\d+)$/);
  if (host.endsWith('tiktok.com') && tt) caminho = `/video/${tt[1]}`;
  // Threads: /t/<code> e /@usuario/post/<code> são o mesmo post.
  const th = caminho.match(/^(?:\/t\/([^/]+)|\/@[^/]+\/post\/([^/]+))$/);
  if (host === 'threads.com' && th) caminho = `/post/${th[1] || th[2]}`;
  const params = [...u.searchParams.entries()]
    .filter(([k]) => !PARAMS_DESCARTAVEIS.has(k.toLowerCase()) && !k.toLowerCase().startsWith('utm_'))
    .sort(([a], [b]) => a.localeCompare(b));
  const query = params.length
    ? `?${params.map(([k, v]) => `${k}=${v}`).join('&')}`
    : '';
  return `${host}${caminho}${query}`;
}

function idEstavel(item: ItemHistoricoMinimo): string {
  const id = (item.id || '').trim();
  if (id.length < 4 || id === item.url) return '';
  // Date.now() em milissegundos (13 dígitos) é id de reserva de
  // extrator sem id próprio: muda a cada extração, não identifica.
  if (/^1[5-9]\d{11}$/.test(id)) return '';
  return id;
}

// Título comparável: entrada antiga do áudio do Instagram gravou o
// og:title inteiro ("Artista | Música no Instagram") e a nova grava
// limpo ("Artista | Música"). O sufixo da plataforma sai só na
// comparação — o título guardado não é reescrito.
function tituloComparavel(titulo?: string): string {
  return (titulo || '').trim()
    .replace(/\s+(?:no|on)\s+Instagram\s*$/i, '')
    .replace(/\s*[•·-]\s*Instagram\s*$/i, '')
    .trim();
}

function mesmoItemHistorico(a: ItemHistoricoMinimo, b: ItemHistoricoMinimo): boolean {
  if (canonicalizarUrlHistorico(a.url) === canonicalizarUrlHistorico(b.url)) return true;
  // Segunda chave: mesma plataforma, mesmo id estável e mesmo título
  // (ex.: Bluesky por handle x por DID; link curto x permalink).
  const idA = idEstavel(a);
  const idB = idEstavel(b);
  const tituloA = tituloComparavel(a.title);
  return Boolean(
    idA && idA === idB
    && a.platform && a.platform === b.platform
    && tituloA
    && tituloA === tituloComparavel(b.title)
  );
}

/** Novo item no topo, sem repetir a mesma mídia; teto de itens mantido. */
export function mesclarHistorico<T extends ItemHistoricoMinimo>(
  anteriores: T[],
  novo: T,
  limite = 30
): T[] {
  return [novo, ...anteriores.filter((h) => !mesmoItemHistorico(h, novo))].slice(0, limite);
}

/** Limpa duplicados já gravados (mantém o mais recente de cada mídia). */
export function limparDuplicadosHistorico<T extends ItemHistoricoMinimo>(lista: T[]): T[] {
  const limpa: T[] = [];
  for (const item of lista) {
    if (item && typeof item.url === 'string'
      && !limpa.some((h) => mesmoItemHistorico(h, item))) {
      limpa.push(item);
    }
  }
  return limpa;
}
