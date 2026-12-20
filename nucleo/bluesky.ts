// Bluesky público — extrator próprio, puro e testável (20/12/2026).
//
// API pública oficial, sem auth (medido ao vivo em 20/12/2026):
// - public.api.bsky.app: com.atproto.identity.resolveHandle e
//   app.bsky.feed.getPostThread (depth=0) respondem 200 sem token.
//   Post inexistente: 400 NotFound. Não é scraping: é a API que o
//   próprio cliente web usa.
// - Vídeo: o record traz o blob original (mimeType, size, cid) e o
//   arquivo sai por com.atproto.sync.getBlob no PDS do autor — MP4
//   direto, com Range. Medido: original 1080x1620, AAC 83 kbps.
// - Foto: o blob original via getBlob é maior e sem a recompressão do
//   CDN (medido: 1.216.309 B original vs 337.543 B fullsize jpeg).
// - getBlob TEM que ir pro PDS do autor (documento DID): bsky.social
//   responde 400 pra conta hospedada fora (ex.: brid.gy). Resolver o
//   PDS via plc.directory (did:plc) ou /.well-known/did.json (did:web).
//   public.api.bsky.app NÃO serve getBlob (501): é só leitura.
// - HLS (video.bsky.app) tem variante com áudio melhor (120 vs 83 kbps
//   medidos), mas playlist não é download: sem uma rota que monte os
//   segmentos, ela NÃO é exposta como qualidade — entregar .m3u8 como
//   se fosse arquivo quebraria o download. O original é o principal;
//   sem original, vai a capa de reserva com aviso honesto e o fallback
//   ainda tenta atrás.
// - Tipos de embed: video, images, gallery (5–10 fotos),
//   recordWithMedia (mídia + citação), external (card com thumb),
//   record (só citação, sem mídia própria).
//
// Regras: só conteúdo público, sem login, sem cookie, sem terceiro
// (API oficial da própria plataforma). Fetcher nunca lança; sem vídeo
// mas com capa/thumb, entrega a capa. A sonda MP4 do núcleo mede o
// bitrate real do original depois (ver wiring em extractors.ts).
import type { ExtractedMedia, MediaQuality } from './extractors.ts';
import { limparTexto, urlMidiaPlataforma } from './plataformas-novas.ts';

export type FetchFn = (
  url: string,
  init?: { headers?: Record<string, string>; redirect?: string; signal?: AbortSignal }
) => Promise<{
  status: number;
  text(): Promise<string>;
  json(): Promise<unknown>;
}>;

const API_PUBLICA = 'https://public.api.bsky.app/xrpc';
const SUFIXOS_MIDIA = ['bsky.app', 'bsky.social', 'bsky.network'];

export interface BlueskyUrlInfo {
  ator: string; // handle ou DID
  rkey: string;
}

export function parseBlueskyUrl(rawUrl: string): BlueskyUrlInfo | null {
  const texto = rawUrl.trim();
  // at://did:plc:.../app.bsky.feed.post/<rkey>
  const at = texto.match(/^at:\/\/(did:[a-z]+:[^/]+)\/app\.bsky\.feed\.post\/([A-Za-z0-9]+)$/);
  if (at) return { ator: at[1], rkey: at[2] };
  let u: URL;
  try {
    u = new URL(texto);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== '80' && u.port !== '443') return null;
  const host = u.hostname.toLowerCase();
  if (host !== 'bsky.app' && host !== 'www.bsky.app') return null;
  let partes: string[];
  try {
    partes = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  if (partes.length >= 4 && partes[0] === 'profile' && partes[2] === 'post') {
    const ator = partes[1];
    const rkey = partes[3];
    if (/^[A-Za-z0-9]+$/.test(rkey) && ator.length > 0) return { ator, rkey };
  }
  return null;
}

type Obj = Record<string, unknown>;

function ehObj(v: unknown): v is Obj {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function texto(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function truncar(textoLimpo: string, limite: number): string {
  if (textoLimpo.length <= limite) return textoLimpo;
  return `${textoLimpo.slice(0, limite - 1).trimEnd()}…`;
}

/**
 * Endpoint do PDS a partir do documento DID (puro). Só HTTPS público:
 * sem credencial, sem porta estranha, sem host privado/loopback — o
 * documento vem da rede e a URL montada aqui vira download no proxy.
 */
export function pdsDoDocumentoDid(doc: unknown): string {
  if (!ehObj(doc) || !Array.isArray(doc.service)) return '';
  for (const s of doc.service) {
    if (ehObj(s) && s.type === 'AtprotoPersonalDataServer' &&
        typeof s.serviceEndpoint === 'string') {
      try {
        const u = new URL(s.serviceEndpoint);
        const host = u.hostname.toLowerCase();
        if (u.protocol !== 'https:' || u.username || u.password) continue;
        if (u.port && u.port !== '443') continue;
        if (!host.includes('.') || host === 'localhost' ||
            host.endsWith('.local') || host.endsWith('.internal')) continue;
        if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) continue;
        return u.origin;
      } catch {
        // ignora endpoint inválido
      }
    }
  }
  return '';
}

export function urlGetBlob(pds: string, did: string, cid: string): string {
  return `${pds}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`;
}

interface BlobInfo {
  cid: string;
  mimeType: string;
  size: number;
}

function blobDe(v: unknown): BlobInfo | null {
  if (!ehObj(v)) return null;
  const ref = ehObj(v.ref) ? v.ref : null;
  const cid = ref ? texto(ref.$link) : '';
  // CID é base32-ish; qualquer outra coisa não entra na URL do getBlob.
  if (!/^[A-Za-z0-9]{16,}$/.test(cid)) return null;
  return {
    cid,
    mimeType: texto(v.mimeType),
    size: typeof v.size === 'number' ? v.size : 0
  };
}

function tamanhoLegivel(bytes: number): string {
  if (!bytes) return '';
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1).replace('.', ',')} MB`;
  return `${Math.round(bytes / 1000)} KB`;
}

export interface OpcoesBluesky {
  /** Origin do PDS do autor; vazio = só CDN/capa. */
  pds?: string;
  sourceUrl: string;
}

/**
 * Parser puro: recebe o JSON de getPostThread (ou um post de getPosts)
 * e devolve ExtractedMedia. Sem PDS, foto cai pra fullsize do CDN e
 * vídeo pra capa de reserva — nunca playlist HLS como download, e
 * nunca fica sem capa se ela existe.
 */
export function parseBlueskyPost(resposta: unknown, opcoes: OpcoesBluesky): ExtractedMedia | null {
  let post: Obj | null = null;
  if (ehObj(resposta)) {
    const thread = ehObj(resposta.thread) ? resposta.thread : null;
    if (thread && ehObj(thread.post)) post = thread.post;
    else if (Array.isArray(resposta.posts) && ehObj(resposta.posts[0])) {
      post = resposta.posts[0];
    } else if (ehObj(resposta.record) || ehObj(resposta.embed)) {
      post = resposta;
    }
  }
  if (!post) return null;

  const author = ehObj(post.author) ? post.author : {};
  const handle = limparTexto(author.handle);
  const did = texto(author.did);
  const record = ehObj(post.record) ? post.record : {};
  const textoPost = limparTexto(record.text);
  const embed = ehObj(post.embed) ? post.embed : null;
  const recordEmbed = ehObj(record.embed) ? record.embed : null;
  const rkey = texto(post.uri).split('/').pop() || '';

  const base: ExtractedMedia = {
    id: rkey,
    title: truncar(textoPost.split('\n')[0] || `Post de @${handle} no Bluesky`, 120),
    author: handle ? `@${handle}` : 'Bluesky',
    duration: 0,
    thumbnail: '',
    platform: 'bluesky',
    platformLabel: 'Bluesky',
    directVideoUrl: '',
    qualities: [],
    description: textoPost || undefined,
    sourceUrl: opcoes.sourceUrl
  };

  // recordWithMedia: a mídia mora em embed.media / record.embed.media.
  const embedMidia = embed && ehObj(embed.media) ? embed.media : embed;
  const recordMidia = recordEmbed && ehObj(recordEmbed.media)
    ? recordEmbed.media
    : recordEmbed;
  const tipo = embedMidia ? texto(embedMidia.$type) : '';

  // --- Vídeo -------------------------------------------------------------
  if (tipo.includes('embed.video') && embedMidia) {
    const thumbnail = urlMidiaPlataforma(embedMidia.thumbnail, SUFIXOS_MIDIA);
    const aspect = ehObj(embedMidia.aspectRatio) ? embedMidia.aspectRatio : {};
    const width = typeof aspect.width === 'number' ? aspect.width : undefined;
    const height = typeof aspect.height === 'number' ? aspect.height : undefined;
    const blob = recordMidia ? blobDe(recordMidia.video) : null;
    const original = blob && opcoes.pds && did
      ? urlGetBlob(opcoes.pds, did, blob.cid)
      : '';

    if (original) {
      const qualities: MediaQuality[] = [{
        quality: 'original',
        label: width && height ? `MP4 original ${width}x${height}` : 'MP4 original',
        url: original,
        format: 'MP4',
        size: tamanhoLegivel(blob?.size || 0) || undefined
      }];
      return {
        ...base,
        mediaType: 'video',
        thumbnail,
        directVideoUrl: original,
        qualities,
        width,
        height,
        format: 'MP4',
        filesize: blob?.size || undefined,
        filesizeText: tamanhoLegivel(blob?.size || 0) || undefined
      };
    }
    // Sem o arquivo original (PDS não resolveu), a playlist HLS não
    // vira download: capa de reserva + aviso, fallback tenta atrás.
    if (!thumbnail) return null;
    return {
      ...base,
      mediaType: 'image',
      thumbnail,
      imageUrl: thumbnail,
      images: [thumbnail],
      width,
      height,
      note: 'O Bluesky não entregou o arquivo original deste vídeo agora. A capa continua baixável; tenta de novo em instantes pro vídeo.'
    };
  }

  // --- Fotos (images / gallery) -------------------------------------------
  const itensView: Obj[] = [];
  if (embedMidia && Array.isArray(embedMidia.images)) {
    for (const i of embedMidia.images) if (ehObj(i)) itensView.push(i);
  }
  if (embedMidia && Array.isArray(embedMidia.items)) {
    for (const i of embedMidia.items) if (ehObj(i)) itensView.push(i);
  }
  if (itensView.length > 0) {
    const blobsRecord: (BlobInfo | null)[] = [];
    const listaRecord = recordMidia && Array.isArray(recordMidia.images)
      ? recordMidia.images
      : recordMidia && Array.isArray(recordMidia.items)
        ? recordMidia.items
        : [];
    for (const i of listaRecord) {
      blobsRecord.push(ehObj(i) ? blobDe(i.image) : null);
    }
    const fotos: string[] = [];
    itensView.forEach((item, idx) => {
      const blob = blobsRecord[idx];
      const original = blob && opcoes.pds && did
        ? urlGetBlob(opcoes.pds, did, blob.cid)
        : '';
      const fullsize = urlMidiaPlataforma(item.fullsize, SUFIXOS_MIDIA);
      const escolhida = original || fullsize;
      if (escolhida) fotos.push(escolhida);
    });
    if (fotos.length > 0) {
      const thumb = urlMidiaPlataforma(itensView[0].thumb, SUFIXOS_MIDIA)
        || urlMidiaPlataforma(itensView[0].thumbnail, SUFIXOS_MIDIA);
      const aspect = ehObj(itensView[0].aspectRatio) ? itensView[0].aspectRatio : {};
      return {
        ...base,
        mediaType: 'image',
        thumbnail: thumb || fotos[0],
        imageUrl: fotos[0],
        images: fotos,
        isPhotoMode: fotos.length > 1,
        photoCount: fotos.length,
        width: typeof aspect.width === 'number' ? aspect.width : undefined,
        height: typeof aspect.height === 'number' ? aspect.height : undefined,
        // Fotos reais do post (original ou fullsize): resultado final.
        somenteCapaDefinitiva: true
      };
    }
  }

  // --- Card externo: capa do link -----------------------------------------
  const external = embedMidia && ehObj(embedMidia.external)
    ? embedMidia.external
    : null;
  if (external) {
    const thumb = urlMidiaPlataforma(external.thumb, SUFIXOS_MIDIA);
    if (thumb) {
      return {
        ...base,
        title: truncar(limparTexto(external.title) || base.title, 120),
        mediaType: 'image',
        thumbnail: thumb,
        imageUrl: thumb,
        images: [thumb],
        somenteCapaDefinitiva: true,
        note: 'Post com link externo: vai a capa do card.'
      };
    }
  }

  // Só texto/citação: sem mídia própria, nada a entregar aqui.
  return null;
}

async function buscarJson(fetchFn: FetchFn, url: string): Promise<unknown | null> {
  try {
    const r = await fetchFn(url, {
      headers: { Accept: 'application/json' },
      redirect: 'follow',
      signal: AbortSignal.timeout(10000)
    });
    if (r.status !== 200) return null;
    return await r.json();
  } catch {
    return null;
  }
}

async function resolverDid(ator: string, fetchFn: FetchFn): Promise<string> {
  if (ator.startsWith('did:')) return ator;
  const j = await buscarJson(
    fetchFn,
    `${API_PUBLICA}/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(ator)}`
  );
  return ehObj(j) ? texto(j.did) : '';
}

async function resolverPds(did: string, fetchFn: FetchFn): Promise<string> {
  let docUrl = '';
  if (did.startsWith('did:plc:')) {
    docUrl = `https://plc.directory/${encodeURIComponent(did)}`;
  } else if (did.startsWith('did:web:')) {
    const dominio = decodeURIComponent(did.slice('did:web:'.length)).replace(/:/g, '/');
    // Domínio do DID entra na URL: só nome de host público simples.
    if (!/^[a-z0-9.-]+(\/[a-z0-9._~-]+)*$/i.test(dominio)) return '';
    docUrl = `https://${dominio}/.well-known/did.json`;
  }
  if (!docUrl) return '';
  const doc = await buscarJson(fetchFn, docUrl);
  return doc ? pdsDoDocumentoDid(doc) : '';
}

export async function tryBluesky(
  rawUrl: string,
  fetchFn: FetchFn = fetch as unknown as FetchFn
): Promise<ExtractedMedia | null> {
  try {
    const info = parseBlueskyUrl(rawUrl);
    if (!info) return null;
    const did = await resolverDid(info.ator, fetchFn);
    if (!did) return null;
    const uri = `at://${did}/app.bsky.feed.post/${info.rkey}`;
    const resposta = await buscarJson(
      fetchFn,
      `${API_PUBLICA}/app.bsky.feed.getPostThread?uri=${encodeURIComponent(uri)}&depth=0&parentHeight=0`
    );
    if (!resposta) return null;
    // PDS só é necessário pro arquivo original; se falhar, CDN/capa segura.
    const pds = await resolverPds(did, fetchFn).catch(() => '');
    return parseBlueskyPost(resposta, { pds, sourceUrl: rawUrl });
  } catch {
    return null;
  }
}
