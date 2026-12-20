// Internet Archive sem login — extrator próprio, puro e testável.
//
// Método medido ao vivo em 20/12/2026: GET
// https://archive.org/metadata/<id> (API pública oficial, sem auth)
// lista metadata + files[] com formato, tamanho, dimensões, duração
// e bitrate. Download direto em archive.org/download/<id>/<arquivo>
// (Range 206 conferido; o proxy transmite em stream, sem buffer —
// arquivo pode ter centenas de MB e o tamanho vai sempre na tela) e
// capa em archive.org/services/img/<id> ou __ia_thumb.jpg do item.
// Item inexistente: 200 com {} — objeto vazio = não encontrado,
// nunca inventar mídia. Áudio já vem muxado no MP4 (AAC 128 kbps
// medido) ou é o próprio MP3 com bitrate no metadado.
//
// Regras: só item público, sem login, sem cookie, sem terceiro.
// Fetcher nunca lança; sem vídeo/áudio conhecido, entrega a capa.

import type { ExtractedMedia, MediaQuality } from './extractors.ts';
import { limparTexto } from './plataformas-novas.ts';
import { tamanhoLegivel, truncar, type FetchFn } from './abertas-comum.ts';

export type { FetchFn };

/** Aceita /details/<id>, /embed/<id>, /download/<id>/…, /stream/<id>. */
export function extrairIdArchive(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  if (u.hostname !== 'archive.org' && u.hostname !== 'www.archive.org') return null;
  const partes = u.pathname.split('/').filter(Boolean);
  if (partes.length < 2) return null;
  if (!['details', 'embed', 'download', 'stream'].includes(partes[0])) return null;
  let id: string;
  try {
    id = decodeURIComponent(partes[1]);
  } catch {
    return null;
  }
  if (!/^[\w][\w.-]{0,99}$/.test(id)) return null;
  return id;
}

interface ArquivoArchive {
  name?: string;
  format?: string;
  size?: string | number;
  source?: string;
  length?: string | number;
  width?: string | number;
  height?: string | number;
  bitrate?: string | number;
}

/** length vem como 596.5, "596.5", "00:20" ou "1:02:03". */
export function duracaoArchive(valor: unknown): number {
  if (typeof valor === 'number' && valor > 0) return Math.round(valor);
  if (typeof valor !== 'string' || !valor.trim()) return 0;
  const texto = valor.trim();
  if (/^\d+(\.\d+)?$/.test(texto)) return Math.round(parseFloat(texto));
  const partes = texto.split(':').map((p) => parseFloat(p));
  if (partes.some((p) => Number.isNaN(p))) return 0;
  return Math.round(partes.reduce((acc, p) => acc * 60 + p, 0));
}

function numero(valor: unknown): number {
  const n = typeof valor === 'number' ? valor : parseFloat(String(valor ?? ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function urlDownload(id: string, nome: string): string {
  const caminho = nome.split('/').map(encodeURIComponent).join('/');
  return `https://archive.org/download/${encodeURIComponent(id)}/${caminho}`;
}

const EXT_VIDEO = ['mp4', 'm4v', 'webm', 'ogv', 'mov', 'mkv', 'avi'];
const EXT_AUDIO = ['mp3', 'm4a', 'ogg', 'oga', 'flac', 'wav'];
const EXT_IMAGEM = ['jpg', 'jpeg', 'png', 'gif', 'webp'];

function extensao(nome: string): string {
  const m = nome.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

function textoOuPrimeiro(valor: unknown): string {
  if (Array.isArray(valor)) return limparTexto(valor[0]);
  return limparTexto(valor);
}

export function parseArchiveMetadata(
  dados: unknown,
  id: string,
  sourceUrl: string
): ExtractedMedia | null {
  if (!dados || typeof dados !== 'object') return null;
  const j = dados as Record<string, unknown>;
  const metadata = (j.metadata && typeof j.metadata === 'object'
    ? j.metadata
    : null) as Record<string, unknown> | null;
  const files = Array.isArray(j.files) ? (j.files as ArquivoArchive[]) : [];
  if (!metadata || files.length === 0) return null;

  const titulo = textoOuPrimeiro(metadata.title) || id;
  const autor = textoOuPrimeiro(metadata.creator);
  const mediatype = limparTexto(metadata.mediatype);
  const temThumb = files.some((f) => f.name === '__ia_thumb.jpg');
  const capa = temThumb
    ? urlDownload(id, '__ia_thumb.jpg')
    : `https://archive.org/services/img/${encodeURIComponent(id)}`;

  const uteis = files.filter(
    (f) =>
      f.name &&
      !f.name.includes('_spectrogram.') &&
      !f.name.endsWith('.afpk') &&
      f.format !== 'Thumbnail'
  );
  const videos = uteis.filter((f) => EXT_VIDEO.includes(extensao(f.name!)));
  const audios = uteis.filter((f) => EXT_AUDIO.includes(extensao(f.name!)));
  const imagens = uteis.filter(
    (f) => EXT_IMAGEM.includes(extensao(f.name!)) && f.name !== '__ia_thumb.jpg'
  );

  const base = {
    id,
    title: truncar(titulo, 120),
    author: truncar(autor, 80),
    thumbnail: capa,
    platform: 'archive',
    platformLabel: 'Internet Archive',
    sourceUrl,
    description: truncar(textoOuPrimeiro(metadata.description), 300) || undefined,
  };

  if (videos.length > 0 && mediatype !== 'audio') {
    // MP4 (h.264) primeiro — toca em tudo; depois webm/ogv; avi/mkv por último.
    const peso = (f: ArquivoArchive) => {
      const ext = extensao(f.name!);
      const ordem = ext === 'mp4' || ext === 'm4v' ? 0 : ext === 'webm' ? 1 : ext === 'ogv' ? 2 : 3;
      return ordem * 100000 - numero(f.height);
    };
    // Mesmo item pode ter stereo+surround na mesma altura (Sintel):
    // uma opção por altura+formato, preferindo stereo/menor arquivo.
    const porAltura = new Map<string, ArquivoArchive>();
    for (const f of [...videos].sort((a, b) => peso(a) - peso(b))) {
      const chave = `${numero(f.height)}-${extensao(f.name!)}`;
      const atual = porAltura.get(chave);
      if (!atual) porAltura.set(chave, f);
      else if (/surround/i.test(atual.name!) && !/surround/i.test(f.name!)) porAltura.set(chave, f);
    }
    const ordenados = [...porAltura.values()].sort((a, b) => peso(a) - peso(b)).slice(0, 6);
    const qualities: MediaQuality[] = ordenados.map((f) => {
      const altura = numero(f.height);
      const ext = extensao(f.name!).toUpperCase();
      return {
        quality: altura ? `${altura}p` : ext,
        label: altura ? `${altura}p · ${ext}` : ext,
        url: urlDownload(id, f.name!),
        format: ext,
        // Tamanho sempre: arquivo do Archive pode passar de 900 MB.
        size: tamanhoLegivel(numero(f.size)) || undefined,
      };
    });
    const maior = ordenados[0];
    return {
      ...base,
      duration: duracaoArchive(maior.length),
      directVideoUrl: qualities[0].url,
      mediaType: 'video',
      qualities,
      width: numero(maior.width) || undefined,
      height: numero(maior.height) || undefined,
      filesize: numero(maior.size) || undefined,
      format: qualities[0].format,
    };
  }

  if (audios.length > 0) {
    // Item de áudio costuma ter várias faixas: melhor MP3 de cada
    // faixa vira uma opção, ordenada pelo bitrate real do metadado.
    const mp3s = audios.filter((f) => extensao(f.name!) === 'mp3');
    const faixas = (mp3s.length > 0 ? mp3s : audios)
      .sort((a, b) => numero(b.bitrate) - numero(a.bitrate))
      .slice(0, 10);
    const qualities: MediaQuality[] = faixas.map((f) => {
      const kbps = Math.round(numero(f.bitrate));
      const nome = f.name!.split('/').pop()!.replace(/\.[^.]+$/, '');
      return {
        quality: kbps ? `${kbps} kbps` : extensao(f.name!).toUpperCase(),
        label: truncar(nome, 60),
        url: urlDownload(id, f.name!),
        format: extensao(f.name!).toUpperCase(),
        size: tamanhoLegivel(numero(f.size)) || undefined,
        audioBitrateKbps: kbps || undefined,
      };
    });
    const melhor = faixas[0];
    const kbpsMelhor = Math.round(numero(melhor.bitrate)) || undefined;
    return {
      ...base,
      duration: duracaoArchive(melhor.length),
      directVideoUrl: '',
      audioUrl: qualities[0].url,
      mediaType: 'audio',
      imageUrl: capa,
      qualities,
      filesize: numero(melhor.size) || undefined,
      format: qualities[0].format,
      hasAudio: true,
      audioBitrateKbps: kbpsMelhor,
      audioMelhorBitrateKbps: kbpsMelhor,
      note:
        faixas.length > 1
          ? `Item com ${faixas.length} faixas de áudio — escolha a faixa na lista.`
          : undefined,
    };
  }

  if (imagens.length > 0) {
    const ordenadas = imagens.sort((a, b) => numero(b.size) - numero(a.size)).slice(0, 10);
    const urls = ordenadas.map((f) => urlDownload(id, f.name!));
    return {
      ...base,
      duration: 0,
      directVideoUrl: '',
      mediaType: 'image',
      imageUrl: urls[0],
      images: urls,
      qualities: [],
      filesize: numero(ordenadas[0].size) || undefined,
      format: extensao(ordenadas[0].name!).toUpperCase() || 'JPG',
      somenteCapaDefinitiva: true,
    };
  }

  // Item sem mídia baixável conhecida (texto, software…): capa sempre,
  // e definitiva — nenhum fallback entrega mais que isso aqui.
  return {
    ...base,
    duration: 0,
    directVideoUrl: '',
    mediaType: 'image',
    imageUrl: capa,
    images: [capa],
    qualities: [],
    format: 'JPG',
    somenteCapaDefinitiva: true,
    note: 'Item do Internet Archive sem vídeo/áudio direto — capa liberada pra baixar.',
  };
}

export async function tryArchive(
  url: string,
  fetchFn: FetchFn = fetch as unknown as FetchFn
): Promise<ExtractedMedia | null> {
  const id = extrairIdArchive(url);
  if (!id) return null;
  try {
    const resp = await fetchFn(`https://archive.org/metadata/${encodeURIComponent(id)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
      // Item inexistente demora ~3 s pra responder {} — folga de sobra.
      signal: AbortSignal.timeout(12000),
    });
    if (resp.status !== 200) return null;
    return parseArchiveMetadata(await resp.json(), id, url);
  } catch {
    return null;
  }
}
