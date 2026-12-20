// Streamable sem login — extrator próprio, puro e testável.
//
// Método medido ao vivo em 20/12/2026: GET
// https://api.streamable.com/videos/<id> sem auth devolve JSON com
// files.mp4 (maior) e files.mp4-mobile (360p quando existe), URLs
// assinadas do CDN próprio (cdn-cf-east/west.streamable.com),
// thumbnail_url (capa), title e audio_channels. Áudio já vem muxado
// no MP4 (AAC 128–253 kbps medidos) — a sonda do núcleo mede o
// bitrate real depois (ver wiring em extractors.ts). Id inexistente:
// 404 "Video does not exist". Plano B: a página streamable.com/<id>
// traz og:video + og:image. files.original vem sem url (só metadado)
// — nunca oferecer. URL assinada expira: o cache curto do resolve
// (3 min) fica bem abaixo da validade.
//
// Regras: só vídeo público, sem login, sem cookie, sem terceiro.
// Fetcher nunca lança; sem MP4 pronto mas com capa, entrega a capa.

import type { ExtractedMedia, MediaQuality } from './extractors.ts';
import { limparTexto, metaConteudo } from './plataformas-novas.ts';
import { hostPermitido, tamanhoLegivel, truncar, type FetchFn } from './abertas-comum.ts';

export type { FetchFn };

const RESERVADOS = new Set([
  'login', 'signup', 'sign-up', 'pricing', 'about', 'features',
  'upload', 'dashboard', 'settings', 'embed-video', 'video-editor',
  'clip', 'clips', 'blog', 'help', 'terms', 'privacy',
]);

/** Aceita /<id>, /e/<id>, /o/<id>, /t/<id> e /s/<id>/<slug>. */
export function extrairIdStreamable(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  if (u.hostname !== 'streamable.com' && u.hostname !== 'www.streamable.com') return null;
  const partes = u.pathname.split('/').filter(Boolean);
  let id = '';
  if (partes.length === 1) id = partes[0];
  else if (partes.length >= 2 && ['e', 'o', 't', 's'].includes(partes[0])) id = partes[1];
  else return null;
  id = id.toLowerCase();
  if (!/^[a-z0-9]{3,12}$/.test(id) || RESERVADOS.has(id)) return null;
  return id;
}

/** A API já devolveu "https:https://cdn-…" em vídeo antigo (moo). */
export function normalizarUrlCdn(url: string): string {
  let limpa = url.trim().replace(/&amp;/g, '&');
  limpa = limpa.replace(/^(https?:)\1\/\//, '$1//');
  if (limpa.startsWith('//')) limpa = `https:${limpa}`;
  if (limpa.startsWith('http://')) limpa = `https://${limpa.slice(7)}`;
  return limpa;
}

interface ArquivoStreamable {
  url?: string;
  width?: number;
  height?: number;
  size?: number;
  duration?: number;
  status?: number;
}

export function parseStreamableApi(
  dados: unknown,
  id: string,
  sourceUrl: string
): ExtractedMedia | null {
  if (!dados || typeof dados !== 'object') return null;
  const j = dados as Record<string, unknown>;
  const capaBruta = typeof j.thumbnail_url === 'string' ? normalizarUrlCdn(j.thumbnail_url) : '';
  const capa = capaBruta && hostPermitido(capaBruta, ['streamable.com']) ? capaBruta : '';
  const titulo = limparTexto(j.title) || id;
  const files = (j.files && typeof j.files === 'object' ? j.files : {}) as Record<
    string,
    ArquivoStreamable
  >;

  const candidatos: { chave: string; arq: ArquivoStreamable; url: string }[] = [];
  for (const chave of ['mp4', 'mp4-mobile']) {
    const arq = files[chave];
    if (!arq || typeof arq.url !== 'string' || !arq.url) continue;
    const url = normalizarUrlCdn(arq.url);
    if (!hostPermitido(url, ['streamable.com'])) continue;
    candidatos.push({ chave, arq, url });
  }
  candidatos.sort((a, b) => (b.arq.height || 0) - (a.arq.height || 0));

  // Sem MP4 pronto (processando/removido): capa sempre, nunca travar.
  // Não é definitiva: o fallback ainda tenta atrás, a capa é a reserva.
  if (candidatos.length === 0) {
    if (!capa) return null;
    return {
      id,
      title: truncar(titulo, 120),
      author: '',
      duration: 0,
      thumbnail: capa,
      platform: 'streamable',
      platformLabel: 'Streamable',
      directVideoUrl: '',
      mediaType: 'image',
      imageUrl: capa,
      images: [capa],
      qualities: [],
      sourceUrl,
      format: 'JPG',
      note: 'Vídeo ainda processando ou indisponível no Streamable — capa liberada pra baixar.',
    };
  }

  const qualities: MediaQuality[] = candidatos.map(({ arq, url }) => ({
    quality: arq.height ? `${arq.height}p` : 'MP4',
    label: arq.height ? `${arq.height}p` : 'MP4',
    url,
    format: 'MP4',
    size: tamanhoLegivel(arq.size || 0) || undefined,
  }));
  const maior = candidatos[0];
  const canais = typeof j.audio_channels === 'number' ? j.audio_channels : 0;

  return {
    id,
    title: truncar(titulo, 120),
    author: '',
    duration: Math.round(maior.arq.duration || 0),
    thumbnail: capa,
    platform: 'streamable',
    platformLabel: 'Streamable',
    directVideoUrl: maior.url,
    mediaType: 'video',
    qualities,
    sourceUrl,
    width: maior.arq.width || undefined,
    height: maior.arq.height || undefined,
    filesize: maior.arq.size || undefined,
    format: 'MP4',
    hasAudio: canais > 0 ? true : undefined,
  };
}

/** Plano B: og:video/og:image da página pública. */
export function parseStreamablePagina(
  html: string,
  id: string,
  sourceUrl: string
): ExtractedMedia | null {
  const videoBruto = metaConteudo(html, 'og:video');
  const capaBruta = metaConteudo(html, 'og:image');
  const video = videoBruto ? normalizarUrlCdn(videoBruto) : '';
  const capa = capaBruta ? normalizarUrlCdn(capaBruta) : '';
  const capaOk = capa && hostPermitido(capa, ['streamable.com']) ? capa : '';
  const altura = parseInt(metaConteudo(html, 'og:video:height'), 10) || 0;
  const largura = parseInt(metaConteudo(html, 'og:video:width'), 10) || 0;
  const titulo =
    limparTexto(metaConteudo(html, 'og:title')).replace(/^Watch\s+/i, '').replace(/\s*\|\s*Streamable$/i, '') || id;

  if (!video || !hostPermitido(video, ['streamable.com'])) {
    if (!capaOk) return null;
    return {
      id, title: truncar(titulo, 120), author: '', duration: 0,
      thumbnail: capaOk, platform: 'streamable', platformLabel: 'Streamable',
      directVideoUrl: '', mediaType: 'image', imageUrl: capaOk, images: [capaOk],
      qualities: [], sourceUrl, format: 'JPG',
      note: 'Vídeo indisponível no Streamable — capa liberada pra baixar.',
    };
  }
  return {
    id, title: truncar(titulo, 120), author: '', duration: 0,
    thumbnail: capaOk, platform: 'streamable', platformLabel: 'Streamable',
    directVideoUrl: video, mediaType: 'video',
    qualities: [{
      quality: altura ? `${altura}p` : 'MP4',
      label: altura ? `${altura}p` : 'MP4',
      url: video, format: 'MP4',
    }],
    sourceUrl, width: largura || undefined, height: altura || undefined,
    format: 'MP4',
  };
}

export async function tryStreamable(
  url: string,
  fetchFn: FetchFn = fetch as unknown as FetchFn
): Promise<ExtractedMedia | null> {
  const id = extrairIdStreamable(url);
  if (!id) return null;
  try {
    const resp = await fetchFn(`https://api.streamable.com/videos/${id}`, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (resp.status === 200) {
      const media = parseStreamableApi(await resp.json(), id, url);
      if (media) return media;
    }
    if (resp.status === 404) return null;
  } catch {
    // cai pra página
  }
  try {
    const resp = await fetchFn(`https://streamable.com/${id}`, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' },
      signal: AbortSignal.timeout(10000),
    });
    if (resp.status !== 200) return null;
    return parseStreamablePagina(await resp.text(), id, url);
  } catch {
    return null;
  }
}
