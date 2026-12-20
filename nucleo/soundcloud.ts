// SoundCloud — extrator próprio, sem login, sem terceiro como núcleo.
//
// Método (provado ao vivo em 20/12/2026):
// 1. GET na página pública da faixa (UA de navegador, sem cookie de conta).
// 2. A página traz `window.__sc_hydration = [...]` com dois itens que
//    importam: `apiClient` (o client_id público que a própria página usa,
//    rotativo — `isExpiring: true`) e `sound` (metadados + transcodings).
// 3. Cada transcoding tem uma URL em api-v2.soundcloud.com; GET nela com
//    `?client_id=<da página>` devolve `{ url }` assinada (~2 h de validade).
//    Sem client_id responde 401; track_authorization não foi necessário
//    na faixa independente testada, mas vai junto quando a página o traz.
// 4. Faixa independente: transcodings abertos — hoje `aac_160k`/`aac_96k`
//    em HLS fMP4 (init.mp4 + segmentos .m4s, sem EXT-X-KEY: concatenar os
//    pedaços na ordem gera um .m4a tocável; medido 160.014 bps reais).
//    Presets legados (`mp3_1_0` progressivo, `opus_0_0`) seguem aceitos
//    pelo parser caso voltem a aparecer.
// 5. Faixa de gravadora: só transcodings `cbc-encrypted-hls` /
//    `ctr-encrypted-hls` (DRM). Não há arquivo aberto: o resultado é
//    capa em alta + aviso honesto — nunca impedir de baixar a capa.
//
// Mesmo espírito de nucleo/plataformas-novas.ts: parser puro separado do
// fetcher, fetcher nunca lança, URL de mídia só com host da plataforma.
//
// O download NÃO entrega a playlist HLS crua (isso baixaria um .m3u8 de
// texto): audioUrl/qualities apontam pra /api/stream?fonte=soundcloud,
// que relê a página na hora (client_id e assinaturas frescos) e transmite
// init+segmentos em sequência, montando o .m4a no caminho — sem
// bufferizar a faixa inteira na memória.
import type { ExtractedMedia, MediaQuality } from './extractors.ts';
import { metaConteudo, urlMidiaPlataforma } from './plataformas-novas.ts';

const UA_NAVEGADOR =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const TIMEOUT_MS = 10000;
const LIMITE_HTML_BYTES = 4_000_000;

// ---------------------------------------------------------------------------
// URL
// ---------------------------------------------------------------------------

export interface SoundCloudUrlInfo {
  tipo: 'faixa' | 'set' | 'curto';
  usuario?: string;
  slug?: string;
  /** Token de faixa privada (`/s-xxxx` no fim do caminho), quando houver. */
  segredo?: string;
}

const PRIMEIRO_SEGMENTO_RESERVADO = new Set([
  'discover', 'stream', 'upload', 'you', 'settings', 'search', 'pages',
  'charts', 'tags', 'people', 'groups', 'messages', 'notifications',
  'pro', 'go', 'terms-of-use', 'imprint', 'jobs', 'blog', 'press',
  'developers', 'popular', 'trending', 'stations', 'library', 'signin',
  'signup', 'logout', 'premium', 'artist', 'creators', 'mobile'
]);

const SEGUNDO_SEGMENTO_RESERVADO = new Set([
  'tracks', 'albums', 'reposts', 'likes', 'followers', 'following',
  'popular-tracks', 'comments', 'spotlight', 'insights'
]);

export function parseSoundCloudUrl(rawUrl: string): SoundCloudUrlInfo | null {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase();
  if (host === 'on.soundcloud.com' || host === 'snd.sc') return { tipo: 'curto' };
  if (host !== 'soundcloud.com' && host !== 'www.soundcloud.com' && host !== 'm.soundcloud.com') {
    return null;
  }
  const segmentos = u.pathname.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  if (segmentos.length < 2) return null;
  const [usuario, segundo, terceiro, quarto] = segmentos;
  if (PRIMEIRO_SEGMENTO_RESERVADO.has(usuario.toLowerCase())) return null;
  if (segundo.toLowerCase() === 'sets') {
    return terceiro ? { tipo: 'set', usuario, slug: terceiro } : null;
  }
  if (SEGUNDO_SEGMENTO_RESERVADO.has(segundo.toLowerCase())) return null;
  // Faixa privada compartilhada: /usuario/faixa/s-token
  const segredo =
    terceiro && /^s-[\w-]+$/.test(terceiro) && !quarto ? terceiro : undefined;
  if (segmentos.length > 2 && !segredo) return null;
  return { tipo: 'faixa', usuario, slug: segundo, segredo };
}

// ---------------------------------------------------------------------------
// Hidratação
// ---------------------------------------------------------------------------

export interface Transcoding {
  url: string;
  preset: string;
  protocolo: string;
  mime: string;
  /** true = só prévia cortada (ex.: 30 s), não é a faixa inteira. */
  cortado: boolean;
  duracaoSegundos: number;
  qualidade: string;
}

export interface SoundCloudFaixa {
  id: string;
  titulo: string;
  autor: string;
  duracaoSegundos: number;
  capa: string;
  reproducoes?: number;
  descricao?: string;
  genero?: string;
  permalink: string;
  clientId: string;
  trackAuthorization?: string;
  transcodings: Transcoding[];
}


/**
 * Extrai o array de `window.__sc_hydration` varrendo colchetes com
 * consciência de string/escape (regex até `];` quebra se um título
 * contiver esse trecho).
 */
export function extrairHidratacao(html: string): unknown[] | null {
  const marca = html.indexOf('__sc_hydration');
  if (marca < 0) return null;
  const inicio = html.indexOf('[', marca);
  if (inicio < 0) return null;
  let profundidade = 0;
  let emString = false;
  let escapado = false;
  for (let i = inicio; i < html.length; i++) {
    const c = html[i];
    if (emString) {
      if (escapado) escapado = false;
      else if (c === '\\') escapado = true;
      else if (c === '"') emString = false;
      continue;
    }
    if (c === '"') emString = true;
    else if (c === '[' || c === '{') profundidade++;
    else if (c === ']' || c === '}') {
      profundidade--;
      if (profundidade === 0) {
        try {
          const parsed = JSON.parse(html.slice(inicio, i + 1));
          return Array.isArray(parsed) ? parsed : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim() : '';
}

/**
 * Capa em alta: artwork_url vem `-large.jpg` (100×100). O mesmo arquivo
 * existe em `-t500x500.jpg` (500×500, o og:image da página) e às vezes
 * `-original.jpg` (medido 600×600 numa faixa; nem toda capa tem original
 * maior, então t500x500 é o upgrade seguro).
 */
export function capaAlta(artworkUrl: string): string {
  const valida = urlMidiaPlataforma(artworkUrl, ['sndcdn.com']);
  if (!valida) return '';
  return valida.replace(/-(large|t\d+x\d+|crop|badge|tiny|small|mini|original)(\.\w+)(\?.*)?$/, '-t500x500$2');
}

export function parseSoundCloudHtml(html: string): SoundCloudFaixa | null {
  try {
    const hidratacao = extrairHidratacao(html);
    if (!hidratacao) return null;
    let clientId = '';
    let som: Record<string, unknown> | null = null;
    for (const item of hidratacao) {
      if (!item || typeof item !== 'object') continue;
      const { hydratable, data } = item as { hydratable?: unknown; data?: unknown };
      if (hydratable === 'apiClient' && data && typeof data === 'object') {
        clientId = texto((data as Record<string, unknown>).id);
      }
      if (hydratable === 'sound' && data && typeof data === 'object') {
        som = data as Record<string, unknown>;
      }
    }
    if (!som) return null;

    const usuario = (som.user ?? {}) as Record<string, unknown>;
    const media = (som.media ?? {}) as Record<string, unknown>;
    const brutos = Array.isArray(media.transcodings) ? media.transcodings : [];
    const transcodings: Transcoding[] = [];
    for (const bruto of brutos) {
      if (!bruto || typeof bruto !== 'object') continue;
      const t = bruto as Record<string, unknown>;
      const formato = (t.format ?? {}) as Record<string, unknown>;
      const url = urlMidiaPlataforma(t.url, ['soundcloud.com']);
      if (!url) continue;
      transcodings.push({
        url,
        preset: texto(t.preset),
        protocolo: texto(formato.protocol).toLowerCase(),
        mime: texto(formato.mime_type),
        cortado: t.snipped === true,
        duracaoSegundos: Number(t.duration || 0) / 1000,
        qualidade: texto(t.quality)
      });
    }

    return {
      id: String(som.id ?? ''),
      titulo: texto(som.title) || 'Faixa do SoundCloud',
      autor: texto(usuario.username) || 'SoundCloud',
      duracaoSegundos: Number(som.duration || 0) / 1000,
      capa: capaAlta(texto(som.artwork_url) || texto(usuario.avatar_url)),
      reproducoes: Number(som.playback_count || 0) || undefined,
      descricao: texto(som.description) || undefined,
      genero: texto(som.genre) || undefined,
      permalink: urlMidiaPlataforma(som.permalink_url, ['soundcloud.com']),
      clientId,
      trackAuthorization: texto(som.track_authorization) || undefined,
      transcodings
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Classificação dos transcodings
// ---------------------------------------------------------------------------

/** Bitrate nominal conhecido por preset; 0 = desconhecido (não inventar). */
export function bitratePresetKbps(preset: string): number {
  const m = preset.match(/_(\d+)k$/);
  if (m) return Number(m[1]);
  if (preset === 'mp3_1_0') return 128; // progressivo legado
  return 0;
}

export function ehDrm(t: Transcoding): boolean {
  return t.protocolo.includes('encrypted');
}

export function ehAberto(t: Transcoding): boolean {
  return !ehDrm(t) && (t.protocolo === 'hls' || t.protocolo === 'progressive');
}

function formatoPreset(t: Transcoding): string {
  if (t.mime.includes('audio/mpeg') && !t.mime.includes('mpegurl')) return 'MP3';
  if (t.mime.includes('opus') || t.mime.includes('ogg')) return 'OPUS';
  return 'M4A';
}

/**
 * Candidatos baixáveis, melhor primeiro: faixa inteira antes de prévia
 * cortada, maior bitrate nominal antes, progressivo (arquivo único)
 * desempatando contra HLS (precisa montar segmentos).
 */
export function candidatosAbertos(faixa: SoundCloudFaixa): Transcoding[] {
  return faixa.transcodings
    // abr_* (audio/mpegurl) respondeu 404 na troca ao vivo: nem tentar.
    .filter((t) => ehAberto(t) && !t.preset.startsWith('abr_'))
    .sort(
      (a, b) =>
        Number(a.cortado) - Number(b.cortado) ||
        bitratePresetKbps(b.preset) - bitratePresetKbps(a.preset) ||
        Number(b.protocolo === 'progressive') - Number(a.protocolo === 'progressive')
    );
}

// ---------------------------------------------------------------------------
// Resolve (rede injetável pra teste)
// ---------------------------------------------------------------------------

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

async function baixarTexto(
  fetchFn: FetchFn,
  url: string,
  limiteBytes: number,
  seguirRedirect = true
): Promise<{ texto: string; urlFinal: string } | null> {
  try {
    const resposta = await fetchFn(url, {
      headers: { 'User-Agent': UA_NAVEGADOR, Accept: 'text/html,application/json,*/*' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // Página segue redirect (link curto); troca de transcoding e
      // playlist não: salto pra fora da lista de hosts não é aceito.
      redirect: seguirRedirect ? 'follow' : 'error'
    });
    if (!resposta.ok) return null;
    const buf = await resposta.arrayBuffer();
    if (buf.byteLength > limiteBytes) return null;
    return { texto: new TextDecoder().decode(buf), urlFinal: resposta.url || url };
  } catch {
    return null;
  }
}

/**
 * Troca a URL do transcoding (api-v2) pela URL assinada do arquivo/playlist.
 * Hosts aceitos: *.soundcloud.com, *.sndcdn.com e o CDN de streaming
 * *.soundcloud.cloud (medido: playback.media-streaming.soundcloud.cloud).
 */
export async function resolverTranscoding(
  faixa: SoundCloudFaixa,
  transcoding: Transcoding,
  fetchFn: FetchFn = fetch
): Promise<string> {
  if (!faixa.clientId) return '';
  const u = new URL(transcoding.url);
  u.searchParams.set('client_id', faixa.clientId);
  if (faixa.trackAuthorization) {
    u.searchParams.set('track_authorization', faixa.trackAuthorization);
  }
  const resposta = await baixarTexto(fetchFn, u.toString(), 100_000, false);
  if (!resposta) return '';
  try {
    const dados = JSON.parse(resposta.texto) as { url?: unknown };
    return urlMidiaPlataforma(dados.url, ['soundcloud.com', 'sndcdn.com', 'soundcloud.cloud']);
  } catch {
    return '';
  }
}

function baseMedia(faixa: SoundCloudFaixa, sourceUrl: string): ExtractedMedia {
  return {
    id: faixa.id || sourceUrl,
    title: faixa.titulo.slice(0, 300),
    author: faixa.autor,
    duration: Math.round(faixa.duracaoSegundos),
    thumbnail: faixa.capa,
    platform: 'soundcloud',
    platformLabel: 'SoundCloud',
    directVideoUrl: '',
    mediaType: 'audio',
    imageUrl: faixa.capa || undefined,
    images: faixa.capa ? [faixa.capa] : undefined,
    qualities: [],
    views: faixa.reproducoes
      ? `${faixa.reproducoes.toLocaleString('pt-BR')} reproduções`
      : undefined,
    description: faixa.descricao,
    sourceUrl,
    format: 'M4A',
    acodec: 'aac',
    hasAudio: true
  };
}

/**
 * Resolve uma faixa pública. Nunca lança e nunca sai de mãos vazias
 * quando a página expõe capa: DRM/prévia/sem transcoding aberto viram
 * resultado só-capa com aviso; link morto sem capa nenhuma vira null
 * (aí quem decide é a rede genérica og do chamador).
 *
 * O audioUrl entregue é /api/stream?fonte=soundcloud (a troca pelo
 * transcoding é feita aqui só como prova de que o arquivo existe; a
 * URL assinada é descartada e o stream relê tudo na hora do download).
 * Playlist crua nunca sai daqui: ela não é arquivo baixável.
 */
export async function trySoundCloud(
  rawUrl: string,
  fetchFn: FetchFn = fetch
): Promise<ExtractedMedia | null> {
  try {
    const info = parseSoundCloudUrl(rawUrl);
    if (!info) return null;
    const pagina = await baixarTexto(fetchFn, rawUrl.trim(), LIMITE_HTML_BYTES);
    if (!pagina) return null;
    // Redirect pra fora do SoundCloud não é página do SoundCloud.
    if (!parseSoundCloudUrl(pagina.urlFinal) && info.tipo !== 'curto') return null;
    if (info.tipo === 'curto' && !parseSoundCloudUrl(pagina.urlFinal)) return null;

    const faixa = parseSoundCloudHtml(pagina.texto);
    if (!faixa) {
      // Sem hidratação da faixa (set, página genérica, faixa removida):
      // sobra a capa do og:image, se existir.
      const capa = capaAlta(metaConteudo(pagina.texto, 'og:image'));
      if (!capa) return null;
      return {
        id: rawUrl.trim(),
        title: metaConteudo(pagina.texto, 'og:title').replace(/\s*\|\s*SoundCloud\s*$/i, '') || 'SoundCloud',
        author: 'SoundCloud',
        duration: 0,
        thumbnail: capa,
        platform: 'soundcloud',
        platformLabel: 'SoundCloud',
        directVideoUrl: '',
        mediaType: 'image',
        imageUrl: capa,
        images: [capa],
        qualities: [],
        sourceUrl: rawUrl.trim(),
        format: 'JPG',
        note:
          info.tipo === 'set'
            ? 'Playlist do SoundCloud reconhecida, mas baixar o set inteiro ainda não é suportado. A capa continua baixável — cole o link de uma faixa.'
            : 'Link do SoundCloud reconhecido, mas a faixa não veio na página pública. A capa continua baixável.'
      };
    }

    const base = baseMedia(faixa, rawUrl.trim());
    const candidatos = candidatosAbertos(faixa).filter((t) => !t.cortado);
    if (!candidatos.length) {
      if (!faixa.capa) return null;
      const soDrm = faixa.transcodings.length > 0 && faixa.transcodings.every(ehDrm);
      const soPrevia = faixa.transcodings.some((t) => ehAberto(t) && t.cortado);
      return {
        ...base,
        mediaType: 'image',
        format: 'JPG',
        // DRM/prévia: nenhum fallback entrega o arquivo — capa já.
        somenteCapaDefinitiva: soDrm || soPrevia,
        note: soDrm
          ? 'Esta faixa é de gravadora e o SoundCloud só a entrega com DRM — não há arquivo aberto pra baixar. A capa em alta continua baixável.'
          : soPrevia
            ? 'O SoundCloud só libera uma prévia cortada desta faixa sem login. A capa em alta continua baixável.'
            : 'O SoundCloud não entregou arquivo aberto desta faixa sem login. A capa em alta continua baixável.'
      };
    }

    const qualities: MediaQuality[] = [];
    let audioUrl = '';
    let melhorKbps = 0;
    for (const candidato of candidatos) {
      // Prova de que a troca funciona agora; a URL assinada em si é
      // descartada — o download relê a página e monta na hora.
      const assinada = await resolverTranscoding(faixa, candidato, fetchFn);
      if (!assinada) continue;
      const kbps = bitratePresetKbps(candidato.preset);
      const formato = formatoPreset(candidato);
      const url =
        `/api/stream?fonte=soundcloud&preset=${encodeURIComponent(candidato.preset)}` +
        `&url=${encodeURIComponent(rawUrl.trim())}`;
      qualities.push({
        quality: candidato.preset,
        label: `${formato}${kbps ? ` · ${kbps} kbps` : ''}`,
        url,
        format: formato,
        audioBitrateKbps: kbps || undefined
      });
      if (!audioUrl) {
        audioUrl = url;
        melhorKbps = kbps;
      }
    }
    if (!audioUrl) {
      // Transcoding aberto existia mas a troca pela URL assinada falhou:
      // capa garantida em vez de erro seco.
      if (!faixa.capa) return null;
      return {
        ...base,
        mediaType: 'image',
        format: 'JPG',
        note: 'A faixa foi reconhecida, mas o SoundCloud não liberou o arquivo agora. A capa em alta continua baixável.'
      };
    }
    return {
      ...base,
      audioUrl,
      qualities,
      format: qualities[0].format,
      audioBitrateKbps: melhorKbps || undefined,
      audioMelhorBitrateKbps: melhorKbps || undefined,
      availableResolutions: qualities.map((q) => q.quality)
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Montagem do HLS fMP4 (init + segmentos = .m4a tocável)
// ---------------------------------------------------------------------------

export interface PlaylistHls {
  initUrl: string;
  segmentos: string[];
  duracaoSegundos: number;
  cifrada: boolean;
}

export function parsePlaylistHls(textoPlaylist: string, urlPlaylist: string): PlaylistHls {
  const resolver = (valor: string): string => {
    try {
      return new URL(valor, urlPlaylist).toString();
    } catch {
      return '';
    }
  };
  let initUrl = '';
  let duracao = 0;
  let cifrada = false;
  const segmentos: string[] = [];
  for (const linhaBruta of textoPlaylist.split(/\r?\n/)) {
    const linha = linhaBruta.trim();
    if (!linha) continue;
    if (linha.startsWith('#EXT-X-KEY')) cifrada = true;
    else if (linha.startsWith('#EXT-X-MAP:')) {
      const m = linha.match(/URI="([^"]+)"/);
      if (m) initUrl = resolver(m[1]);
    } else if (linha.startsWith('#EXTINF:')) {
      duracao += Number(linha.slice('#EXTINF:'.length).split(',')[0]) || 0;
    } else if (!linha.startsWith('#')) {
      const url = resolver(linha);
      if (url) segmentos.push(url);
    }
  }
  return { initUrl, segmentos, duracaoSegundos: duracao, cifrada };
}

/**
 * Baixa init + segmentos na ordem e concatena. Só pra playlist aberta
 * (sem EXT-X-KEY) com hosts do SoundCloud; qualquer segmento falhando
 * aborta com null — arquivo pela metade nunca sai daqui.
 * O download de verdade usa handlerStreamSoundCloud (streaming, sem
 * bufferizar); esta versão montada serve de prova e de teste.
 */
export async function montarArquivoHlsFmp4(
  urlPlaylist: string,
  fetchFn: FetchFn = fetch
): Promise<{ bytes: Uint8Array; duracaoSegundos: number; bitrateKbpsReal: number } | null> {
  try {
    const playlist = await baixarTexto(fetchFn, urlPlaylist, 1_000_000, false);
    if (!playlist) return null;
    const { initUrl, segmentos, duracaoSegundos, cifrada } = parsePlaylistHls(
      playlist.texto,
      urlPlaylist
    );
    if (cifrada || !segmentos.length) return null;
    const urls = [...(initUrl ? [initUrl] : []), ...segmentos];
    for (const url of urls) {
      if (!urlMidiaPlataforma(url, ['soundcloud.com', 'sndcdn.com', 'soundcloud.cloud'])) return null;
    }
    const partes: Uint8Array[] = [];
    let total = 0;
    for (const url of urls) {
      const resposta = await fetchFn(url, {
        headers: { 'User-Agent': UA_NAVEGADOR },
        signal: AbortSignal.timeout(30000),
        redirect: 'error'
      });
      if (!resposta.ok) return null;
      const parte = new Uint8Array(await resposta.arrayBuffer());
      partes.push(parte);
      total += parte.byteLength;
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const parte of partes) {
      bytes.set(parte, offset);
      offset += parte.byteLength;
    }
    return {
      bytes,
      duracaoSegundos,
      bitrateKbpsReal:
        duracaoSegundos > 0 ? Math.round((total * 8) / duracaoSegundos / 100) / 10 : 0
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Download em streaming: /api/stream?fonte=soundcloud&preset=&url=
// ---------------------------------------------------------------------------

const HOSTS_STREAM = ['soundcloud.com', 'sndcdn.com', 'soundcloud.cloud'];
const MAX_SEGMENTOS = 5000;

function nomeArquivoSeguro(bruto: string, titulo: string, extensao: string): string {
  const base = (bruto || titulo || 'soundcloud')
    .replace(/\.(m4a|mp3|opus|ogg|mp4)$/i, '')
    .replace(/[/\\?%*:|"<>]/g, '_')
    .trim()
    .slice(0, 120);
  return `${base || 'soundcloud'}.${extensao}`;
}

/** Transmite o corpo da resposta pedaço a pedaço, respeitando backpressure. */
async function transmitirCorpo(res: any, corpo: ReadableStream<Uint8Array>): Promise<void> {
  const reader = corpo.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && res.write(Buffer.from(value)) === false && typeof res.once === 'function') {
      await new Promise((resolve) => res.once('drain', resolve));
    }
  }
}

/**
 * Handler de /api/stream?fonte=soundcloud&url=<faixa>&preset=<preset>.
 * Relê a página pública na hora (client_id rotativo e assinaturas
 * frescas), troca o transcoding pedido e transmite:
 * - HLS fMP4 aberto: init + segmentos em sequência = .m4a tocável,
 *   sem bufferizar a faixa inteira e sem reencode;
 * - progressivo legado: o arquivo único, com Range repassado.
 * Trava anti-SSRF no espírito do proxy fechado: a URL de entrada tem
 * que ser do SoundCloud e cada salto (troca, playlist, segmento) só
 * aceita https sem credencial em host da plataforma, sem redirect.
 * Range no HLS montado não é atendido (streaming sequencial sem
 * Content-Length): responde 200 com o arquivo inteiro, que é o caso
 * do download. Nunca entrega playlist cifrada (DRM).
 */
export async function handlerStreamSoundCloud(
  req: any,
  res: any,
  fetchFn: FetchFn = fetch
) {
  try {
    const rawUrl = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url;
    const preset = String(
      Array.isArray(req.query.preset) ? req.query.preset[0] : req.query.preset || ''
    );
    const filename = String(
      Array.isArray(req.query.filename) ? req.query.filename[0] : req.query.filename || ''
    );
    if (!rawUrl || typeof rawUrl !== 'string' || !parseSoundCloudUrl(rawUrl)) {
      return res.status(400).send('Link do SoundCloud necessário.');
    }
    if (preset && !/^[\w-]{1,40}$/.test(preset)) {
      return res.status(400).send('Preset inválido.');
    }

    const pagina = await baixarTexto(fetchFn, rawUrl.trim(), LIMITE_HTML_BYTES);
    if (!pagina || !parseSoundCloudUrl(pagina.urlFinal)) {
      return res.status(502).send('Não consegui reler a página do SoundCloud.');
    }
    const faixa = parseSoundCloudHtml(pagina.texto);
    if (!faixa) return res.status(404).send('Faixa não encontrada nesta página.');
    const candidatos = candidatosAbertos(faixa).filter((t) => !t.cortado);
    const escolhido = candidatos.find((t) => t.preset === preset) || candidatos[0];
    if (!escolhido) {
      return res
        .status(404)
        .send('Esta faixa não tem arquivo aberto pra baixar (gravadora/DRM ou prévia).');
    }
    const assinada = await resolverTranscoding(faixa, escolhido, fetchFn);
    if (!assinada) {
      return res.status(502).send('O SoundCloud não liberou o arquivo agora.');
    }
    const formato = formatoPreset(escolhido);
    const extensao = formato.toLowerCase();
    const nome = nomeArquivoSeguro(filename, faixa.titulo, extensao);

    if (escolhido.protocolo === 'progressive') {
      const headers: Record<string, string> = { 'User-Agent': UA_NAVEGADOR };
      if (req.headers?.range) headers.Range = String(req.headers.range);
      const upstream = await fetchFn(assinada, {
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(30000)
      });
      if (!upstream.ok && upstream.status !== 206) {
        return res.status(502).send('O CDN do SoundCloud recusou a entrega agora.');
      }
      res.status(upstream.status === 206 ? 206 : 200);
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        const v = upstream.headers.get(h);
        if (v) res.setHeader(h, v);
      }
      if (!upstream.headers.get('content-type')) {
        res.setHeader('Content-Type', formato === 'MP3' ? 'audio/mpeg' : 'audio/mp4');
      }
      res.setHeader('Content-Disposition', `attachment; filename="${nome}"`);
      if (req.method === 'HEAD' || !upstream.body) return res.end();
      await transmitirCorpo(res, upstream.body as ReadableStream<Uint8Array>);
      return res.end();
    }

    // HLS fMP4 aberto: playlist -> init + segmentos, em sequência.
    const playlist = await baixarTexto(fetchFn, assinada, 1_000_000, false);
    if (!playlist) return res.status(502).send('Não consegui ler a playlist da faixa.');
    const { initUrl, segmentos, cifrada } = parsePlaylistHls(playlist.texto, assinada);
    if (cifrada) {
      return res.status(404).send('Esta faixa só vem com DRM; não há arquivo aberto.');
    }
    if (!segmentos.length || segmentos.length > MAX_SEGMENTOS) {
      return res.status(502).send('Playlist da faixa veio vazia ou grande demais.');
    }
    const urls = [...(initUrl ? [initUrl] : []), ...segmentos];
    for (const url of urls) {
      if (!urlMidiaPlataforma(url, HOSTS_STREAM)) {
        return res.status(502).send('Playlist apontou pra fora do SoundCloud.');
      }
    }
    res.status(200);
    res.setHeader('Content-Type', 'audio/mp4');
    res.setHeader('Content-Disposition', `attachment; filename="${nome}"`);
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'HEAD') return res.end();
    for (const url of urls) {
      const parte = await fetchFn(url, {
        headers: { 'User-Agent': UA_NAVEGADOR },
        redirect: 'error',
        signal: AbortSignal.timeout(30000)
      });
      if (!parte.ok || !parte.body) {
        // Cabeçalho já saiu: encerra em vez de fingir arquivo inteiro.
        return res.end();
      }
      await transmitirCorpo(res, parte.body as ReadableStream<Uint8Array>);
    }
    return res.end();
  } catch {
    if (!res.headersSent) return res.status(502).send('Falha ao transmitir a faixa.');
    return res.end();
  }
}
