import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { tryKwai, tryTelegram, tryPinterest, tryGenericoOg } from './plataformas-novas.ts';
import { trySoundCloud } from './soundcloud.ts';
import { tryFacebook } from './facebook.ts';
import { tryThreads } from './threads.ts';
import { tryBluesky } from './bluesky.ts';
import { tryStreamable } from './streamable.ts';
import { tryArchive } from './archive.ts';
import { tryWikimedia } from './wikimedia.ts';
import { tryTikTokProprio } from './tiktok-proprio.ts';

const execFileAsync = promisify(execFile);
const YTDLP_PATH = path.resolve(process.cwd(), 'bin/yt-dlp');

// yt-dlp binary resolution.
//
// The repo ships bin/yt-dlp as a Python script (3 MB), which only runs where
// a Python interpreter exists. On Vercel's Node runtime there is no Python
// and the deployment directory is read-only, so the old code — which tried
// to curl the standalone Linux ELF binary OVER the repo path at import time
// — failed silently and every yt-dlp call died instantly (ENOENT / Python
// errors). With Cobalt also dead for YouTube (its instances now require a
// YouTube login / JWT auth), YouTube had no working engine left and
// /api/resolve answered 422 for every YouTube link.
//
// Fix: resolve to a runnable binary in this order —
//   1. the repo's bin/yt-dlp, when it is runnable here (ELF binary, or a
//      script whose interpreter exists, e.g. local dev with Python);
//   2. a previously downloaded standalone binary cached in os.tmpdir()
//      (writable on Vercel and kept across warm invocations);
//   3. download the standalone yt-dlp_linux ELF (~41 MB) from GitHub
//      releases into os.tmpdir() and verify its ELF magic bytes.
const YTDLP_STANDALONE_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux';
const YTDLP_TMP_PATH = path.join(os.tmpdir(), 'yt-dlp');

function isElfBinary(filePath: string): boolean {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(4);
    fs.readSync(fd, buf, 0, 4, 0);
    fs.closeSync(fd);
    // ELF magic bytes (0x7F, 'E', 'L', 'F')
    return buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46;
  } catch {
    return false;
  }
}

function hasPython3(): boolean {
  return fs.existsSync('/usr/bin/python3') || fs.existsSync('/usr/local/bin/python3');
}

function isRunnableYtDlp(filePath: string): boolean {
  try {
    if (!fs.existsSync(filePath)) return false;
    fs.chmodSync(filePath, 0o755);
    if (isElfBinary(filePath)) return true;
    // A #! script (the repo's Python yt-dlp) runs when its interpreter exists.
    const head = fs.readFileSync(filePath, 'utf8').slice(0, 32);
    return head.startsWith('#!') && head.includes('python') && hasPython3();
  } catch {
    return false;
  }
}

let cachedYtDlpPath: string | null | undefined;
let ytDlpDownloadPromise: Promise<string | null> | null = null;

async function downloadStandaloneYtDlp(): Promise<string | null> {
  if (ytDlpDownloadPromise) return ytDlpDownloadPromise;
  ytDlpDownloadPromise = (async () => {
    try {
      await execFileAsync('curl', ['-sL', YTDLP_STANDALONE_URL, '-o', YTDLP_TMP_PATH], { timeout: 60000 });
      fs.chmodSync(YTDLP_TMP_PATH, 0o755);
      return isElfBinary(YTDLP_TMP_PATH) ? YTDLP_TMP_PATH : null;
    } catch {
      return null;
    }
  })();
  return ytDlpDownloadPromise;
}

export async function resolveYtDlpPath(): Promise<string | null> {
  if (cachedYtDlpPath !== undefined) return cachedYtDlpPath;
  if (isRunnableYtDlp(YTDLP_PATH)) {
    cachedYtDlpPath = YTDLP_PATH;
    return cachedYtDlpPath;
  }
  if (isRunnableYtDlp(YTDLP_TMP_PATH)) {
    cachedYtDlpPath = YTDLP_TMP_PATH;
    return cachedYtDlpPath;
  }
  cachedYtDlpPath = await downloadStandaloneYtDlp();
  return cachedYtDlpPath;
}

// Sync best-effort check kept for existing call sites (server startup).
// It never downloads anything: the real resolution is async, via
// resolveYtDlpPath(), on the first yt-dlp call.
export function ensureStandaloneYtDlp(): boolean {
  return isRunnableYtDlp(YTDLP_PATH) || isRunnableYtDlp(YTDLP_TMP_PATH);
}

// ---------------------------------------------------------------------------
// YouTube auth: cookies + PO Token, used TOGETHER.
//
// Why both: on a datacenter IP (Vercel) YouTube serves the "Sign in to
// confirm you're not a bot" challenge. A PO Token alone does not bypass an
// IP-based login challenge (the bgutil docs say so themselves), and cookies
// alone can be rejected when the session looks stale to the bot check. The
// combination — a logged-in session (cookies) + a fresh proof-of-origin
// token — is the setup that actually downloads from flagged IPs.
//
// How the two pieces are supplied (both via environment, never committed):
//   YOUTUBE_COOKIES — the contents of a Netscape cookies.txt exported from
//     a browser logged in to YouTube (raw text, or base64 of it). Written
//     to os.tmpdir()/youtube-cookies.txt with mode 0600 and passed to
//     yt-dlp as --cookies. YOUTUBE_COOKIES_FILE (a path to a cookies file
//     already on disk, for local dev) is accepted as an alternative.
//   YTDLP_POT_PROVIDER_URL — base URL of a running PO Token provider
//     server (protocol: POST /get_pot {client:"web", videoId} ->
//     {poToken}). The server itself is NOT bundled in this repo: run it
//     on your own machine / a small server and point this variable at it.
//     If the variable is unset, YOUTUBE_PO_TOKEN (a static token, format
//     "web.web_player+TOKEN" or just "TOKEN") is used instead, when set.
//     A static token is weaker — tokens are per-video and short-lived —
//     so the provider URL is the recommended path.
// Security: cookie/token values are NEVER logged and NEVER returned in API
// responses. Only their presence is logged. If the values leak, revoke the
// YouTube session in the Google account and rotate them.
// ---------------------------------------------------------------------------
const YOUTUBE_COOKIES_TMP_PATH = path.join(os.tmpdir(), 'youtube-cookies.txt');

let cachedCookiesPath: string | null | undefined;

function decodeCookiesEnv(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Raw Netscape cookies.txt pasted as-is.
  if (trimmed.includes('youtube.com') || trimmed.includes('# Netscape HTTP Cookie File')) return trimmed;
  // Otherwise assume base64 of the file contents.
  try {
    const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
    if (decoded.includes('youtube.com') || decoded.includes('# Netscape HTTP Cookie File')) return decoded;
  } catch {}
  return null;
}

export function resolveYouTubeCookiesPath(): string | null {
  if (cachedCookiesPath !== undefined) return cachedCookiesPath;
  cachedCookiesPath = null;
  try {
    const fromFile = process.env.YOUTUBE_COOKIES_FILE;
    if (fromFile && fs.existsSync(fromFile)) {
      cachedCookiesPath = fromFile;
      return cachedCookiesPath;
    }
    const fromEnv = process.env.YOUTUBE_COOKIES;
    if (fromEnv) {
      const content = decodeCookiesEnv(fromEnv);
      if (content) {
        fs.writeFileSync(YOUTUBE_COOKIES_TMP_PATH, content, { mode: 0o600 });
        cachedCookiesPath = YOUTUBE_COOKIES_TMP_PATH;
      }
    }
  } catch {}
  return cachedCookiesPath;
}

/** True when any YouTube auth material is configured (cookies and/or PO token). */
export function hasYouTubeAuth(): boolean {
  return (
    Boolean(resolveYouTubeCookiesPath()) ||
    Boolean(process.env.YTDLP_POT_PROVIDER_URL) ||
    Boolean(process.env.YOUTUBE_PO_TOKEN)
  );
}

function normalizePoToken(raw: string): string | null {
  const token = raw.trim();
  if (!token) return null;
  // Accept "web.web_player+TOKEN", "web+TOKEN" or a bare token.
  if (token.includes('+')) return token;
  return `web.web_player+${token}`;
}

async function fetchPoTokenFromProvider(videoId: string): Promise<string | null> {
  const base = (process.env.YTDLP_POT_PROVIDER_URL || '').trim().replace(/\/+$/, '');
  if (!base) return null;
  try {
    const res = await fetch(`${base}/get_pot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client: 'web', videoId }),
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    return normalizePoToken(String(data?.poToken || ''));
  } catch {
    return null;
  }
}

async function resolvePoToken(videoId: string): Promise<string | null> {
  // Fresh per-video token from the provider server wins when configured.
  const fromProvider = await fetchPoTokenFromProvider(videoId);
  if (fromProvider) return fromProvider;
  // Fallback: static token from env (weaker — tokens are per-video and
  // short-lived — but better than nothing when no provider is running).
  if (process.env.YOUTUBE_PO_TOKEN) return normalizePoToken(process.env.YOUTUBE_PO_TOKEN);
  return null;
}

function stripPoTokenAndWebClient(args: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--extractor-args' && i + 1 < args.length) {
      const value = args[i + 1];
      if (value.startsWith('youtube:po_token') || value === 'youtube:player_client=web') {
        i++; // skip the pair
        continue;
      }
    }
    out.push(args[i]);
  }
  return out;
}

/**
 * Extra yt-dlp arguments for a YouTube URL: --cookies (when configured)
 * plus a fresh PO Token (provider server or static env token). Returns []
 * for non-YouTube URLs. Callers must never log the returned values.
 */
export async function buildYouTubeAuthArgs(url: string): Promise<string[]> {
  if (detectPlatform(url).key !== 'youtube') return [];
  const args: string[] = [];
  const cookiesPath = resolveYouTubeCookiesPath();
  if (cookiesPath) args.push('--cookies', cookiesPath);
  const videoId = parseYouTubeId(url);
  const poToken = videoId ? await resolvePoToken(videoId) : null;
  if (poToken) {
    args.push('--extractor-args', 'youtube:player_client=web');
    args.push('--extractor-args', `youtube:po_token=${poToken}`);
  }
  return args;
}

/** Same as buildYouTubeAuthArgs, but with the web client swapped for android_vr (retry path). */
export async function buildYouTubeAuthArgsWithClient(url: string, playerClient: string): Promise<string[]> {
  const args = await buildYouTubeAuthArgs(url);
  const stripped = stripPoTokenAndWebClient(args);
  stripped.push('--extractor-args', `youtube:player_client=${playerClient}`);
  return stripped;
}

import { registerTikTokSlideshow } from './slideshow.ts';

export interface MediaQuality {
  quality: string;
  label: string;
  url: string;
  format?: string;
  size?: string;
  audioBitrateKbps?: number;
  videoBitrateKbps?: number;
  hasWatermark?: boolean;
}

// Sonda leve de MP4: lê o moov via Range e mede de verdade as trilhas.
// Além de confirmar áudio/vídeo, calcula o bitrate do áudio pelos tamanhos
// das amostras (stsz) e a resolução pelo tkhd. Isso importa porque o
// TikTok entrega MP4 com AAC de 32-80 kbps mesmo no "HD", enquanto a
// faixa de música separada costuma vir a 128 kbps — só saber que existe
// trilha de áudio não basta pra escolher bem.
// Cache curto (5 min) do resultado da sonda por arquivo — não guarda URL
// final pra entregar, só evita re-sondar o mesmo candidato em rajada.
export interface SondaMp4 {
  temAudio: boolean;
  temVideo: boolean;
  audioBitrateKbps?: number;
  audioSampleRate?: number;
  audioChannels?: number;
  width?: number;
  height?: number;
  videoCodec?: string;
  videoBitrateKbps?: number;
  fps?: number;
  audioCodec?: string;
  duration?: number;
}
const sondaCache = new Map<string, { exp: number; valor: SondaMp4 | null }>();

export async function sondarMp4(url: string): Promise<SondaMp4 | null> {
  const chave = (() => { try { const u = new URL(url); return u.hostname + u.pathname; } catch { return url; } })();
  const hit = sondaCache.get(chave);
  if (hit && hit.exp > Date.now()) return hit.valor;
  let valor = await sondarMp4SemCache(url);
  if (!valor) valor = await sondarMp4SemCache(url); // CDN falha intermitente: 1 retry
  sondaCache.set(chave, { exp: Date.now() + 5 * 60 * 1000, valor });
  return valor;
}

interface CaixaMp4 { tipo: string; inicio: number; fim: number; dados: number }
function caixasMp4(buf: Buffer, inicio: number, fim: number): CaixaMp4[] {
  const out: CaixaMp4[] = [];
  let pos = inicio;
  while (pos + 8 <= fim && pos + 8 <= buf.length) {
    let tamanho = buf.readUInt32BE(pos);
    const tipo = buf.toString('latin1', pos + 4, pos + 8);
    let cabecalho = 8;
    if (tamanho === 1) {
      if (pos + 16 > buf.length) break;
      tamanho = Number(buf.readBigUInt64BE(pos + 8));
      cabecalho = 16;
    } else if (tamanho === 0) {
      tamanho = fim - pos;
    }
    if (tamanho < cabecalho) break;
    out.push({ tipo, inicio: pos, fim: Math.min(pos + tamanho, fim), dados: pos + cabecalho });
    if (pos + tamanho > fim) break; // caixa cortada pelo Range: ainda pode conter o moov parcial
    pos += tamanho;
  }
  return out;
}
function acharCaixa(buf: Buffer, inicio: number, fim: number, tipo: string): CaixaMp4 | undefined {
  return caixasMp4(buf, inicio, fim).find((c) => c.tipo === tipo);
}

function bitrateStszKbps(buf: Buffer, stbl: CaixaMp4 | undefined, duracao: number): number | undefined {
  const stsz = stbl ? acharCaixa(buf, stbl.dados, stbl.fim, 'stsz') : undefined;
  if (!stsz || duracao <= 0 || stsz.dados + 12 > buf.length) return undefined;
  const tamanhoFixo = buf.readUInt32BE(stsz.dados + 4);
  const qtd = buf.readUInt32BE(stsz.dados + 8);
  let bytes = 0;
  if (tamanhoFixo > 0) bytes = tamanhoFixo * qtd;
  else {
    const disponiveis = Math.min(qtd, Math.floor((Math.min(stsz.fim, buf.length) - (stsz.dados + 12)) / 4));
    if (disponiveis !== qtd) return undefined; // parcial subestima
    for (let i = 0; i < qtd; i++) bytes += buf.readUInt32BE(stsz.dados + 12 + i * 4);
  }
  return bytes > 0 ? Math.round((bytes * 8) / duracao / 1000) : undefined;
}
// Fallback esds: DecoderConfigDescriptor traz maxBitrate/avgBitrate.
function bitrateEsdsKbps(buf: Buffer, stsd: CaixaMp4 | undefined): number | undefined {
  if (!stsd) return undefined;
  const pos = buf.indexOf('esds', stsd.dados);
  if (pos < 0 || pos + 4 >= Math.min(stsd.fim, buf.length)) return undefined;
  // Varre descritores (tag + comprimento variável) até o 0x04.
  let i = pos + 4 + 4; // tipo + version/flags
  const fim = Math.min(stsd.fim, buf.length);
  const lerComprimento = () => {
    let len = 0; let b = 0;
    do { if (i >= fim) return -1; b = buf[i++]; len = (len << 7) | (b & 0x7f); } while (b & 0x80);
    return len;
  };
  while (i < fim) {
    const tag = buf[i++];
    const len = lerComprimento();
    if (len < 0) return undefined;
    if (tag === 0x04) {
      // objectType(1) streamType(1) bufferSizeDB(3) maxBitrate(4) avgBitrate(4)
      if (i + 13 > fim) return undefined;
      const max = buf.readUInt32BE(i + 5);
      const avg = buf.readUInt32BE(i + 9);
      const bps = avg > 0 ? avg : max;
      return bps > 0 ? Math.round(bps / 1000) : undefined;
    }
    if (tag === 0x03) { i += 3; continue; } // ES_ID(2)+flags(1), descritores filhos seguem
    i += len;
  }
  return undefined;
}

// Fallback btrt (depois do esds): bufferSizeDB, maxBitrate, avgBitrate.
function bitrateBtrtKbps(buf: Buffer, stsd: CaixaMp4 | undefined): number | undefined {
  if (!stsd) return undefined;
  const pos = buf.indexOf('btrt', stsd.dados);
  if (pos < 0 || pos + 16 > Math.min(stsd.fim, buf.length)) return undefined;
  const max = buf.readUInt32BE(pos + 8);
  const avg = buf.readUInt32BE(pos + 12);
  const bps = avg > 0 ? avg : max;
  return bps > 0 ? Math.round(bps / 1000) : undefined;
}

export function analisarMoovMp4(buf: Buffer): SondaMp4 | null {
  const moov = acharCaixa(buf, 0, buf.length, 'moov');
  if (!moov) return null;
  const sonda: SondaMp4 = { temAudio: false, temVideo: false };
  for (const trak of caixasMp4(buf, moov.dados, moov.fim).filter((c) => c.tipo === 'trak')) {
    const mdia = acharCaixa(buf, trak.dados, trak.fim, 'mdia');
    if (!mdia) continue;
    const hdlr = acharCaixa(buf, mdia.dados, mdia.fim, 'hdlr');
    if (!hdlr || hdlr.dados + 12 > buf.length) continue;
    const handler = buf.toString('latin1', hdlr.dados + 8, hdlr.dados + 12);
    const mdhd = acharCaixa(buf, mdia.dados, mdia.fim, 'mdhd');
    let duracao = 0;
    if (mdhd && mdhd.dados < buf.length) {
      const versao = buf[mdhd.dados];
      if (versao === 1 && mdhd.dados + 32 <= buf.length) {
        const timescale = buf.readUInt32BE(mdhd.dados + 20);
        const dur = Number(buf.readBigUInt64BE(mdhd.dados + 24));
        if (timescale > 0) duracao = dur / timescale;
      } else if (mdhd.dados + 20 <= buf.length) {
        const timescale = buf.readUInt32BE(mdhd.dados + 12);
        const dur = buf.readUInt32BE(mdhd.dados + 16);
        if (timescale > 0) duracao = dur / timescale;
      }
    }
    if (duracao > 0) sonda.duration = Math.max(sonda.duration || 0, duracao);
    const minf = acharCaixa(buf, mdia.dados, mdia.fim, 'minf');
    const stbl = minf ? acharCaixa(buf, minf.dados, minf.fim, 'stbl') : undefined;
    const stsd = stbl ? acharCaixa(buf, stbl.dados, stbl.fim, 'stsd') : undefined;
    const codec = stsd && stsd.dados + 16 <= buf.length
      ? buf.toString('latin1', stsd.dados + 12, stsd.dados + 16)
      : undefined;
    if (handler === 'vide') {
      sonda.temVideo = true;
      sonda.videoCodec = codec;
      sonda.videoBitrateKbps = bitrateStszKbps(buf, stbl, duracao);
      // fps real: amostras de vídeo (stsz) / duração da trilha.
      const stszV = stbl ? acharCaixa(buf, stbl.dados, stbl.fim, 'stsz') : undefined;
      if (stszV && duracao > 0 && stszV.dados + 12 <= buf.length) {
        const qtd = buf.readUInt32BE(stszV.dados + 8);
        if (qtd > 0) sonda.fps = Math.round(qtd / duracao);
      }
      const tkhd = acharCaixa(buf, trak.dados, trak.fim, 'tkhd');
      if (tkhd && tkhd.fim - 8 >= tkhd.dados && tkhd.fim <= buf.length) {
        sonda.width = Math.round(buf.readUInt32BE(tkhd.fim - 8) / 65536) || undefined;
        sonda.height = Math.round(buf.readUInt32BE(tkhd.fim - 4) / 65536) || undefined;
      }
    } else if (handler === 'soun') {
      sonda.temAudio = true;
      // stsd de áudio: canais e sample rate ficam no fim da entrada.
      if (stsd && stsd.dados + 8 <= buf.length) {
        const entrada = stsd.dados + 8;
        if (entrada + 36 <= buf.length) {
          sonda.audioChannels = buf.readUInt16BE(entrada + 24) || undefined;
          sonda.audioSampleRate = Math.round(buf.readUInt32BE(entrada + 32) / 65536) || undefined;
        }
      }
      sonda.audioCodec = codec;
      sonda.audioBitrateKbps = bitrateStszKbps(buf, stbl, duracao) ?? bitrateEsdsKbps(buf, stsd) ?? bitrateBtrtKbps(buf, stsd);
    }
  }
  return sonda.temAudio || sonda.temVideo ? sonda : null;
}

async function sondarMp4SemCache(url: string): Promise<SondaMp4 | null> {
  try {
    // Anti-SSRF reforçado: só HTTPS, allowlist exata de sufixos de CDN,
    // sem IP/localhost/.local/.internal, sem redirect pra fora da lista.
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':') || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
    // .bsky.social/.bsky.network: PDS comum do Bluesky (getBlob do
    // arquivo original), que redireciona pro armazenamento assinado
    // (.r2.cloudflarestorage.com). PDS de terceiro fora da lista não é
    // sondado — sem sonda, nenhum bitrate é inventado.
    // .streamable.com: MP4 assinado do CDN próprio (mede o AAC real).
    // archive.org/.archive.org: download do item redireciona pro
    // servidor do acervo (ia*.us.archive.org) — Range no moov mede o
    // áudio sem baixar o arquivo, mesmo com centenas de MB.
    const permitidos = ['.cdninstagram.com', '.fbcdn.net', '.rapidcdn.app', '.tiktokcdn-us.com', '.tiktokcdn.com', '.tiktokv.com', '.tiktokv.us', '.tiktok.com', '.muscdn.com', '.bsky.social', '.bsky.network', '.r2.cloudflarestorage.com', '.streamable.com', '.archive.org', '.twimg.com', '.xvideos-cdn.com', '.rdtcdn.com', '.ypncdn.com', '.phncdn.com', '.sb-cdn.com'];
    // Sufixo com ponto casa subdomínio; o domínio pelado (archive.org)
    // casa exato — "evilarchive.org" nunca passa.
    const hostPermitido = (h: string) => permitidos.some((sufixo) => h === sufixo.slice(1) || h.endsWith(sufixo));
    if (!hostPermitido(host)) return null;
    const refererSonda = host.includes('instagram') || host.includes('fbcdn')
      ? 'https://www.instagram.com/'
      : host.includes('bsky') ? 'https://bsky.app/'
      : host.endsWith('streamable.com') ? 'https://streamable.com/'
      : host.endsWith('archive.org') ? 'https://archive.org/'
      : host.endsWith('twimg.com') ? 'https://x.com/'
      // CDNs adultos exigem o Referer do site de origem (410/470 sem ele).
      : host.endsWith('.rdtcdn.com') ? 'https://www.redtube.com/'
      : host.endsWith('.ypncdn.com') ? 'https://www.youporn.com/'
      : host.endsWith('.phncdn.com') ? 'https://www.pornhub.com/'
      : host.endsWith('.xvideos-cdn.com') ? 'https://www.xvideos.com/'
      : host.endsWith('.sb-cdn.com') ? 'https://spankbang.com/'
      : 'https://www.tiktok.com/';
    // Redirect manual, salto a salto: cada destino precisa continuar
    // HTTPS e dentro da allowlist — nunca segue pra fora dela.
    const buscarRange = async (range: string, timeoutMs: number): Promise<Response | null> => {
      let atual = url;
      for (let salto = 0; salto <= 3; salto++) {
        const destino = new URL(atual);
        if (destino.protocol !== 'https:' || !hostPermitido(destino.hostname.toLowerCase())) return null;
        const r = await fetch(atual, {
          headers: { Range: range, 'Accept-Encoding': 'identity', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', Referer: refererSonda },
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs)
        });
        if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
          atual = new URL(r.headers.get('location') as string, atual).toString();
          continue;
        }
        return r;
      }
      return null;
    };
    // 512 KB: vídeo longo tem moov grande (stsz de milhares de amostras).
    const res = await buscarRange('bytes=0-524287', 5000);
    if (!res || (res.status !== 206 && res.status !== 200)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const sonda = analisarMoovMp4(buf);
    if (sonda) return sonda;
    // moov no fim: busca a cauda usando o total do Content-Range.
    const total = Number(res.headers.get('content-range')?.split('/')[1] || 0);
    if (total > buf.length) {
      const inicio = Math.max(0, total - 2 * 1024 * 1024);
      const cauda = await buscarRange(`bytes=${inicio}-${total - 1}`, 3500).catch(() => null);
      if (cauda && (cauda.status === 206 || cauda.status === 200)) {
        const bufCauda = Buffer.from(await cauda.arrayBuffer());
        const posMoov = bufCauda.indexOf('moov');
        if (posMoov >= 4) return analisarMoovMp4(bufCauda.subarray(posMoov - 4));
      }
    }
    return null;
  } catch {
    return null;
  }
}

// Pontuação do par vídeo+áudio: resolução pesa, mas áudio horrível derruba
// o candidato. Sem isso, um 1080p com AAC 32 kbps vencia um 720p com
// 128 kbps só pelo tamanho do arquivo.
export function pontuarCandidato(sonda: SondaMp4 | null, bytes = 0): number {
  if (bytes > 0 && bytes < 16384) return -100;
  if (sonda && sonda.temVideo && !sonda.temAudio) return -50;
  const px = (sonda?.width || 0) * (sonda?.height || 0);
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  // Nota de áudio pela escala de kbps total; desconhecido = neutro 0,5.
  let notaAudio = 0.5;
  const kbps = sonda?.audioBitrateKbps;
  if (kbps) {
    // Escala de áudio (kbps total): <48=0, 48-63=5, 64-95=15,
    // 96-127=35, 128-159=60, 160-191=80, 192-255=92, >=256=100.
    // HE-AAC/Opus entram pelo bitrate efetivo antes da escala.
    const mult = /opus/i.test(sonda?.audioCodec || '') ? 1.4
      : (sonda?.audioSampleRate || 0) <= 24000 && kbps <= 64 ? 1.6 : 1;
    const efetivo = kbps * mult;
    notaAudio = (efetivo < 48 ? 0 : efetivo < 64 ? 5 : efetivo < 96 ? 15 :
      efetivo < 128 ? 35 : efetivo < 160 ? 60 : efetivo < 192 ? 80 :
      efetivo < 256 ? 92 : 100) / 100;
  }
  // Nota de vídeo: bitrate efetivo por megapixel; HEVC rende como
  // H.264 a ~0,6x do bitrate, então normaliza dividindo por 0,6.
  let notaVideo = 0.5;
  if (sonda?.videoBitrateKbps && px > 0) {
    const hevc = /hvc|hev/i.test(sonda.videoCodec || '');
    const efetivo = sonda.videoBitrateKbps / (hevc ? 0.6 : 1);
    notaVideo = clamp01(((efetivo / (px / 1e6)) - 200) / 800);
  }
  // Resolução em log2 (dominante, mas
  // com retorno decrescente) + áudio/vídeo ponderados + limiar duro:
  // áudio <64 kbps perde de propósito pra um vídeo menor com som bom,
  // 64-80 ainda é penalizado, satura em ~128 kbps.
  const baseResolucao = px > 0 ? Math.log2(px / 518400) : sonda ? -0.5 : -1;
  let score = baseResolucao + 0.8 * notaAudio + 0.3 * notaVideo;
  if (kbps && kbps < 64) score -= 1.2;
  else if (kbps && kbps < 80) score -= 0.45;
  return score;
}

export function sortQualitiesDescending(qualities: MediaQuality[]): MediaQuality[] {
  const getScore = (q: MediaQuality) => {
    const raw = `${q.quality} ${q.label}`.toLowerCase();
    const numMatch = raw.match(/(\d{3,4})p?/);
    if (numMatch) return parseInt(numMatch[1], 10);
    if (raw.includes('4k') || raw.includes('2160')) return 2160;
    if (raw.includes('2k') || raw.includes('1440')) return 1440;
    if (raw.includes('1080')) return 1080;
    if (raw.includes('720')) return 720;
    if (raw.includes('480')) return 480;
    if (raw.includes('360')) return 360;
    if (raw.includes('240')) return 240;
    if (raw.includes('hd') || raw.includes('best') || raw.includes('max')) return 1000;
    return 100;
  };
  // Mesma altura: vence o maior bitrate de vídeo medido (variante
  // faminta nunca ganha da variante boa só por vir primeiro).
  return [...qualities].sort((a, b) =>
    getScore(b) - getScore(a)
    || (b.videoBitrateKbps || 0) - (a.videoBitrateKbps || 0)
    || (b.audioBitrateKbps || 0) - (a.audioBitrateKbps || 0));
}

export interface ExtractedMedia {
  id: string;
  title: string;
  author: string;
  duration: number; // in seconds
  thumbnail: string;
  platform: string;
  platformLabel: string;
  directVideoUrl: string;
  audioUrl?: string;
  // Post só de foto (ex.: Instagram): mediaType 'image' + imageUrl,
  // directVideoUrl fica vazio — a UI mostra a foto e oferece construir
  // um vídeo dela no navegador, em vez de fingir que é vídeo.
  mediaType?: 'video' | 'image' | 'audio';
  imageUrl?: string;
  images?: string[]; carouselItems?: { type: 'video' | 'image'; url: string; thumbnail?: string; width?: number; height?: number; duration?: number }[]; proxyCarouselItems?: { type: 'video' | 'image'; url: string; thumbnail?: string; width?: number; height?: number; duration?: number }[];
  qualities: MediaQuality[];
  views?: string;
  description?: string;
  youtubeId?: string;
  embedUrl?: string;
  botChallenge?: boolean;
  sourceUrl: string;
  isPhotoMode?: boolean;
  photoCount?: number;
  note?: string;
  // Quality & Media Info Fields
  height?: number;
  width?: number;
  fps?: number;
  filesize?: number;
  filesizeText?: string;
  format?: string;
  vcodec?: string;
  acodec?: string;
  hasAudio?: boolean;
  audioBitrateKbps?: number;
  videoBitrateKbps?: number;
  audioMelhorBitrateKbps?: number;
  precisaMuxAudio?: boolean;
  availableResolutions?: string[];
  // Resultado de imagem final do extrator próprio e nenhum fallback
  // entrega mais que isso (ex.: faixa de gravadora com DRM, foto real
  // do post, post só de texto): o resolve devolve já, sem gastar tempo
  // em terceiro. Sem a marca, a capa fica de reserva enquanto o Cobalt
  // tenta o arquivo atrás — nunca sair de mãos vazias.
  somenteCapaDefinitiva?: boolean;
  // Reel/vídeo em que só a capa veio (sem login): UI mostra só capa JPG,
  // sem botão de vídeo/melhorado nem criar-vídeo-da-foto.
  somenteCapa?: boolean;
  musica?: string;
  // Audio achado pelo nome/artista numa fonte publica (trecho de
  // previa): pode nao ser o trecho exato do post. UI avisa.
  musicaTrechoPublico?: boolean;
  musicaAudioId?: string;
  rotasIg?: string[];
}


// --- Validação de tipo real (defeito 22/12/2026: capa JPEG saiu como MP4) ---
// URL de candidato a vídeo precisa ser absoluta http(s), não ser imagem
// pela extensão/caminho e, quando o host é de CDN conhecido, os magic
// bytes/content-type precisam dizer vídeo. JPEG nunca vira vídeo.
export function urlVideoPossivel(u: unknown): u is string {
  if (typeof u !== 'string') return false;
  try {
    const url = new URL(u);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    if (/\.(jpe?g|png|webp|gif|avif|svg)(\?|$)/i.test(url.pathname)) return false;
    if (/\/thumb/i.test(url.pathname)) return false;
    if (/instagram\.com$/i.test(url.hostname) && /\/media\/?$/i.test(url.pathname)) return false;
    // Página de player/embed é HTML, não arquivo (defeito 30/12/2026:
    // og:video do Vimeo apontava pro player e o HTML saiu como .mp4).
    // O progressive_redirect do Vimeo é arquivo e continua válido.
    const host = url.hostname.toLowerCase();
    if (host === 'player.vimeo.com' && /^\/video\/\d+/.test(url.pathname)) return false;
    if ((host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) && /^\/embed\//.test(url.pathname)) return false;
    if (host === 'player.twitch.tv' || host === 'clips.twitch.tv') return false;
    if (/^\/(embed|player)(\/|$)/.test(url.pathname) && !/\.(mp4|webm|m3u8)(\?|$)/i.test(url.pathname)) return false;
    return true;
  } catch { return false; }
}
export async function tipoRealMidia(u: string): Promise<'video'|'imagem'|'desconhecido'> {
  if (!urlVideoPossivel(u)) return 'imagem';
  try {
    const host = new URL(u).hostname.toLowerCase();
    const conhecidos = ['.cdninstagram.com','.fbcdn.net','.rapidcdn.app','.tiktokcdn-us.com','.tiktokcdn.com','.tiktokv.com','.muscdn.com'];
    if (!conhecidos.some((suf)=>host===suf.slice(1)||host.endsWith(suf))) return 'desconhecido';
    const r = await fetch(u,{headers:{Range:'bytes=0-63','Accept-Encoding':'identity','User-Agent':'Mozilla/5.0','Referer':'https://www.instagram.com/'},signal:AbortSignal.timeout(4000)});
    const ct=(r.headers.get('content-type')||'').toLowerCase();
    const buf=Buffer.from(await r.arrayBuffer());
    if (buf.length>=3 && buf[0]===0xff && buf[1]===0xd8 && buf[2]===0xff) return 'imagem';
    if (buf.length>=8 && buf.toString('latin1',1,4)==='PNG') return 'imagem';
    if (buf.length>=12 && buf.toString('latin1',0,4)==='RIFF' && buf.toString('latin1',8,12)==='WEBP') return 'imagem';
    if (buf.length>=8 && buf.toString('latin1',4,8)==='ftyp') return 'video';
    if (buf.length>=4 && buf[0]===0x1a && buf[1]===0x45 && buf[2]===0xdf && buf[3]===0xa3) return 'video';
    if (ct.startsWith('image/')) return 'imagem';
    if (ct.startsWith('video/')) return 'video';
    return 'desconhecido';
  } catch { return 'desconhecido'; }
}
export async function videoRealConfirmado(u: unknown): Promise<boolean> {
  if (!urlVideoPossivel(u)) return false;
  const tipo = await tipoRealMidia(u);
  if (tipo==='imagem') return false;
  if (tipo==='video') return true;
  const sonda = await sondarMp4(u).catch(()=>null);
  return Boolean(sonda?.temVideo);
}


// URL de entrega viva? Range de 1KB: 200/206 + content-type de mídia
// (ou octet-stream) + bytes. 404/HTML/JSON = morta.
export async function urlEntregaViva(u: unknown): Promise<boolean> {
  if (typeof u !== 'string' || !/^https?:\/\//.test(u)) return false;
  try {
    const r = await fetch(u, { headers: { Range: 'bytes=0-1023', 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(6000), redirect: 'follow' });
    if (r.status !== 200 && r.status !== 206) { await r.body?.cancel().catch(()=>{}); return false; }
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('application/json')) { await r.body?.cancel().catch(()=>{}); return false; }
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length > 0;
  } catch { return false; }
}

export function ehUrlTunel(u: unknown): boolean {
  return typeof u === 'string' && (/\/tunnel\?/.test(u) || COBALT_INSTANCES.some((b) => u.startsWith(b)));
}

// Cobalt instances list
const COBALT_INSTANCES = [
  'https://co.otomir23.me/',
  'https://cobalt-api.kwiatekm.tokyo/',
  'https://api.cobalt.zip/',
  'https://cobalt.api.scip.io/',
  'https://cobaltapi.cjs.nz/'
];

export function detectPlatform(rawUrl: string): { key: string; label: string } {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase();
    
    if (host.includes('xvideos.com')) return { key: 'xvideos', label: 'XVideos' };
    if (host.includes('redtube.com')) return { key: 'redtube', label: 'Redtube' };
    if (host.includes('spankbang.com')) return { key: 'spankbang', label: 'SpankBang' };
    if (host.includes('youporn.com')) return { key: 'youporn', label: 'YouPorn' };
    if (host.includes('tiktok.com') || host.includes('douyin.com')) return { key: 'tiktok', label: 'TikTok' };
    if (host.includes('youtube.com') || host.includes('youtu.be')) return { key: 'youtube', label: 'YouTube' };
    if (host.includes('twitter.com') || host.includes('x.com')) return { key: 'twitter', label: 'X (Twitter)' };
    if (host.includes('instagram.com')) return { key: 'instagram', label: 'Instagram' };
    if (host.includes('reddit.com') || host.includes('redd.it')) return { key: 'reddit', label: 'Reddit' };
    if (host.includes('facebook.com') || host === 'fb.watch' || host === 'fb.me') return { key: 'facebook', label: 'Facebook' };
    if (host.includes('pinterest.') || host.includes('pin.it')) return { key: 'pinterest', label: 'Pinterest' };
    if (host === 'kwai.com' || host.endsWith('.kwai.com') || host.includes('kuaishou.com')) return { key: 'kwai', label: 'Kwai' };
    if (host === 't.me' || host === 'telegram.me' || host === 'telegram.dog') return { key: 'telegram', label: 'Telegram' };
    if (host.includes('threads.com') || host.includes('threads.net')) return { key: 'threads', label: 'Threads' };
    if (host.includes('bsky.app')) return { key: 'bluesky', label: 'Bluesky' };
    if (host.includes('twitch.tv')) return { key: 'twitch', label: 'Twitch' };
    if (host.includes('vimeo.com')) return { key: 'vimeo', label: 'Vimeo' };
    if (host.includes('soundcloud.com') || host === 'snd.sc') return { key: 'soundcloud', label: 'SoundCloud' };
    if (host === 'streamable.com' || host === 'www.streamable.com') return { key: 'streamable', label: 'Streamable' };
    // Archive/Wikimedia antes do "direct": link de arquivo deles
    // (archive.org/download/…, upload.wikimedia.org/…webm) merece as
    // qualidades + capa do extrator, não o arquivo pelado. Artigo da
    // Wikipédia e página comum do Archive seguem no fluxo genérico.
    if ((host === 'archive.org' || host === 'www.archive.org') &&
        /^\/(details|embed|download|stream)\//.test(url.pathname)) {
      return { key: 'archive', label: 'Internet Archive' };
    }
    if (host === 'upload.wikimedia.org' || host === 'thumb.wikimedia.org' ||
        ((host === 'commons.wikimedia.org' || host.endsWith('.wikipedia.org')) &&
          (/\/(?:wiki|w\/index\.php)\/(?:File:|Special:FilePath\/)/i.test(url.pathname) ||
            /^File:/i.test(url.searchParams.get('title') || '')))) {
      return { key: 'wikimedia', label: 'Wikimedia Commons' };
    }
    if (/\.(mp4|webm|mkv|mov|mp3|m4a|wav)(\?|$)/i.test(url.pathname)) return { key: 'direct', label: 'Direct Media' };
    
    return { key: 'web', label: 'Web Video' };
  } catch {
    return { key: 'unknown', label: 'Desconhecido' };
  }
}

// Bitrate real da faixa separada do TikTok: tamanho do arquivo /
// duração, via HEAD (reserva: Range de 1 byte), sem baixar a faixa.
// Sem tamanho nem duração, nada de número inventado — só o bt= que a
// própria URL do CDN carrega (medido: bt=125 numa faixa de 128 kbps).
export async function medirBitrateFaixaTikTok(
  audioUrl: string,
  duracaoSeg: number,
  fetchFn: typeof fetch = fetch
): Promise<number | undefined> {
  if (!audioUrl || !(duracaoSeg > 0)) return undefined;
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    Referer: 'https://www.tiktok.com/'
  };
  const bytes = await fetchFn(audioUrl, {
    method: 'HEAD', headers, signal: AbortSignal.timeout(3000)
  }).then((h) => Number(h.headers.get('content-length') || 0)).catch(() => 0)
    || await fetchFn(audioUrl, {
      headers: { ...headers, Range: 'bytes=0-0' },
      signal: AbortSignal.timeout(3000)
    }).then((h) => Number(h.headers.get('content-range')?.split('/')[1] || h.headers.get('content-length') || 0)).catch(() => 0);
  if (bytes > 0) return Math.round((bytes * 8) / duracaoSeg / 1000);
  try {
    const bt = Number(new URL(audioUrl).searchParams.get('bt') || 0);
    if (bt >= 32 && bt <= 320) return bt;
  } catch {}
  return undefined;
}

// 1. TikTok via TikWM API (MP4 sem marca; Photo Mode = fotos + música)
// NOTE: TikWM's own processing takes ~8-10s per video (measured Dec 2026:
// processed_time ~7.9s, total ~8-9.5s), so the timeout must stay well above
// that. The old 8s timeout aborted almost every request, which made ALL
// TikTok downloads fail with 422 (Cobalt instances time out for TikTok;
// yt-dlp falls back to the standalone binary in /tmp — see resolveYtDlpPath).
export async function tryTikTokTikWM(url: string): Promise<ExtractedMedia | null> {
  try {
    // hd=1: sem isso o TikWM nem devolve hdplay e o download sai na
    // qualidade menor (play). Com hd=1 vem a maior versão com áudio.
    // Retry com backoff: tikwm sem chave limita ~1 req/s e responde
    // HTTP 200 com code -1. Antes isso caía pra Cobalt (6s) + yt-dlp
    // (25s) — retry aqui é muito mais rápido que o fallback.
    let json: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 1200));
      const res = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        signal: AbortSignal.timeout(20000)
      }).catch(() => null);
      if (!res || !res.ok) continue;
      json = await res.json().catch(() => null);
      if (json?.code === 0) break;
      if (json?.code !== -1) break; // erro definitivo, sem retry
    }
    if (json?.code === 0 && json?.data) {
      const d = json.data;
      const isPhotoMode = Array.isArray(d.images) && d.images.length > 0;

      // Photo Mode: post de fotos com música separada. NÃO prometer
      // vídeo montado: o renderizador (nucleo/slideshow.ts) exige
      // ffmpeg + registro em memória do processo, e em produção cada
      // função serverless é um processo sem ffmpeg e sem a memória da
      // outra — o botão antigo apontava pra uma rota que não existe
      // lá. Entrega honesta e completa: fotos na ordem + música com
      // bitrate medido. O registro abaixo mantém o renderizador
      // local utilizável; nenhuma URL dele é entregue.
      if (isPhotoMode) {
        const photoCount = d.images.length;
        const postId = String(d.id || Date.now());
        const audioTrack = d.music || d.music_info?.play || undefined;
        const duration = d.duration || d.music_info?.duration || 0;

        registerTikTokSlideshow(postId, {
          id: postId,
          title: d.title || `TikTok Carrossel (${photoCount} fotos)`,
          images: d.images,
          audioUrl: audioTrack,
          author: d.author?.nickname || d.author?.unique_id || 'TikTok Creator',
          cover: d.cover || d.images[0],
          sourceUrl: url
        });

        const audioBitrateKbps = audioTrack
          ? await medirBitrateFaixaTikTok(
              audioTrack,
              Math.max(duration, d.music_info?.duration || 0)
            ).catch(() => undefined)
          : undefined;

        return {
          id: postId,
          title: d.title || `TikTok Photo Mode (${photoCount} Fotos)`,
          author: d.author?.nickname || d.author?.unique_id || 'TikTok Creator',
          duration,
          thumbnail: d.cover || d.images[0] || '',
          platform: 'tiktok',
          platformLabel: 'TikTok (Photo Mode)',
          directVideoUrl: '',
          audioUrl: audioTrack,
          mediaType: 'image',
          imageUrl: d.images[0],
          images: d.images,
          qualities: [],
          views: d.play_count ? `${Number(d.play_count).toLocaleString()} views` : undefined,
          sourceUrl: url,
          isPhotoMode: true,
          photoCount,
          hasAudio: Boolean(audioTrack),
          audioBitrateKbps,
          note: audioTrack
            ? `Post de fotos com ${photoCount} imagens: baixe cada foto na ordem e a música separada${audioBitrateKbps ? ` (${audioBitrateKbps} kbps medidos no arquivo)` : ''}.`
            : `Post de fotos com ${photoCount} imagens: baixe cada foto na ordem. A música não veio junto neste link.`
        };
      }

      // Qualidade de verdade é par vídeo+áudio. Medido em 15/dez/2026:
      // hdplay vinha HEVC 1080x1920 com AAC 50 kbps, play/wmplay H.264
      // 576x1024 com AAC 32 kbps, e a faixa music separada MP3 128 kbps.
      // Ou seja: trocar hdplay por play piora os dois; o ganho real é
      // montar o melhor vídeo com a melhor faixa de áudio (mux no clique
      // de baixar, no navegador). Aqui sondamos os candidatos e a música
      // pra decidir com número, não com nome de campo.
      const candidatosBrutos = [
        { nome: 'hdplay', url: d.hdplay, bytes: Number(d.hd_size || 0) },
        { nome: 'play', url: d.play, bytes: Number(d.size || 0) },
        { nome: 'wmplay', url: d.wmplay, bytes: Number(d.wm_size || 0) }
      ].filter((c) => c.url);
      if (candidatosBrutos.length === 0) return null;
      const sondados = await Promise.all(candidatosBrutos.map(async (c) => ({
        ...c,
        sonda: await sondarMp4(c.url).catch(() => null)
      })));
      // HD falso: mesmo tamanho/resolução do play não é HD.
      const playSondado = sondados.find((c) => c.nome === 'play');
      const validos = sondados.filter((c) => {
        if (c.nome !== 'hdplay') return true;
        if (c.bytes > 0 && playSondado?.bytes && c.bytes <= playSondado.bytes) return false;
        const areaHd = (c.sonda?.width || 0) * (c.sonda?.height || 0);
        const areaPlay = (playSondado?.sonda?.width || 0) * (playSondado?.sonda?.height || 0);
        return !(areaHd > 0 && areaPlay > 0 && areaHd <= areaPlay);
      });
      // Bitrate da faixa separada: tamanho/duração via HEAD (sem baixar).
      const audioSeparado = d.music || d.music_info?.play || undefined;
      const audioMelhorBitrateKbps = audioSeparado && d.duration > 0
        ? await medirBitrateFaixaTikTok(
            audioSeparado,
            Math.max(d.duration, d.music_info?.duration || 0)
          ).catch(() => undefined)
        : undefined;
      // Pontua pelo áudio EFETIVO: se a faixa separada é boa, o mux
      // entrega esse áudio, então o HD não é punido pelo AAC embutido.
      const audioEfetivo = (c: typeof validos[number]) =>
        audioMelhorBitrateKbps && audioMelhorBitrateKbps >= 96
          ? Math.max(c.sonda?.audioBitrateKbps || 0, audioMelhorBitrateKbps)
          : c.sonda?.audioBitrateKbps;
      const pontos = (c: typeof validos[number]) =>
        pontuarCandidato(c.sonda ? { ...c.sonda, audioBitrateKbps: audioEfetivo(c) } : null, c.bytes)
        + (!c.sonda && c.bytes > 0 ? Math.min(0.6, c.bytes / 20000000) : 0);
      // Marca d'água NUNCA vence: wmplay costuma vir com bitrate bem
      // maior (medido 22/dez/2026: 1472 vs 486 kbps no mesmo 576x1024)
      // e qualquer penalidade fixa perde pra isso. Existindo play ou
      // hdplay sem marca, wmplay sai da disputa e nem entra nas
      // qualities; só resta como último recurso rotulado se for o
      // único candidato.
      const semMarca = validos.filter((c) => c.nome !== 'wmplay');
      const disputantes = semMarca.length > 0 ? semMarca : validos;
      const semVeto = disputantes.some((c) => (audioEfetivo(c) || 0) >= 64)
        ? disputantes.filter((c) => (audioEfetivo(c) || 0) >= 64 || !c.sonda?.audioBitrateKbps)
        : disputantes;
      const ordenados = [...semVeto].sort((a, b) => pontos(b) - pontos(a));
      const escolhido = ordenados[0];
      const directVideo = escolhido.url;

      const audioEmbutidoKbps = escolhido.sonda?.audioBitrateKbps;
      // Só remonta se o ganho for claro: faixa separada boa e embutido ruim.
      const duracaoFaixaSeparada = d.music_info?.duration || 0;
      const precisaMuxAudio = Boolean(
        audioSeparado && audioMelhorBitrateKbps && audioMelhorBitrateKbps >= 96 &&
        (!audioEmbutidoKbps || audioMelhorBitrateKbps >= audioEmbutidoKbps * 1.4) &&
        // Só muxa o mesmo corte: faixa mais curta que o vídeo além de
        // 1,5s é outra edição e dessincronizaria. Faixa mais longa é o
        // começo da música e é cortada na duração do vídeo no remux.
        !(duracaoFaixaSeparada > 0 && duracaoFaixaSeparada < d.duration - 1.5)
      );

      const rotulos: Record<string, { quality: string; label: string }> = {
        hdplay: { quality: '1080p', label: 'HD 1080p (Sem marca)' },
        play: { quality: '720p', label: 'SD 720p (Sem marca)' },
        wmplay: { quality: 'watermark', label: 'Original com marca' }
      };
      const qualities: MediaQuality[] = ordenados.map((c) => ({
        ...rotulos[c.nome],
        quality: c.sonda?.height ? `${c.sonda.height}p` : rotulos[c.nome].quality,
        url: c.url,
        audioBitrateKbps: c.sonda?.audioBitrateKbps,
        videoBitrateKbps: c.sonda?.videoBitrateKbps,
        hasWatermark: c.nome === 'wmplay'
      }));

      return {
        id: d.id || Date.now().toString(),
        title: d.title || 'TikTok Video',
        author: d.author?.nickname || d.author?.unique_id || 'TikTok Creator',
        duration: d.duration || 0,
        thumbnail: d.cover || d.origin_cover || '',
        platform: 'tiktok',
        platformLabel: 'TikTok',
        directVideoUrl: directVideo,
        audioUrl: audioSeparado,
        qualities: qualities.length > 0 ? qualities : [{ quality: 'hd', label: 'MP4 HD', url: directVideo }],
        views: d.play_count ? `${Number(d.play_count).toLocaleString()} views` : undefined,
        width: escolhido.sonda?.width,
        height: escolhido.sonda?.height,
        vcodec: escolhido.sonda?.videoCodec,
        hasAudio: escolhido.sonda ? escolhido.sonda.temAudio : true,
        audioBitrateKbps: audioEmbutidoKbps,
        videoBitrateKbps: escolhido.sonda?.videoBitrateKbps,
        fps: escolhido.sonda?.fps,
        audioMelhorBitrateKbps,
        precisaMuxAudio,
        sourceUrl: url
      };
    }
  } catch (err: any) {
    console.warn('[downhub] TikWM extractor warning:', err?.message || err);
  }
  return null;
}

// 2. Twitter / X via FXTwitter & VxTwitter API
export async function tryTwitterFX(url: string): Promise<ExtractedMedia | null> {
  try {
    const match = url.match(/(?:twitter|x)\.com\/([^/]+)\/status\/(\d+)/i);
    if (!match) return null;
    const username = match[1];
    const tweetId = match[2];

    const endpoints = [
      `https://api.fxtwitter.com/${username}/status/${tweetId}`,
      `https://api.fxtwitter.com/status/${tweetId}`,
      `https://api.vxtwitter.com/Twitter/status/${tweetId}`
    ];

    for (const ep of endpoints) {
      try {
        const res = await fetch(ep, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
          },
          signal: AbortSignal.timeout(5000)
        });
        if (!res.ok) continue;
        const json = (await res.json()) as any;
        const tweet = json?.tweet || json;

        // Extract videos
        const videoList = tweet?.media?.videos || (tweet?.media_extended && tweet.media_extended.filter((m: any) => m.type === 'video'));
        if (Array.isArray(videoList) && videoList.length > 0) {
          const vid = videoList[0];
          // Variantes MP4 com a resolucao real: o caminho atual do CDN
          // e /vid/avc1/2160x3840/ (o antigo era /vid/1280x720/), e
          // rotular pelo bitrate ("25128k") embaralhava a ordem.
          const variantesBrutas = Array.isArray(vid.variants) ? vid.variants
            : Array.isArray(vid.formats) ? vid.formats : [];
          const variantes = variantesBrutas
            .filter((v: any) => v?.url && urlVideoPossivel(v.url)
              && (v.content_type === 'video/mp4' || v.container === 'mp4' || /\.mp4(\?|$)/i.test(v.url)))
            .map((v: any) => {
              const m = String(v.url).match(/\/vid\/(?:[a-z0-9]+\/)?(\d+)x(\d+)\//i);
              const width = Number(v.width) || (m ? Number(m[1]) : 0);
              const height = Number(v.height) || (m ? Number(m[2]) : 0);
              return { url: v.url as string, width, height, bitrate: Number(v.bitrate) || 0 };
            })
            .sort((a: any, b: any) => (b.width * b.height - a.width * a.height) || (b.bitrate - a.bitrate));
          const qualities: MediaQuality[] = variantes.map((v: any) => ({
            quality: v.width && v.height ? `${Math.min(v.width, v.height)}p` : 'mp4',
            label: v.width && v.height ? `MP4 ${v.width}x${v.height}` : 'MP4',
            url: v.url,
            videoBitrateKbps: v.bitrate ? Math.round(v.bitrate / 1000) : undefined
          }));
          const melhor = variantes[0];
          const directUrl = melhor?.url || vid.url;
          if (!urlVideoPossivel(directUrl)) continue;
          const duracaoBruta = Number(vid.duration_millis) > 0
            ? Number(vid.duration_millis) / 1000
            : Number(vid.duration) > 600 ? Number(vid.duration) / 1000
            : Number(vid.duration) || 0;

          return {
            id: tweetId,
            title: tweet.text || 'X / Twitter Video',
            author: tweet.author?.name ? `@${tweet.author.screen_name} (${tweet.author.name})` : (username ? `@${username}` : 'Twitter User'),
            duration: Math.round(duracaoBruta),
            width: melhor?.width || undefined,
            height: melhor?.height || undefined,
            hasAudio: true,
            thumbnail: vid.thumbnail_url || tweet.media?.photos?.[0]?.url || '',
            platform: 'twitter',
            platformLabel: 'X (Twitter)',
            directVideoUrl: directUrl,
            qualities: qualities.length > 0 ? qualities : [{ quality: 'original', label: 'MP4 original', url: directUrl }],
            views: tweet.views ? `${Number(tweet.views).toLocaleString()} views` : undefined,
            sourceUrl: url
          };
        }
      } catch {
        continue;
      }
    }
  } catch {}
  return null;
}


// Link de áudio do Instagram: /reels/audio/<id>/ NÃO é reel. Sem esta
// rota antes do extrator de post, o trecho "audio" vira shortcode e a
// resposta cai num embed quebrado. Só Instagram direto, sem login,
// sem sessão e sem serviço de terceiros.
const HOSTS_INSTAGRAM = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com']);
const AUDIO_ID_RE = /^\d{5,25}$/;

function urlInstagramValida(rawUrl: string): URL | null {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!HOSTS_INSTAGRAM.has(u.hostname.toLowerCase())) return null;
    // Credencial ou porta estranha em link colado é disfarce, não link real.
    if (u.username || u.password) return null;
    if (u.port && u.port !== '80' && u.port !== '443') return null;
    return u;
  } catch {
    return null;
  }
}

// Segmentos do caminho sem decodificar: "%2F" disfarçado continua sendo
// um segmento só e não passa, igual a barra dupla ou segmento a mais.
function segmentosCaminho(u: URL): string[] {
  const partes = u.pathname.split('/');
  if (partes[0] === '') partes.shift();
  if (partes.length > 0 && partes[partes.length - 1] === '') partes.pop();
  return partes;
}

export function parseInstagramAudioId(rawUrl: string): string | null {
  const u = urlInstagramValida(rawUrl);
  if (!u) return null;
  const seg = segmentosCaminho(u);
  if (seg.length !== 3) return null;
  if (!/^(?:reels|reel)$/i.test(seg[0]) || !/^audio$/i.test(seg[1])) return null;
  return AUDIO_ID_RE.test(seg[2]) ? seg[2] : null;
}

// Rota de áudio com id inválido continua sendo rota de áudio: nunca pode
// cair no extrator de post com shortcode "audio".
export function ehRotaAudioInstagram(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    const seg = segmentosCaminho(u);
    return seg.length >= 2 && /^(?:reels|reel)$/i.test(seg[0]) && /^audio$/i.test(seg[1]);
  } catch {
    return false;
  }
}

function limparTextoInstagram(valor: unknown): string {
  if (typeof valor !== 'string') return '';
  return valor
    .replace(/\\u0026/g, '&').replace(/\\\//g, '/')
    .replace(/&#x([\da-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&bull;/g, '•').replace(/&middot;/g, '·').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/\\u([\da-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .trim();
}

function metaInstagram(html: string, nome: string): string {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${nome}["'][^>]+content=["']([^"']+)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${nome}["']`, 'i');
  return limparTextoInstagram(html.match(re)?.[1] || html.match(re2)?.[1] || '');
}

export type AudioInstagramAchado = {
  titulo?: string; autor?: string; capa?: string; audioUrl?: string; duracaoMs?: number;
  // Mesmo id casado com arquivos diferentes: não dá pra provar qual é o
  // áudio pedido, então nenhum arquivo é entregue (a capa continua).
  ambiguo?: boolean;
};

// URL de mídia só vale se for HTTPS de CDN conhecido, com fronteira de
// domínio de verdade ("evilcdninstagram.com" não passa). URL arbitrária
// vinda do HTML nunca é requisitada.
function urlCdnInstagram(valor: unknown): string {
  const u = limparTextoInstagram(valor);
  try {
    const parsed = new URL(u);
    const host = parsed.hostname.toLowerCase();
    const ok = host === 'cdninstagram.com' || host.endsWith('.cdninstagram.com')
      || host === 'fbcdn.net' || host.endsWith('.fbcdn.net');
    return parsed.protocol === 'https:' && ok && !parsed.username && !parsed.password ? u : '';
  } catch { return ''; }
}

// Identidade do arquivo sem a assinatura da query: o mesmo áudio pode
// aparecer em dois scripts com oh/oe diferentes e continua sendo um só.
function identidadeArquivo(u: string): string {
  try { const p = new URL(u); return p.origin + p.pathname; } catch { return u; }
}

// Procura o objeto do áudio pelo ID pedido, com casamento estrito: só
// audio_asset_id/audio_cluster_id/music_canonical_id iguais ao id, como
// string, sem converter pra número e sem substring. A página também
// lista reels que usam o som; pegar o primeiro progressive_download_url
// do HTML — ou casar por id/pk genérico — baixaria mídia de um vizinho.
export function acharAudioNoHtml(html: string, audioId: string): AudioInstagramAchado {
  const achado: AudioInstagramAchado = {};
  const arquivos = new Map<string, string>(); // identidade -> url
  const filaJsonEmString: string[] = [];
  let nosVisitados = 0;

  const preencher = (obj: any) => {
    if (!obj || typeof obj !== 'object') return;
    achado.titulo ||= limparTextoInstagram(obj.title || obj.original_audio_title || obj.name);
    achado.autor ||= limparTextoInstagram(obj.display_artist || obj.artist || obj.ig_username || obj.username || obj.ig_artist?.username);
    achado.capa ||= urlCdnInstagram(obj.cover_artwork_uri || obj.cover_artwork_thumbnail_uri || obj.cover_artwork_url || obj.profile_picture_url || obj.thumbnail_url);
    const arquivo = urlCdnInstagram(obj.progressive_download_url || obj.fast_start_progressive_download_url || obj.download_url || obj.audio_url || obj.preview_url);
    if (arquivo) arquivos.set(identidadeArquivo(arquivo), arquivo);
    const dur = Number(obj.duration_in_ms || obj.duration_ms || 0);
    if (dur > 0 && dur < 3_600_000) achado.duracaoMs ||= dur;
  };
  const casaEstrito = (obj: any): boolean => !!obj && typeof obj === 'object'
    && [obj.audio_asset_id, obj.audio_cluster_id, obj.music_canonical_id]
      .some((v) => typeof v === 'string' && v === audioId);
  const visitar = (valor: any, profundidade = 0) => {
    if (profundidade > 20 || ++nosVisitados > 300_000) return;
    if (typeof valor === 'string') {
      // JSON dentro de string (escapado) é fonte comum na página; só
      // vale a pena reabrir o que menciona o id pedido.
      if (valor.length > 20 && valor.includes(audioId) && filaJsonEmString.length < 50) {
        filaJsonEmString.push(valor);
      }
      return;
    }
    if (!valor || typeof valor !== 'object') return;
    if (Array.isArray(valor)) { valor.forEach((v) => visitar(v, profundidade + 1)); return; }
    if (casaEstrito(valor)) {
      preencher(valor);
      // Sub-objetos do próprio áudio fazem parte dele; o pai (um reel
      // que usa o som) nunca empresta capa, título nem arquivo.
      preencher(valor.music_asset_info);
      preencher(valor.original_sound_info);
    }
    Object.values(valor).forEach((v) => visitar(v, profundidade + 1));
  };
  const tentarParse = (texto: string) => {
    const t = texto.trim();
    if (!t.startsWith('{') && !t.startsWith('[')) return;
    try { visitar(JSON.parse(t)); } catch {}
  };

  const scripts = html.match(/<script[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const script of scripts) {
    const corpo = script.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '');
    if (!corpo.includes(audioId)) continue;
    tentarParse(corpo);
    // Variantes escapadas do mesmo script: entidades HTML e \" \/.
    if (corpo.includes('&quot;')) {
      tentarParse(corpo.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'"));
    }
    if (corpo.includes('\\"')) {
      tentarParse(corpo.replace(/\\"/g, '"').replace(/\\\//g, '/').replace(/\\u0026/g, '&'));
    }
  }
  while (filaJsonEmString.length > 0) {
    const texto = filaJsonEmString.shift()!;
    tentarParse(texto);
    if (texto.includes('\\"')) {
      tentarParse(texto.replace(/\\"/g, '"').replace(/\\\//g, '/').replace(/\\u0026/g, '&'));
    }
  }

  if (arquivos.size === 1) achado.audioUrl = [...arquivos.values()][0];
  else if (arquivos.size > 1) achado.ambiguo = true;
  return achado;
}

function resultadoAudioInstagram(
  audioId: string, canonica: string, achado: AudioInstagramAchado,
  tituloPagina: string, capaPagina: string,
  audioBitrateKbps?: number, duracaoSonda?: number, notaForcada?: string,
  reelsTexto?: string
): ExtractedMedia {
  const capa = achado.capa || capaPagina || '/icons/bear.svg';
  // og:title vem "Artista | Música no Instagram": o sufixo sai, o
  // "Artista | Música" fica (é o título útil) e o artista vira autor.
  const tituloBruto = achado.titulo || tituloPagina
    .replace(/\s+(?:no|on)\s+Instagram\s*$/i, '')
    .replace(/\s*[•·-]\s*Instagram.*$/i, '').trim();
  const titulo = tituloBruto && !/^(instagram|entrar|login|log in|sign up|cadastre-se)$/i.test(tituloBruto) ? tituloBruto : 'Áudio do Instagram';
  const autorDoTitulo = titulo.includes('|') ? titulo.split('|')[0].trim() : '';
  const duracao = achado.duracaoMs ? Math.round(achado.duracaoMs / 1000) : (duracaoSonda || 0);
  return {
    id: audioId || 'audio-instagram',
    title: titulo,
    author: achado.autor || autorDoTitulo || 'Instagram',
    duration: duracao,
    thumbnail: capa,
    platform: 'instagram',
    platformLabel: 'Instagram',
    directVideoUrl: '',
    audioUrl: achado.audioUrl,
    mediaType: 'audio',
    imageUrl: capa,
    qualities: [],
    sourceUrl: canonica,
    hasAudio: Boolean(achado.audioUrl),
    audioBitrateKbps,
    format: achado.audioUrl ? 'M4A' : capa.endsWith('.svg') ? 'SVG' : 'JPG',
    note: notaForcada || (achado.audioUrl
      ? `Áudio do Instagram reconhecido${audioBitrateKbps ? ` (${audioBitrateKbps} kbps medidos no arquivo)` : ''}. Baixe o áudio ou só a capa.`
      : achado.ambiguo
        ? 'Link de áudio reconhecido, mas a página trouxe arquivos diferentes para o mesmo áudio e não dá pra provar qual é o certo. A capa continua baixável; para o som, cole o link de um reel público que usa esse áudio.'
        : capa.endsWith('.svg')
          ? 'Link de áudio reconhecido, mas o Instagram não entregou o arquivo nem a capa sem login. Baixe a capa de reserva ou cole o link de um reel público que usa esse áudio para baixar o som.'
          : `Link de áudio reconhecido${reelsTexto ? ` (${reelsTexto} usam esse som)` : ''}, mas o Instagram não entregou o arquivo nem a lista de reels sem login. A capa continua baixável; para o som, cole o link de um reel público que usa esse áudio.`)
  };
}

// UA simples e honesto: medido ao vivo em 20/12/2026, é o que destrava
// o og da página do áudio e o shortcode_media do embed. UA completo de
// Chrome recebe a casca sem og/sem mídia; fingir crawler de rede social
// não precisa — o UA mínimo já entrega a página pública.
export const UA_SIMPLES_INSTAGRAM = 'Mozilla/5.0';

export async function tryInstagramAudio(
  url: string,
  fetchFn: typeof fetch = fetch
): Promise<ExtractedMedia | null> {
  const audioId = parseInstagramAudioId(url);
  if (!audioId) {
    // Ramo exclusivo: rota de áudio em host válido com id inválido ganha
    // o fallback genérico (capa de reserva), nunca vira post "audio".
    if (ehRotaAudioInstagram(url) && urlInstagramValida(url)) {
      return resultadoAudioInstagram('', url.trim(), {}, '', '', undefined, 0,
        'Link de áudio do Instagram reconhecido, mas o código do áudio não veio válido. Baixe a capa de reserva ou cole o link de um reel público que usa esse áudio para baixar o som.');
    }
    return null;
  }
  const canonica = `https://www.instagram.com/reels/audio/${audioId}/`;
  let achado: AudioInstagramAchado = {};
  let tituloPagina = '';
  let capaPagina = '';
  let reelsTexto = '';

  // Uma leitura pública da própria página canônica, sem cookie e sem
  // login. O og só serve de capa/título/contagem de reserva, nunca como
  // prova do arquivo — arquivo só com o id casado estrito no HTML
  // (acharAudioNoHtml). A grade de reels não vem sem login (medido:
  // ssrEnabled=false, 0 shortcodes), então sem arquivo provado o
  // resultado é capa + aviso, nunca trilha inventada.
  try {
    const res = await fetchFn(canonica, {
      headers: {
        'User-Agent': UA_SIMPLES_INSTAGRAM,
        Accept: 'text/html',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(10000)
    });
    if (res.ok) {
      const html = (await res.text()).slice(0, 4_000_000);
      achado = acharAudioNoHtml(html, audioId);
      tituloPagina = metaInstagram(html, 'og:title');
      capaPagina = urlCdnInstagram(metaInstagram(html, 'og:image'));
      const contagem = metaInstagram(html, 'og:description')
        .match(/([\d.,]+\s*[KkMm]?)\s+reels/i)?.[1]?.trim();
      if (contagem) reelsTexto = `${contagem} reels`;
    }
  } catch {}

  let audioBitrateKbps: number | undefined;
  let duracaoSonda = 0;
  if (achado.audioUrl) {
    // Bitrate só medido na estrutura do arquivo; sem sonda, nada de
    // número inventado na tela.
    const sonda = await sondarMp4(achado.audioUrl).catch(() => null);
    audioBitrateKbps = sonda?.audioBitrateKbps;
    if (sonda?.duration) duracaoSonda = Math.round(sonda.duration);
  }
  return resultadoAudioInstagram(
    audioId, canonica, achado, tituloPagina, capaPagina,
    audioBitrateKbps, duracaoSonda, undefined, reelsTexto
  );
}

// 2.1 Dedicated Instagram Extractor (Fast parallel probes + Ultra-IGDL + Snapsave + Cobalt + embed fallback)

// Embed público do Instagram: GET /{p,reel}/<shortcode>/embed/captioned/
// traz shortcode_media com display_url/video_url e itens do carrossel.
// É a superfície feita pra sites de terceiros embutirem — sem login,
// sem conta, sem API de terceiro. Devolve null pra qualquer casca de
// erro (post privado/restrito/apagado), e o fluxo segue pras probes.
//
// Medido ao vivo em 20/12/2026: o embed só entrega com UA simples +
// Accept: text/html (UA de Chrome = casca sem shortcode_media) e o JSON
// vem dentro de "contextJSON":"{...escapado...}" — procurar
// "shortcode_media":{ solto no HTML não casa no formato real, e a via
// embed nunca entregava (reel vinha das probes de terceiros).

/**
 * Extrai o shortcode_media do HTML do embed (puro, testável).
 * Caminho real: decodifica a string contextJSON e lê
 * gql_data.shortcode_media. Reserva: objeto shortcode_media solto no
 * HTML (formato antigo), balanceando chaves.
 */
export function extrairShortcodeMediaEmbed(html: string): any | null {
  try {
    const marcador = html.match(/"contextJSON"\s*:\s*"/);
    if (marcador?.index !== undefined) {
      // Lê a string JSON a partir da aspa de abertura, respeitando escapes.
      let i = marcador.index + marcador[0].length - 1;
      let esc = false;
      const inicio = i;
      for (i++; i < html.length; i++) {
        const c = html[i];
        if (esc) { esc = false; continue; }
        if (c === '\\') { esc = true; continue; }
        if (c === '"') { i++; break; }
      }
      const ctx = JSON.parse(JSON.parse(html.slice(inicio, i)));
      const media = ctx?.gql_data?.shortcode_media;
      if (media && typeof media === 'object') {
        // copyright_blocked mora no contexto, fora do media: anexa pra
        // quem chama saber que o video_url sumiu por bloqueio.
        if (ctx?.context?.copyright_blocked) media.__copyrightBlocked = true;
        return media;
      }
    }
    const m = html.match(/"shortcode_media":\s*(\{)/);
    if (!m || m.index === undefined) return null;
    let i = m.index + m[0].length - 1; let depth = 0; let inStr = false; let esc = false; const start = i;
    for (; i < html.length; i++) {
      const c = html[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { i++; break; } }
    }
    const media = JSON.parse(html.slice(start, i));
    return media && typeof media === 'object' ? media : null;
  } catch {
    return null;
  }
}

export async function tryInstagramEmbed(
  url: string,
  shortcode: string,
  fetchFn: typeof fetch = fetch,
  sondarFn: typeof sondarMp4 = sondarMp4
): Promise<ExtractedMedia | null> {
  if (!shortcode) return null;
  try {
    const tipo = /\/reels?\//i.test(url) ? 'reel' : 'p';
    const res = await fetchFn(`https://www.instagram.com/${tipo}/${encodeURIComponent(shortcode)}/embed/captioned/`, {
      headers: {
        'User-Agent': UA_SIMPLES_INSTAGRAM,
        Accept: 'text/html',
        'Accept-Language': 'pt-BR,pt;q=0.9'
      },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) { logRotaIg('embed', shortcode, false, `http ${res.status}`); registrarFalhaRota('embed', res.status); return null; }
    const html = (await res.text()).slice(0, 4_000_000);
    const media = extrairShortcodeMediaEmbed(html);
    if (!media) { logRotaIg('embed', shortcode, false, 'sem shortcode_media'); return null; }
    // Nunca entregar mídia de outro post: se o objeto nomeia o
    // shortcode, ele tem que ser o pedido.
    if (typeof media.shortcode === 'string' && media.shortcode && media.shortcode !== shortcode) {
      return null;
    }
    const autor = media.owner?.username ? `@${media.owner.username}` : 'Instagram Creator';
    const legendaBruta = typeof media.edge_media_to_caption?.edges?.[0]?.node?.text === 'string'
      ? media.edge_media_to_caption.edges[0].node.text : '';
    // Título é a primeira linha da legenda (curta); a legenda inteira
    // vai na descrição, sem quebra de linha estourando a tela.
    const legenda = limparTextoInstagram(legendaBruta.split('\n')[0] || '').slice(0, 120);
    const descricao = limparTextoInstagram(legendaBruta) || undefined;
    const capa = urlCdnInstagram(media.display_url || media.thumbnail_src);
    const filhos = (media.edge_sidecar_to_children?.edges?.map((e: any) => e.node) || [])
      .filter((n: any) => n && typeof n === 'object');
    // Marcador interno (só log do servidor, nunca tela): prova que a
    // via embed própria entregou, em vez das probes de terceiros.
    const registrarEntrega = (tipoMidia: string) =>
      console.log('[downhub] instagram embed entregou', tipoMidia, shortcode);
    if (filhos.length > 1) {
      const itensCarrossel = filhos.map((n: any) => { const video = n.is_video ? urlCdnInstagram(n.video_url) : ''; const capaItem = urlCdnInstagram(n.display_url); const urlItem = video || capaItem; return urlItem ? { type: video ? 'video' as const : 'image' as const, url: urlItem, thumbnail: capaItem || undefined, width: n.dimensions?.width, height: n.dimensions?.height, duration: typeof n.video_duration === 'number' ? n.video_duration : undefined } : null; }).filter(Boolean) as NonNullable<ExtractedMedia['carouselItems']>; const capasCarrossel = filhos
        .map((n: any) => urlCdnInstagram(n.display_url))
        .filter(Boolean);
      const filhoVideo = filhos.find((n: any) => n.is_video && urlCdnInstagram(n.video_url));
      const videoUrl = filhoVideo ? urlCdnInstagram(filhoVideo.video_url) : ''; const imagens = itensCarrossel.filter((i) => i.type === 'image').map((i) => i.url); const videosCarrossel = itensCarrossel.filter((i) => i.type === 'video');
      if (itensCarrossel.length) {
        registrarEntrega(videoUrl ? 'carrossel-video' : 'carrossel');
        const resultado: ExtractedMedia = {
          id: shortcode, title: legenda || 'Instagram Carrossel', author: autor, duration: 0,
          thumbnail: capa || capasCarrossel[0], platform: 'instagram', platformLabel: 'Instagram',
          directVideoUrl: videoUrl, mediaType: videoUrl ? 'video' : 'image',
          imageUrl: capasCarrossel[0], images: imagens, carouselItems: itensCarrossel,
          isPhotoMode: imagens.length > 1, photoCount: imagens.length,
          qualities: videoUrl ? [{ quality: 'original', label: 'Original', url: videoUrl, format: 'MP4' }] : [],
          description: descricao,
          sourceUrl: url,
          note: `Carrossel com ${itensCarrossel.length} itens (${videosCarrossel.length} vídeo(s) e ${imagens.length} foto(s)): escolha qual baixar.`
        };
        if (videoUrl) {
          const sonda = await sondarFn(videoUrl).catch(() => null);
          if (sonda) {
            resultado.width = sonda.width; resultado.height = sonda.height;
            resultado.audioBitrateKbps = sonda.audioBitrateKbps;
            resultado.hasAudio = sonda.temAudio;
            if (resultado.qualities[0]) resultado.qualities[0].audioBitrateKbps = sonda.audioBitrateKbps;
          }
        }
        return resultado;
      }
    }
    const videoUrl = urlCdnInstagram(media.video_url);
    if (media.is_video && videoUrl && urlVideoPossivel(videoUrl) && (await tipoRealMidia(videoUrl)) !== 'imagem') {
      registrarEntrega('video');
      // Bitrate real medido na estrutura do arquivo (sonda MP4), igual
      // às probes: sem sonda, nenhum número inventado.
      const sonda = await sondarFn(videoUrl).catch(() => null);
      return {
        id: shortcode, title: legenda || 'Instagram Reel', author: autor,
        duration: Math.round(media.video_duration || sonda?.duration || 0), thumbnail: capa,
        platform: 'instagram', platformLabel: 'Instagram',
        directVideoUrl: videoUrl, mediaType: 'video',
        qualities: [{
          quality: sonda?.height ? `${sonda.height}p` : 'original', label: 'Original', url: videoUrl, format: 'MP4',
          audioBitrateKbps: sonda?.audioBitrateKbps
        }],
        width: sonda?.width || media.dimensions?.width,
        height: sonda?.height || media.dimensions?.height,
        hasAudio: sonda ? sonda.temAudio : undefined,
        audioBitrateKbps: sonda?.audioBitrateKbps,
        audioMelhorBitrateKbps: sonda?.audioBitrateKbps,
        videoBitrateKbps: sonda?.videoBitrateKbps,
        description: descricao,
        sourceUrl: url
      };
    }
    // Vídeo sem arquivo no embed (copyright/restrito): devolve null
    // pras probes tentarem — devolver a capa aqui bloquearia quem
    // ainda pode entregar o vídeo, e a capa segue garantida no fim.
    if (media.is_video) { logRotaIg('embed', shortcode, false, media.__copyrightBlocked ? 'copyright_blocked sem video_url' : 'is_video sem video_url'); return null; }
    if (capa) {
      registrarEntrega('foto');
      return {
        id: shortcode, title: legenda || 'Instagram Foto', author: autor, duration: 0,
        thumbnail: capa, platform: 'instagram', platformLabel: 'Instagram',
        directVideoUrl: '', mediaType: 'image', imageUrl: capa, images: [capa],
        qualities: [], description: descricao, sourceUrl: url,
        note: 'Publicação de foto: baixe só a foto ou construa um vídeo dela no tempo que você escolher. A música da publicação não veio junto (o Instagram não entrega o áudio da foto sem login), então o vídeo é montado sem som.'
      };
    }
    return null;
  } catch { return null; }
}


// --- Rotas quarteto Instagram (22/12/2026): vídeo real sem conta, sem
// API paga, sem perda (original passthrough). Ordem: a) HTML/JSON
// Polaris da página pública (video_versions progressivo; dash_manifest
// só como sinal, faixas separadas não viram download), b) embed
// captioned (tryInstagramEmbed), c) API Polaris com x-ig-app-id +
// tokens da página pública, d) oEmbed só metadados/capa. Cada rota
// loga o motivo; cache curto por shortcode; backoff exponencial por
// rota após 429/401/403 pra não martelar nem piorar bloqueio de IP.
type RotaIg = 'polaris-html' | 'embed' | 'polaris-api' | 'oembed';
const cacheIg = new Map<string, { exp: number; valor: ExtractedMedia }>();
const backoffIg = new Map<RotaIg, { ate: number; falhas: number }>();
const statusRotasIg = new Map<string, string[]>();
function shortcodeIg(u: string): string { return u.match(/instagram\.com\/(?:p|reel|reels|tv)\/([^/?#&]+)/i)?.[1] || ''; }
function logRotaIg(rota: RotaIg, shortcode: string, ok: boolean, motivo: string) {
  console.log(`[downhub] ig rota=${rota} shortcode=${shortcode} ok=${ok} motivo=${motivo}`);
  const arr = statusRotasIg.get(shortcode) || []; arr.push(`${rota}:${ok ? 'ok' : motivo}`); statusRotasIg.set(shortcode, arr.slice(-8));
}
function rotaEmBackoff(rota: RotaIg): boolean {
  const b = backoffIg.get(rota);
  return Boolean(b && Date.now() < b.ate);
}
function registrarFalhaRota(rota: RotaIg, status: number) {
  if (![401, 403, 429].includes(status)) return;
  const falhas = (backoffIg.get(rota)?.falhas || 0) + 1;
  const espera = Math.min(15 * 60_000, 30_000 * 2 ** (falhas - 1));
  backoffIg.set(rota, { ate: Date.now() + espera, falhas });
}
function desescaparIg(s: string): string {
  return s.replace(/\\\//g, '/').replace(/\\u0026/gi, '&').replace(/&amp;/g, '&')
    .replace(/\\u0025/gi, '%').replace(/\\u003c/gi, '<').replace(/\\u003e/gi, '>');
}
function campoTextoIg(html: string, re: RegExp): string {
  const m = html.match(re);
  if (!m) return '';
  try { return limparTextoInstagram(JSON.parse(`"${m[1]}"`)); }
  catch { return limparTextoInstagram(desescaparIg(m[1])); }
}
type MetaIg = { titulo?: string; autor?: string; capa?: string; musica?: string; musicaAudioId?: string; mediaPk?: string };
function metaDaPaginaIg(html: string): MetaIg {
  const tituloOg = metaInstagram(html, 'og:title');
  const autorOg = tituloOg.match(/^(.+?) on Instagram:/)?.[1]?.trim();
  const musicaTitulo = campoTextoIg(html, /"music_asset_info":\{[^}]*"title":"((?:[^"\\]|\\.)*)"/)
    || campoTextoIg(html, /"clips_music_attribution_info":\{[^}]*"song_name":"((?:[^"\\]|\\.)*)"/)
    || campoTextoIg(html, /"music_info":\{[^}]*"title":"((?:[^"\\]|\\.)*)"/);
  const musicaArtista = campoTextoIg(html, /"music_asset_info":\{[^}]*"display_artist":"((?:[^"\\]|\\.)*)"/)
    || campoTextoIg(html, /"clips_music_attribution_info":\{[^}]*"artist_name":"((?:[^"\\]|\\.)*)"/)
    || campoTextoIg(html, /"music_info":\{[^}]*"display_artist":"((?:[^"\\]|\\.)*)"/);
  const musicaAudioId = html.match(/"(?:audio_asset_id|audio_cluster_id|music_canonical_id)":"(\d{5,25})"/)?.[1];
  const username = campoTextoIg(html, /"owner":\{[^}]*"username":"((?:[^"\\]|\\.)*)"/)
    || campoTextoIg(html, /"user":\{[^}]*"username":"((?:[^"\\]|\\.)*)"/);
  return {
    titulo: campoTextoIg(html, /"caption":\{"text":"((?:[^"\\]|\\.)*)"/).split('\n')[0].slice(0, 120) || undefined,
    autor: username ? `@${username}` : (autorOg || undefined),
    capa: urlCdnInstagram(metaInstagram(html, 'og:image')) || undefined,
    musica: musicaTitulo ? (musicaArtista ? `${musicaTitulo} — ${musicaArtista}` : musicaTitulo) : undefined,
    musicaAudioId,
    mediaPk: html.match(/"media_id":"(\d+)"/)?.[1] || html.match(/"pk":"(\d{10,})"/)?.[1],
  };
}
async function montarVideoIg(url: string, shortcode: string, versoes: any[], meta: MetaIg, rota: RotaIg): Promise<ExtractedMedia | null> {
  const candidatas = versoes
    .map((v: any) => ({ url: urlCdnInstagram(desescaparIg(String(v?.url || ''))), w: Number(v?.width || 0), h: Number(v?.height || 0) }))
    .filter((v: any) => v.url && urlVideoPossivel(v.url))
    .sort((a: any, b: any) => (b.w * b.h) - (a.w * a.h));
  if (!candidatas.length) { logRotaIg(rota, shortcode, false, 'sem video_versions utilizavel'); return null; }
  for (const c of candidatas) {
    if (!(await videoRealConfirmado(c.url))) continue;
    const sonda = await sondarMp4(c.url).catch(() => null);
    if (sonda && !sonda.temVideo) continue;
    logRotaIg(rota, shortcode, true, `video ${sonda?.width || c.w}x${sonda?.height || c.h} audio=${sonda?.temAudio ? 'sim' : 'nao-confirmado'}`);
    return {
      id: shortcode, title: meta.titulo || 'Instagram Reel', author: meta.autor || 'Instagram Creator',
      duration: Math.round(sonda?.duration || 0), thumbnail: meta.capa || '',
      platform: 'instagram', platformLabel: 'Instagram',
      directVideoUrl: c.url, mediaType: 'video',
      qualities: candidatas.map((v: any) => ({ quality: v.h ? `${v.h}p` : 'original', label: 'Original', url: v.url, format: 'MP4' })),
      width: sonda?.width || c.w || undefined, height: sonda?.height || c.h || undefined,
      hasAudio: sonda ? sonda.temAudio : undefined,
      audioBitrateKbps: sonda?.audioBitrateKbps, audioMelhorBitrateKbps: sonda?.audioBitrateKbps,
      videoBitrateKbps: sonda?.videoBitrateKbps, musica: meta.musica, musicaAudioId: meta.musicaAudioId, sourceUrl: url,
    };
  }
  logRotaIg(rota, shortcode, false, 'candidatos nao confirmaram video real');
  return null;
}
// Página pública cacheada 60s: rotas a/c/d compartilham tokens/meta.
const cachePaginaIg = new Map<string, { exp: number; html: string; status: number }>();
async function paginaPublicaIg(shortcode: string, tipo: string): Promise<{ html: string; status: number }> {
  const hit = cachePaginaIg.get(shortcode);
  if (hit && hit.exp > Date.now()) return hit;
  const res = await fetch(`https://www.instagram.com/${tipo}/${encodeURIComponent(shortcode)}/`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', Accept: 'text/html', 'Accept-Language': 'pt-BR,pt;q=0.9' },
    signal: AbortSignal.timeout(12000),
  });
  const html = (await res.text()).slice(0, 4_000_000);
  const valor = { exp: Date.now() + 60_000, html, status: res.status };
  cachePaginaIg.set(shortcode, valor);
  return valor;
}
export async function tryInstagramPolarisHtml(url: string, shortcode: string): Promise<{ media: ExtractedMedia | null; meta: MetaIg }> {
  const rota: RotaIg = 'polaris-html';
  if (rotaEmBackoff(rota)) { logRotaIg(rota, shortcode, false, 'backoff'); return { media: null, meta: {} }; }
  try {
    const tipo = /\/reels?\//i.test(url) ? 'reel' : 'p';
    const { html, status } = await paginaPublicaIg(shortcode, tipo);
    if (status !== 200) { registrarFalhaRota(rota, status); logRotaIg(rota, shortcode, false, `http ${status}`); return { media: null, meta: {} }; }
    const meta = metaDaPaginaIg(html);
    const limpo = desescaparIg(html);
    const bloco = limpo.match(/"video_versions":(\[[\s\S]*?\])\s*,\s*"/);
    if (!bloco) {
      logRotaIg(rota, shortcode, false, limpo.includes('dash_manifest') ? 'so dash_manifest, sem progressivo' : 'sem video_versions (login wall ou foto)');
      return { media: null, meta };
    }
    let versoes: any[] = [];
    try { versoes = JSON.parse(bloco[1]); } catch { logRotaIg(rota, shortcode, false, 'video_versions json invalido'); return { media: null, meta }; }
    return { media: await montarVideoIg(url, shortcode, versoes, meta, rota), meta };
  } catch (e: any) { logRotaIg(rota, shortcode, false, `erro ${e?.name || 'fetch'}`); return { media: null, meta: {} }; }
}
export async function tryInstagramPolarisApi(url: string, shortcode: string, meta: MetaIg): Promise<ExtractedMedia | null> {
  const rota: RotaIg = 'polaris-api';
  if (rotaEmBackoff(rota)) { logRotaIg(rota, shortcode, false, 'backoff'); return null; }
  try {
    const tipo = /\/reels?\//i.test(url) ? 'reel' : 'p';
    const { html } = await paginaPublicaIg(shortcode, tipo).catch(() => ({ html: '', status: 0 }));
    const appId = html.match(/"appId":(\d+)/)?.[1] || '936619743392459';
    const lsd = html.match(/"lsd":"([^"]+)"/)?.[1] || '';
    const pk = meta.mediaPk || metaDaPaginaIg(html).mediaPk;
    if (!pk) { logRotaIg(rota, shortcode, false, 'sem media pk na pagina publica'); return null; }
    const res = await fetch(`https://www.instagram.com/api/v1/media/${pk}/info/`, {
      headers: { 'x-ig-app-id': appId, ...(lsd ? { 'x-fb-lsd': lsd } : {}), 'User-Agent': UA_SIMPLES_INSTAGRAM, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) { registrarFalhaRota(rota, res.status); logRotaIg(rota, shortcode, false, `http ${res.status} (require_login provavel)`); return null; }
    const dados: any = await res.json().catch(() => null);
    const item = dados?.items?.[0];
    if (!item?.video_versions?.length) { logRotaIg(rota, shortcode, false, 'resposta sem video_versions'); return null; }
    return montarVideoIg(url, shortcode, item.video_versions, {
      ...meta, autor: item.user?.username ? `@${item.user.username}` : meta.autor,
      capa: meta.capa || urlCdnInstagram(item.image_versions2?.candidates?.[0]?.url) || undefined,
    }, rota);
  } catch (e: any) { logRotaIg(rota, shortcode, false, `erro ${e?.name || 'fetch'}`); return null; }
}
export async function metaOembedIg(url: string, shortcode: string): Promise<MetaIg> {
  const rota: RotaIg = 'oembed';
  if (rotaEmBackoff(rota)) { logRotaIg(rota, shortcode, false, 'backoff'); return {}; }
  try {
    const canonica = `https://www.instagram.com/reel/${shortcode}/`;
    const res = await fetch(`https://www.instagram.com/api/v1/oembed/?url=${encodeURIComponent(canonica)}`, {
      headers: { 'User-Agent': UA_SIMPLES_INSTAGRAM, Accept: 'application/json' }, signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) { registrarFalhaRota(rota, res.status); logRotaIg(rota, shortcode, false, `http ${res.status}`); return {}; }
    const d: any = await res.json().catch(() => null);
    if (!d) { logRotaIg(rota, shortcode, false, 'json invalido'); return {}; }
    logRotaIg(rota, shortcode, true, 'metadados titulo/autor/capa');
    return {
      titulo: limparTextoInstagram(String(d.title || '')).split('\n')[0].slice(0, 120) || undefined,
      autor: d.author_name ? `@${d.author_name}` : undefined,
      capa: urlCdnInstagram(d.thumbnail_url) || undefined,
      mediaPk: String(d.media_id || '').split('_')[0] || undefined,
    };
  } catch (e: any) { logRotaIg(rota, shortcode, false, `erro ${e?.name || 'fetch'}`); return {}; }
}

export async function tryInstagram(url: string): Promise<ExtractedMedia | null> {
  const audio = await tryInstagramAudio(url);
  if (audio) return audio;
  // Rota de áudio em host fora da allowlist (domínio disfarçado) não
  // pode seguir pro extrator de post com shortcode "audio".
  if (ehRotaAudioInstagram(url)) return null;
  const match = url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([^/?#&]+)/i);
  const shortcode = match ? match[1] : '';
  const cacheHit = shortcode ? cacheIg.get(shortcode) : undefined;
  if (cacheHit && cacheHit.exp > Date.now()) return cacheHit.valor;
  const guardarCache = (m: ExtractedMedia) => { if (shortcode && m.directVideoUrl) cacheIg.set(shortcode, { exp: Date.now() + 5 * 60_000, valor: m }); return m; };
  // Quarteto sem conta: a) Polaris HTML, b) embed, c) Polaris API,
  // d) oEmbed (meta). Só depois as probes antigas.
  const polaris = await tryInstagramPolarisHtml(url, shortcode);
  if (polaris.media) return guardarCache(polaris.media);
  const embed = await tryInstagramEmbed(url, shortcode);
  if (embed) return guardarCache(embed);
  let metaIg: MetaIg = polaris.meta;
  if (!metaIg.titulo || !metaIg.capa || !metaIg.mediaPk) metaIg = { ...await metaOembedIg(url, shortcode), ...Object.fromEntries(Object.entries(metaIg).filter(([, v]) => v)) };
  const viaApi = await tryInstagramPolarisApi(url, shortcode, metaIg);
  if (viaApi) return guardarCache(viaApi);

  // Post só de foto: as probes que enxergam a imagem guardam a candidata
  // aqui. Se nenhuma probe achar vídeo de verdade, devolvemos a foto como
  // foto (mediaType 'image') em vez de cair no embed ou fingir MP4.
  // audioUrl só é preenchido se alguma probe entregar a música da
  // publicação — hoje nenhuma entrega (testado dez/2026), então a UI
  // avisa com honestidade quando vier vazio.
  let photoCandidate: { imageUrl: string; title?: string; author?: string; audioUrl?: string } | null = metaIg.capa ? { imageUrl: metaIg.capa, title: metaIg.titulo, author: metaIg.autor } : null;
  const pickAudio = (list: any[]): string | undefined =>
    list.find((m: any) => m?.url && (m.type === 'audio' || m.type === 'music' || /\.(mp3|m4a|aac|ogg)(\?|$)/i.test(m.url)))?.url;
  const ehReel = /instagram\.com\/(?:reel|reels|tv)\//i.test(url);
  const photoResult = (): ExtractedMedia => ({
    id: shortcode || Date.now().toString(),
    title: photoCandidate?.title || (ehReel ? 'Instagram Reel — só capa' : 'Instagram Foto'),
    author: photoCandidate?.author || 'Instagram Creator',
    duration: 0,
    thumbnail: photoCandidate?.imageUrl || '',
    platform: 'instagram',
    platformLabel: 'Instagram',
    directVideoUrl: '',
    mediaType: 'image',
    imageUrl: photoCandidate?.imageUrl || '',
    audioUrl: photoCandidate?.audioUrl,
    qualities: [],
    sourceUrl: url,
    somenteCapa: ehReel || undefined,
    musica: metaIg.musica,
    musicaAudioId: metaIg.musicaAudioId,
    rotasIg: statusRotasIg.get(shortcode),
    somenteCapaDefinitiva: ehReel || undefined,
    format: 'JPG',
    hasAudio: false,
    note: ehReel
      ? 'Só a capa disponível: o Instagram não entregou o vídeo deste reel sem login. Baixe a capa em JPG — sem fingir que é vídeo.'
      : photoCandidate?.audioUrl
      ? 'Publicação de foto com música: baixe só a foto ou construa um vídeo dela com a música da publicação, no tempo que você escolher.'
      : 'Publicação de foto: baixe só a foto ou construa um vídeo dela no tempo que você escolher. A música da publicação não veio junto (o Instagram não entrega o áudio da foto sem login), então o vídeo é montado sem som.'
  });

  // Probes 1-3 em PARALELO (antes sequenciais: ultra 10s + snapsave 12s
  // + cobalt 6s somavam no pior caso). Primeiro vídeo válido vence;
  // foto só é devolvida depois que as três responderem sem vídeo.
  // 1. Probe ultra-igdl (sessão via env se configurada)
  const probeUltra = async (): Promise<ExtractedMedia | null> => { try {
    const ultra = await import('ultra-igdl');
    const client = new (ultra.ultraigdl || (ultra as any).default || ultra)({
      sessionId: process.env.INSTAGRAM_SESSION_ID || undefined,
      cookies: process.env.INSTAGRAM_COOKIES || undefined
    });
    const result = (await Promise.race([
      client.download(url),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 10000))
    ])) as any;
    if (result && Array.isArray(result.media) && result.media.length > 0) {
      const audioUrl = pickAudio(result.media) || result.audio?.url || result.music?.url || undefined;
      const topMedia = result.media.find((m: any) => m.type === 'video' && urlVideoPossivel(m.url));
      const capaUltra = result.thumbnail || result.media.find((m: any) => m.thumbnail)?.thumbnail;
      if (!topMedia && capaUltra && !photoCandidate) photoCandidate = { imageUrl: capaUltra, title: result.caption || undefined, author: result.owner?.username ? `@${result.owner.username}` : undefined, audioUrl };
      if (topMedia && topMedia.url) {
        return {
          id: shortcode || Date.now().toString(),
          title: result.caption || 'Instagram Reel',
          author: result.owner?.username ? `@${result.owner.username}` : 'Instagram Creator',
          duration: 0,
          thumbnail: topMedia.thumbnail || result.thumbnail || '',
          platform: 'instagram',
          platformLabel: 'Instagram',
          directVideoUrl: topMedia.url,
          mediaType: 'video',
          audioUrl,
          qualities: [{ quality: 'original', label: 'Instagram (MP4)', url: topMedia.url }],
          sourceUrl: url
        };
      }
      const image = result.media.find((m: any) => m.type === 'image' && m.url);
      if (image?.url) {
        photoCandidate = {
          imageUrl: image.url,
          title: result.caption || undefined,
          author: result.owner?.username ? `@${result.owner.username}` : undefined,
          audioUrl
        };
      }
    }
  } catch {}
  return null;
  };

  // 2. Probe snapsave-media-downloader
  const probeSnap = async (): Promise<ExtractedMedia | null> => { try {
    const snap = await import('snapsave-media-downloader');
    const snapsaveFn = snap.snapsave || (snap as any).default;
    if (typeof snapsaveFn === 'function') {
      const snapRes = (await Promise.race([
        snapsaveFn(url, { retry: 1, retryDelay: 500 }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 12000))
      ])) as any;
      if (snapRes && snapRes.success && snapRes.data?.media && Array.isArray(snapRes.data.media)) {
        const audioUrl = pickAudio(snapRes.data.media) || snapRes.data.audio?.url || snapRes.data.music?.url || undefined;
        const video = snapRes.data.media.find((m: any) => m.type === 'video' && urlVideoPossivel(m.url));
        const capaSnap = snapRes.data.preview || snapRes.data.media.find((m: any) => m.thumbnail)?.thumbnail || snapRes.data.media.find((m: any) => m.type === 'image' && m.url)?.url;
        if (!video && capaSnap && !photoCandidate) photoCandidate = { imageUrl: capaSnap, title: snapRes.data.description || undefined, audioUrl };
        if (video && video.url) {
          return {
            id: shortcode || Date.now().toString(),
            title: snapRes.data.description || 'Instagram Vídeo',
            author: 'Instagram Creator',
            duration: 0,
            thumbnail: video.thumbnail || snapRes.data.preview || '',
            platform: 'instagram',
            platformLabel: 'Instagram',
            directVideoUrl: video.url,
            mediaType: 'video',
            audioUrl,
            qualities: [{ quality: 'original', label: 'Instagram (MP4)', url: video.url }],
            sourceUrl: url
          };
        }
        // Sem vídeo e com imagem: é post de foto. A URL /thumb do snapsave
        // é a própria foto (JPEG), não miniatura de vídeo.
        const image = snapRes.data.media.find((m: any) => m.type === 'image' && m.url);
        if (image?.url && !photoCandidate) {
          photoCandidate = {
            imageUrl: image.url,
            title: snapRes.data.description || undefined,
            audioUrl
          };
        } else if (photoCandidate && audioUrl && !photoCandidate.audioUrl) {
          photoCandidate.audioUrl = audioUrl;
        }
      }
    }
  } catch {}
  return null;
  };

  // 3. Probe Cobalt
  const probeCobalt = async (): Promise<ExtractedMedia | null> => {
    const cobalt = await tryCobalt(url).catch(() => null);
    return cobalt && cobalt.directVideoUrl ? cobalt : null;
  };

  {
    type Marcada = Promise<{ self: Marcada; r: ExtractedMedia | null }>;
    const marcar = (p: Promise<ExtractedMedia | null>): Marcada => {
      const m: Marcada = p.then((r) => ({ self: m, r }));
      return m;
    };
    const pendentes = new Set([marcar(probeUltra()), marcar(probeSnap()), marcar(probeCobalt())]);
    // Não é mais "primeiro que responder vence": sonda o áudio de cada
    // candidato e só sai cedo se já vier bom (>=96 kbps). Senão espera
    // as outras probes e escolhe o melhor par vídeo+áudio.
    let melhor: { r: ExtractedMedia; pontos: number } | null = null;
    while (pendentes.size > 0) {
      const { self, r } = await Promise.race(pendentes);
      pendentes.delete(self);
      if (r && r.directVideoUrl) {
        if (!(await videoRealConfirmado(r.directVideoUrl))) {
          if (r.thumbnail && !photoCandidate) photoCandidate = { imageUrl: r.thumbnail, title: r.title, author: r.author };
          continue;
        }
        const sonda = await sondarMp4(r.directVideoUrl).catch(() => null);
        if (sonda) {
          r.width = sonda.width; r.height = sonda.height;
          r.audioBitrateKbps = sonda.audioBitrateKbps;
          r.hasAudio = sonda.temAudio;
          if (sonda.height && r.qualities[0]) r.qualities[0].quality = `${sonda.height}p`;
          if (sonda.videoBitrateKbps) r.videoBitrateKbps = sonda.videoBitrateKbps;
        }
        if ((r.audioBitrateKbps || 0) >= 96) return r;
        const pontos = pontuarCandidato(sonda, r.filesize || 0);
        if (!melhor || pontos > melhor.pontos) melhor = { r, pontos };
      }
    }
    if (melhor) return melhor.r;
  }

  // Achou foto e nenhuma probe achou vídeo: é post de foto. Devolve a
  // foto agora — as probes seguintes (btch/url-direct) não distinguem
  // tipo e já entregaram o JPEG da foto disfarçado de MP4.
  if (photoCandidate) return photoResult();

  // 4. Probe btch-downloader with safe timeout
  try {
    const { igdl } = await import('btch-downloader');
    const igPromise = igdl(url);
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000));
    const res = (await Promise.race([igPromise, timeoutPromise])) as any;

    if (res && res.status && Array.isArray(res.result) && res.result.length > 0) {
      const seenUrls = new Set<string>();
      const validMedia = res.result.filter((r: any) => {
        if (!r.url || !(r.url.startsWith('http://') || r.url.startsWith('https://'))) return false;
        if (/\.mp3(\?|$)/i.test(r.url)) return false;
        if (!urlVideoPossivel(r.url)) { if (!photoCandidate) photoCandidate = { imageUrl: r.url }; return false; }
        if (seenUrls.has(r.url)) return false;
        seenUrls.add(r.url);
        return true;
      });
      if (validMedia.length > 0) {
        // Maior arquivo = maior qualidade (todas com áudio no btch).
        // Ordena por tamanho real via HEAD pra baixar a melhor, não a primeira.
        // Sondagem paralela com concorrência 3 (não martelar o CDN)
        const candidatos = validMedia.slice(0, 6);
        const sized: { m: any; bytes: number; audioScore: number; sonda: SondaMp4 | null }[] = [];
        for (let i = 0; i < candidatos.length; i += 3) {
          const lote = await Promise.all(candidatos.slice(i, i + 3).map(async (m: any) => {
            const [bytes, sonda] = await Promise.all([
              fetch(m.url, { method: 'HEAD', signal: AbortSignal.timeout(2500) })
                .then((h) => Number(h.headers.get('content-length') || 0)).catch(() => 0),
              sondarMp4(m.url)
            ]);
            const audioScore = pontuarCandidato(sonda, bytes);
            return { m, bytes, audioScore, sonda };
          }));
          sized.push(...lote);
        }
        const reais = [] as typeof sized;
        for (const x of sized) { if (await videoRealConfirmado(x.m.url)) reais.push(x); else if (!photoCandidate && x.m.thumbnail) photoCandidate = { imageUrl: x.m.thumbnail }; }
        sized.length = 0; sized.push(...reais);
        if (sized.length === 0) throw new Error('sem video real');
        const semVeto = sized.some((x) => (x.sonda?.audioBitrateKbps || 0) >= 64)
          ? sized.filter((x) => (x.sonda?.audioBitrateKbps || 0) >= 64 || !x.sonda?.audioBitrateKbps)
          : sized;
        semVeto.sort((a, b) => (b.audioScore - a.audioScore) || (b.bytes - a.bytes));
        sized.length = 0; sized.push(...semVeto);
        const ordered = sized.map((s) => s.m);
        const top = ordered[0];
        const qualities: MediaQuality[] = sized.map((s, idx) => ({
          quality: s.sonda?.height ? `${s.sonda.height}p` : `item_${idx + 1}`,
          label: `Mídia ${idx + 1} (Alta Definição)`,
          url: s.m.url,
          audioBitrateKbps: s.sonda?.audioBitrateKbps
        }));

        return {
          id: shortcode || Date.now().toString(),
          title: 'Instagram Vídeo',
          author: 'Instagram Creator',
          duration: 0,
          thumbnail: top.thumbnail || '',
          platform: 'instagram',
          platformLabel: 'Instagram',
          directVideoUrl: top.url,
          mediaType: 'video',
          audioUrl: pickAudio(validMedia),
          width: sized[0]?.sonda?.width,
          height: sized[0]?.sonda?.height,
          audioBitrateKbps: sized[0]?.sonda?.audioBitrateKbps,
          qualities,
          sourceUrl: url
        };
      }
    }
  } catch {}

  // 5. Probe instagram-url-direct (já era dependência, mas não era usado)
  try {
    const mod = await import('instagram-url-direct');
    const fn = (mod as any).instagramGetUrl || (mod as any).default;
    if (typeof fn === 'function') {
      const res = await Promise.race([
        fn(url),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000))
      ]) as any;
      const list = res?.url_list || res?.media_details?.map((m: any) => m.url).filter(Boolean) || [];
      const videoUrl = list.find((u: string) => /\.mp4(\?|$)/i.test(u) && urlVideoPossivel(u));
      const audioUrl = list.find((u: string) => /\.(mp3|m4a|aac|ogg)(\?|$)/i.test(u));
      if (videoUrl && await videoRealConfirmado(videoUrl)) {
        const sonda = await sondarMp4(videoUrl).catch(() => null);
        return {
          id: shortcode || Date.now().toString(),
          title: 'Instagram Vídeo',
          author: 'Instagram Creator',
          duration: sonda?.duration ? Math.round(sonda.duration) : 0,
          thumbnail: `https://instagram.com/p/${shortcode}/media/?size=l`,
          platform: 'instagram',
          platformLabel: 'Instagram',
          directVideoUrl: videoUrl,
          mediaType: 'video',
          audioUrl,
          width: sonda?.width, height: sonda?.height, videoBitrateKbps: sonda?.videoBitrateKbps,
          qualities: [{ quality: sonda?.height ? `${sonda.height}p` : 'original', label: 'Instagram (MP4)', url: videoUrl }],
          sourceUrl: url
        };
      }
      const imageUrl = list.find((u: string) => /\.(jpe?g|png|webp)(\?|$)/i.test(u));
      if (imageUrl && !photoCandidate) {
        photoCandidate = { imageUrl, audioUrl };
      }
    }
  } catch {}

  // 6. Segunda leitura do embed (a primeira via, tryInstagramEmbed, já
  // rodou antes das probes; esta cobre o post que só expõe o arquivo
  // na forma /reel/ quando o link colado era /p/, e vice-versa).
  // Mesmo UA simples + parser contextJSON da via principal.
  if (shortcode) {
    try {
      const res = await fetch(`https://www.instagram.com/reel/${shortcode}/embed/captioned/`, {
        headers: {
          'User-Agent': UA_SIMPLES_INSTAGRAM,
          Accept: 'text/html',
          'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8'
        },
        signal: AbortSignal.timeout(6000)
      });
      if (res.ok) {
        const html = (await res.text()).slice(0, 4_000_000);
        const doEmbed = extrairShortcodeMediaEmbed(html);
        const raw = urlCdnInstagram(doEmbed?.video_url)
          || html.match(/property="og:video" content="([^"]+)"/)?.[1];
        if (raw) {
          const videoUrl = urlCdnInstagram(raw)
            || raw.replace(/\\u0026/g, '&').replace(/\\\//g, '/').replace(/&amp;/g, '&');
          if (await videoRealConfirmado(videoUrl)) {
            const sonda = await sondarMp4(videoUrl).catch(() => null);
            return {
              id: shortcode, title: 'Instagram Vídeo / Reel', author: 'Instagram Creator',
              duration: sonda?.duration ? Math.round(sonda.duration) : 0,
              thumbnail: `https://instagram.com/p/${shortcode}/media/?size=l`,
              platform: 'instagram', platformLabel: 'Instagram', directVideoUrl: videoUrl, mediaType: 'video',
              width: sonda?.width, height: sonda?.height, videoBitrateKbps: sonda?.videoBitrateKbps,
              qualities: [{ quality: sonda?.height ? `${sonda.height}p` : 'original', label: 'Instagram (MP4)', url: videoUrl }],
              sourceUrl: url
            };
          }
          if (!photoCandidate) photoCandidate = { imageUrl: `https://instagram.com/p/${shortcode}/media/?size=l` };
        }
      }
    } catch {}
  }

  // 7. yt-dlp (mesma infraestrutura do YouTube; sem cookies ele também
  // recebe "empty media response" do Instagram hoje, mas funciona se o
  // IP/sessão permitir e cobre posts que as libs não pegam)
  try {
    const bin = await resolveYtDlpPath();
    if (bin) {
      const { stdout } = await execFileAsync(bin, ['--no-warnings', '-g', '-f', 'best[ext=mp4]/best', url], { timeout: 15000 });
      const videoUrl = stdout.split('\n').map((l) => l.trim()).find((l) => l.startsWith('http'));
      if (videoUrl && await videoRealConfirmado(videoUrl)) {
        return {
          id: shortcode || Date.now().toString(),
          title: 'Instagram Vídeo',
          author: 'Instagram Creator',
          duration: 0,
          thumbnail: `https://instagram.com/p/${shortcode}/media/?size=l`,
          platform: 'instagram',
          platformLabel: 'Instagram',
          directVideoUrl: videoUrl,
          qualities: [{ quality: 'original', label: 'Instagram (MP4)', url: videoUrl }],
          sourceUrl: url
        };
      }
    }
  } catch {}

  // Foto encontrada em alguma probe e nenhum vídeo: devolve a foto.
  if (photoCandidate) return photoResult();

  if (photoCandidate) return photoResult();
  // 8. Embed player with resilient playback and direct app link
  if (shortcode) {
    // Sem vídeo real e sem capa de probe: a capa pública do post ainda
    // baixa como JPG honesto (nunca como MP4).
    photoCandidate = { imageUrl: `https://instagram.com/p/${shortcode}/media/?size=l` };
    return photoResult();
    const embedUrl = `https://www.instagram.com/reel/${shortcode}/embed/captioned/`;
    return {
      id: shortcode,
      title: 'Instagram Vídeo / Reel',
      author: 'Instagram Creator',
      duration: 0,
      thumbnail: `https://instagram.com/p/${shortcode}/media/?size=l`,
      platform: 'instagram',
      platformLabel: 'Instagram',
      directVideoUrl: '',
      embedUrl,
      botChallenge: true,
      qualities: [],
      sourceUrl: url,
      note: 'O Instagram restringe o download direto desta publicação pública sem login. Você pode assistir com qualidade total pelo player integrado ou abrir na plataforma.'
    };
  }

  return null;
}

// 2.2 Dedicated Reddit Extractor
// O .json anônimo do post passou a responder 403 pra rede de datacenter
// (medido 30/12/2026, www/old/api.reddit.com), então ele é só a primeira
// tentativa. A via que funciona sem login é a página pública de embed
// (embed.reddit.com), que expõe os MP4 "packaged-media" já com áudio em
// cada resolução; sem packaged, o manifesto DASH público do v.redd.it
// entrega vídeo e áudio separados e o remux do servidor junta os dois.
// Nunca entregar só o fallback_url: ele é a trilha de vídeo muda.
const UA_NAVEGADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function desescaparHtml(t: string): string {
  return t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\\\//g, '/');
}

async function audioRedditSeparado(baseVideo: string): Promise<string> {
  // Nomes conhecidos da trilha de áudio ao lado do vídeo no v.redd.it.
  for (const nome of ['CMAF_AUDIO_128.mp4', 'DASH_AUDIO_128.mp4', 'DASH_audio.mp4', 'audio']) {
    const candidata = `${baseVideo}/${nome}`;
    if (await urlEntregaViva(candidata)) return candidata;
  }
  return '';
}

export async function tryReddit(url: string): Promise<ExtractedMedia | null> {
  const limpa = url.split('?')[0].replace(/\/+$/, '');
  // Link direto do arquivo (v.redd.it/<id>): manifesto resolve sozinho.
  const direto = limpa.match(/v\.redd\.it\/([A-Za-z0-9]+)/);
  if (direto) {
    const viaDash = await redditViaDash(direto[1], url, 'Reddit Video', 'Reddit', '');
    if (viaDash) return viaDash;
  }

  // 1) JSON público do post (funciona em rede residencial; 403 no resto).
  try {
    const res = await fetch(`${limpa}.json?raw_json=1`, {
      headers: { 'User-Agent': UA_NAVEGADOR },
      signal: AbortSignal.timeout(6000)
    });
    if (res.ok) {
      const data = (await res.json()) as any;
      let post = data?.[0]?.data?.children?.[0]?.data;
      // Crosspost: a mídia mora no post pai.
      if (post?.crosspost_parent_list?.[0]) post = post.crosspost_parent_list[0];
      const redditVideo = (post?.secure_media || post?.media)?.reddit_video;
      if (post && redditVideo?.fallback_url) {
        const videoUrl = String(redditVideo.fallback_url).replace(/&amp;/g, '&');
        const height = redditVideo.height || 720;
        const base = videoUrl.split('?')[0].replace(/\/[^/]+$/, '');
        const audioUrl = redditVideo.has_audio ? await audioRedditSeparado(base) : '';
        return {
          id: post.id || Date.now().toString(),
          title: post.title || 'Reddit Video',
          author: post.author ? `u/${post.author}` : 'Reddit',
          duration: redditVideo.duration || 0,
          thumbnail: post.thumbnail?.startsWith('http') ? post.thumbnail : '',
          platform: 'reddit',
          platformLabel: 'Reddit',
          directVideoUrl: videoUrl,
          audioUrl: audioUrl || undefined,
          precisaMuxAudio: Boolean(audioUrl),
          hasAudio: Boolean(audioUrl),
          width: redditVideo.width || undefined,
          height,
          qualities: [
            { quality: `${height}p`, label: `Reddit ${height}p${audioUrl ? ' (áudio no download)' : ''}`, url: videoUrl }
          ],
          sourceUrl: url
        };
      }
    }
  } catch {}

  // 2) Página pública de embed: packaged-media com áudio, sem login.
  try {
    const partes = limpa.match(/reddit\.com\/(r\/[^/]+\/comments\/[A-Za-z0-9]+(?:\/[^/]*)?)/);
    const embedUrl = partes
      ? `https://embed.reddit.com/${partes[1]}/?embed=true`
      : `https://embed.reddit.com${new URL(limpa).pathname}?embed=true`;
    const res = await fetch(embedUrl, {
      headers: { 'User-Agent': UA_NAVEGADOR },
      signal: AbortSignal.timeout(8000)
    });
    if (res.ok) {
      const html = desescaparHtml(await res.text());
      const packaged = [...new Set(
        [...html.matchAll(/https:\/\/packaged-media\.redd\.it\/[^\s"'<>]+/g)].map((m) => m[0])
      )];
      const tituloSlug = limpa.split('/').filter(Boolean).pop() || '';
      const titulo = html.match(/"post_title"[^}]*?"title":"([^"]+)"/)?.[1]
        || tituloSlug.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
        || 'Reddit Video';
      const sub = limpa.match(/reddit\.com\/r\/([^/]+)/)?.[1];
      const capa = html.match(/https:\/\/(?:external-preview|preview)\.redd\.it\/[^\s"'<>]+/)?.[0] || '';
      if (packaged.length > 0) {
        const qualities = packaged.map((u) => {
          const h = Number(u.match(/res_(\d+)p/)?.[1] || 0);
          return { quality: h ? `${h}p` : 'hd', label: `Reddit ${h ? `${h}p` : 'HD'} (com áudio)`, url: u, altura: h };
        }).sort((a, b) => b.altura - a.altura)
          .map(({ altura, ...q }) => q);
        if (await urlEntregaViva(qualities[0].url)) {
          return {
            id: limpa.match(/comments\/([A-Za-z0-9]+)/)?.[1] || Date.now().toString(),
            title: titulo,
            author: sub ? `r/${sub}` : 'Reddit',
            duration: 0,
            thumbnail: capa,
            platform: 'reddit',
            platformLabel: 'Reddit',
            directVideoUrl: qualities[0].url,
            hasAudio: true,
            qualities,
            sourceUrl: url
          };
        }
      }
      // 3) Sem packaged: manifesto DASH público + remux com o áudio.
      const idVideo = html.match(/v\.redd\.it\/([A-Za-z0-9]+)/)?.[1];
      if (idVideo) {
        const viaDash = await redditViaDash(idVideo, url, titulo, sub ? `r/${sub}` : 'Reddit', capa);
        if (viaDash) return viaDash;
      }
    }
  } catch {}
  return null;
}

async function redditViaDash(
  idVideo: string, sourceUrl: string, title: string, author: string, thumbnail: string
): Promise<ExtractedMedia | null> {
  try {
    const base = `https://v.redd.it/${idVideo}`;
    const res = await fetch(`${base}/DASHPlaylist.mpd`, {
      headers: { 'User-Agent': UA_NAVEGADOR },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return null;
    const mpd = await res.text();
    const dur = mpd.match(/mediaPresentationDuration="PT([\d.]+)S"/)?.[1];
    const videos: { quality: string; label: string; url: string; altura: number; largura: number }[] = [];
    let audioUrl = '';
    for (const bloco of mpd.matchAll(/<Representation([^>]*)>([\s\S]*?)<\/Representation>/g)) {
      const attrs = bloco[1];
      const arquivo = bloco[2].match(/<BaseURL>([^<]+)<\/BaseURL>/)?.[1]?.trim();
      if (!arquivo) continue;
      // BaseURL é o nome exato do arquivo (DASH_720, sem .mp4: com a
      // extensão o CDN responde 403 — medido 30/12/2026).
      const arquivoUrl = arquivo.startsWith('http') ? arquivo : `${base}/${arquivo}`;
      if (/mimeType="audio/.test(attrs)) { audioUrl = arquivoUrl; continue; }
      const altura = Number(attrs.match(/height="(\d+)"/)?.[1] || 0);
      const largura = Number(attrs.match(/width="(\d+)"/)?.[1] || 0);
      if (altura) videos.push({
        quality: `${altura}p`,
        label: `Reddit ${altura}p`,
        url: arquivoUrl, altura, largura
      });
    }
    if (videos.length === 0) return null;
    videos.sort((a, b) => b.altura - a.altura);
    const qualities = videos.map((v) => ({
      quality: v.quality,
      label: `Reddit ${v.quality}${audioUrl ? ' (áudio no download principal)' : ''}`,
      url: v.url
    }));
    return {
      id: idVideo,
      title,
      author,
      duration: dur ? Math.round(Number(dur)) : 0,
      thumbnail,
      platform: 'reddit',
      platformLabel: 'Reddit',
      directVideoUrl: videos[0].url,
      audioUrl: audioUrl || undefined,
      precisaMuxAudio: Boolean(audioUrl),
      hasAudio: Boolean(audioUrl),
      width: videos[0].largura || undefined,
      height: videos[0].altura,
      qualities,
      sourceUrl
    };
  } catch {
    return null;
  }
}

// 2.3 Dedicated Vimeo Extractor
// O config público do player entrega MP4 progressivo só quando o dono
// permite; vídeo restrito vem com progressive vazio e HLS com DRM
// (SAMPLE-AES/cbcs, medido 30/12/2026 no 76979871) — esse arquivo não
// existe pra baixar sem login, e fingir que existe entregava o HTML do
// player como .mp4. Nesse caso devolve a capa de reserva (título, capa
// e duração reais) e quem chama ainda tenta Cobalt/yt-dlp atrás; se
// ninguém entregar arquivo, a capa rotulada sai — nunca HTML disfarçado.
export async function tryVimeo(url: string): Promise<ExtractedMedia | null> {
  const match = url.match(/vimeo\.com\/(?:channels\/(?:\w+\/)?|groups\/[^/]*\/videos\/|album\/(?:\d+\/)?video\/|video\/|)(\d+)(?:\/([A-Za-z0-9]+))?/);
  if (!match) return null;
  const vimeoId = match[1];
  const hash = match[2] && !/^\d+$/.test(match[2]) ? match[2] : '';
  try {
    const res = await fetch(`https://player.vimeo.com/video/${vimeoId}/config${hash ? `?h=${hash}` : ''}`, {
      headers: { 'User-Agent': UA_NAVEGADOR, Referer: `https://vimeo.com/${vimeoId}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const videoInfo = data?.video;
    if (!videoInfo) return null;
    const capa = videoInfo?.thumbs?.['1280'] || videoInfo?.thumbs?.['640'] || videoInfo?.thumbnail_url || '';
    const base = {
      id: vimeoId,
      title: videoInfo?.title || 'Vimeo Video',
      author: videoInfo?.owner?.name || 'Vimeo',
      duration: videoInfo?.duration || 0,
      thumbnail: capa,
      platform: 'vimeo',
      platformLabel: 'Vimeo',
      width: videoInfo?.width || undefined,
      height: videoInfo?.height || undefined,
      sourceUrl: url
    };
    const files = data?.request?.files?.progressive;
    if (Array.isArray(files) && files.length > 0) {
      const qualities = files
        .filter((f: any) => f?.url && urlVideoPossivel(f.url))
        .map((f: any) => ({
          quality: f.height ? `${f.height}p` : (f.quality || 'hd'),
          label: `Vimeo MP4 (${f.height ? `${f.height}p` : (f.quality || 'HD')})`,
          url: f.url
        }));
      if (qualities.length > 0) {
        const sorted = sortQualitiesDescending(qualities);
        return { ...base, directVideoUrl: sorted[0].url, hasAudio: true, qualities: sorted };
      }
    }
    // Sem progressivo: capa de reserva honesta, sem fingir MP4.
    return {
      ...base,
      directVideoUrl: '',
      mediaType: 'image' as const,
      imageUrl: capa,
      images: capa ? [capa] : [],
      somenteCapa: true,
      hasAudio: false,
      qualities: [],
      note: 'Este vídeo do Vimeo não libera arquivo público pra baixar (só player com DRM). A capa sai rotulada; o vídeo abre no Vimeo.'
    };
  } catch {}
  return null;
}

// 2.4 Pinterest: o pin de vídeo expõe o MP4 na página pública
// (videos/iht/expMp4/..._720w.mp4 e o video_list com HLS). O extrator
// anterior só achava a capa e a rota devolvia a capa na hora, sem nem
// tentar o arquivo (medido 30/12/2026: pin de vídeo virou JPG).
// Candidato só entra depois de responder mídia de verdade no Range.
export async function tryPinterestVideo(url: string): Promise<ExtractedMedia | null> {
  try {
    const pinId = url.match(/\/pin\/(\d+)/)?.[1] || '';
    const pagina = pinId ? `https://www.pinterest.com/pin/${pinId}/` : url;
    const res = await fetch(pagina, {
      headers: { 'User-Agent': UA_NAVEGADOR, 'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8' },
      signal: AbortSignal.timeout(10000),
      redirect: 'follow'
    });
    if (!res.ok) return null;
    const html = desescaparHtml(await res.text());

    const candidatos = new Map<string, number>(); // url -> largura
    for (const m of html.matchAll(/https:\/\/v\d\.pinimg\.com\/videos\/[^\s"'<>]+\.mp4/g)) {
      const largura = Number(m[0].match(/_(\d+)w\.mp4/)?.[1] || 0);
      candidatos.set(m[0], largura);
    }
    // Do HLS do video_list deriva o expMp4 irmão (mesmo hash/caminho).
    for (const m of html.matchAll(/https:\/\/(v\d\.pinimg\.com\/videos\/iht)\/hls\/([0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{2})\/([0-9a-f]+)\.m3u8/g)) {
      const derivada = `https://${m[1]}/expMp4/${m[2]}/${m[3]}_720w.mp4`;
      if (!candidatos.has(derivada)) candidatos.set(derivada, 720);
    }
    if (candidatos.size === 0) return null;

    const ordenados = [...candidatos.entries()].sort((a, b) => b[1] - a[1]);
    const vivos: { quality: string; label: string; url: string }[] = [];
    for (const [candidata, largura] of ordenados.slice(0, 4)) {
      if (await urlEntregaViva(candidata)) {
        vivos.push({
          quality: largura ? `${largura}w` : 'hd',
          label: `Pinterest MP4${largura ? ` (${largura}w)` : ''}`,
          url: candidata
        });
      }
    }
    if (vivos.length === 0) return null;

    // A ordem das chaves do video_list varia entre respostas e a
    // página traz video_list de pins relacionados também: vale o
    // trecho cujo thumbnail/duração batem com o arquivo escolhido.
    const hashArquivo = vivos[0].url.match(/([0-9a-f]{32})/)?.[1] || '';
    let lista: { width: number; height: number; duration: number; thumbnail: string } | null = null;
    for (const m of html.matchAll(/"video_list":/g)) {
      const trecho = html.slice(m.index, m.index + 800);
      const campo = (nome: string) => Number(trecho.match(new RegExp(`"${nome}":(\\d+)`))?.[1] || 0);
      const candidata = {
        width: campo('width'), height: campo('height'), duration: campo('duration'),
        thumbnail: trecho.match(/"thumbnail":"([^"]+)"/)?.[1] || ''
      };
      if (!candidata.duration) continue;
      if (hashArquivo && trecho.includes(hashArquivo)) { lista = candidata; break; }
      if (!lista) lista = candidata;
    }
    const titulo = html.match(/<meta property="og:title" content="([^"]+)"/)?.[1]
      || html.match(/<title>([^<]+)<\/title>/)?.[1]?.replace(/\s*\|\s*Pinterest\s*$/i, '')
      || 'Pinterest Video';
    const capa = lista?.thumbnail || html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] || '';
    return {
      id: pinId || Date.now().toString(),
      title: desescaparHtml(titulo).trim(),
      author: 'Pinterest',
      duration: lista?.duration ? Math.round(lista.duration / 1000) : 0,
      thumbnail: capa,
      platform: 'pinterest',
      platformLabel: 'Pinterest',
      directVideoUrl: vivos[0].url,
      hasAudio: true,
      width: lista?.width || undefined,
      height: lista?.height || undefined,
      qualities: vivos,
      sourceUrl: url
    };
  } catch {}
  return null;
}

// 2.5 Twitch clip: GraphQL público do próprio player web (sem login do
// visitante) devolve os MP4 do clip em cada qualidade. Antes o clip só
// saía via Cobalt; clip apagado caía na capa com o logo da Twitch.
// VOD/live seguem na rede existente (Cobalt/yt-dlp).
export async function tryTwitchClip(url: string): Promise<ExtractedMedia | null> {
  const slug = url.match(/clips\.twitch\.tv\/([A-Za-z0-9_-]+)/)?.[1]
    || url.match(/twitch\.tv\/[^/]+\/clip\/([A-Za-z0-9_-]+)/)?.[1]
    || url.match(/m\.twitch\.tv\/clip\/([A-Za-z0-9_-]+)/)?.[1];
  if (!slug) return null;
  try {
    const res = await fetch('https://gql.twitch.tv/gql', {
      method: 'POST',
      headers: {
        // Client-Id público do player web da Twitch (o mesmo que a
        // página do clip usa sem conta).
        'Client-Id': 'kimne78kx3ncx6brgo4mv6wki5h1ko',
        'Content-Type': 'application/json',
        'User-Agent': UA_NAVEGADOR
      },
      body: JSON.stringify({
        query: 'query($slug:ID!){clip(slug:$slug){title durationSeconds thumbnailURL broadcaster{displayName login} curator{displayName} playbackAccessToken(params:{platform:"web",playerBackend:"mediaplayer",playerType:"site"}){signature value} videoQualities{quality sourceURL frameRate}}}',
        variables: { slug }
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const clip = data?.data?.clip;
    // sourceURL pelada responde 401: o arquivo exige sig+token do
    // playbackAccessToken público (medido 30/12/2026).
    const token = clip?.playbackAccessToken;
    const assinar = (u: string) => token?.signature && token?.value
      ? `${u}${u.includes('?') ? '&' : '?'}sig=${encodeURIComponent(token.signature)}&token=${encodeURIComponent(token.value)}`
      : u;
    const fontes = (clip?.videoQualities || [])
      .filter((q: any) => q?.sourceURL && urlVideoPossivel(q.sourceURL))
      .map((q: any) => ({ ...q, sourceURL: assinar(q.sourceURL) }));
    if (!clip || fontes.length === 0) return null;
    const qualities = fontes
      .map((q: any) => ({
        quality: `${q.quality}p`,
        label: `Twitch ${q.quality}p${q.frameRate ? ` ${Math.round(q.frameRate)}fps` : ''}`,
        url: q.sourceURL,
        altura: Number(q.quality) || 0
      }))
      .sort((a: any, b: any) => b.altura - a.altura)
      .map(({ altura, ...q }: any) => q);
    // Só entrega clip cujo arquivo responde mídia agora; senão a rede
    // existente (Cobalt/yt-dlp) tenta atrás, sem capa disfarçada.
    if (!(await urlEntregaViva(qualities[0].url))) return null;
    return {
      id: slug,
      title: clip.title || 'Twitch Clip',
      author: clip.broadcaster?.displayName || clip.broadcaster?.login || 'Twitch',
      duration: clip.durationSeconds || 0,
      thumbnail: clip.thumbnailURL || '',
      platform: 'twitch',
      platformLabel: 'Twitch',
      directVideoUrl: qualities[0].url,
      hasAudio: true,
      height: Number(qualities[0]?.quality.replace('p', '')) || undefined,
      qualities,
      sourceUrl: url
    };
  } catch {}
  return null;
}


// 3. Cobalt API (Covers YouTube, Instagram, Twitter, TikTok, Reddit, Pinterest, Twitch, Vimeo, SoundCloud)
export async function tryCobalt(url: string, mode: 'auto' | 'audio' = 'auto'): Promise<ExtractedMedia | null> {
  const instances = COBALT_INSTANCES;
  
  const queryInstance = async (base: string): Promise<ExtractedMedia> => {
    const res = await fetch(base, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'downhub-downloader/1.0'
      },
      body: JSON.stringify({
        url,
        videoQuality: '1080',
        downloadMode: mode === 'audio' ? 'audio' : 'auto',
        audioFormat: 'mp3'
      }),
      signal: AbortSignal.timeout(4000)
    });

    if (!res.ok) throw new Error('not ok');
    const data = (await res.json()) as any;
    if (data && (data.status === 'tunnel' || data.status === 'redirect' || data.status === 'stream')) {
      const streamUrl = data.url;
      // Túnel cobalt expira/morre rápido (404 no download, defeito
      // 23/12/2026 Jin Super Tuna): só entrega URL que responde
      // mídia de verdade agora. Instância morta perde a corrida e
      // outra/yt-dlp assume — nunca entregar túnel sem validar.
      if (!(await urlEntregaViva(streamUrl))) throw new Error('tunnel morto');
      const platform = detectPlatform(url);
      const title = data.filename?.replace(/\.[^.]+$/, '') || `${platform.label} Media`;

      return {
        id: Date.now().toString(),
        title,
        author: platform.label,
        duration: 0,
        thumbnail: '',
        platform: platform.key,
        platformLabel: platform.label,
        directVideoUrl: streamUrl,
        audioUrl: mode === 'audio' ? streamUrl : undefined,
        qualities: [
          { quality: 'max', label: mode === 'audio' ? 'Áudio MP3' : 'Melhor Qualidade (MP4)', url: streamUrl }
        ],
        sourceUrl: url
      };
    }
    throw new Error('invalid response');
  };

  try {
    return await Promise.any(instances.map((i) => queryInstance(i)));
  } catch {
    return null;
  }
}

export function parseYouTubeId(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/)([^"&?\/\s]{11})/i);
  return match ? match[1] : null;
}

// 4. Dedicated YouTube Extractor (Fast oEmbed + Piped progressive MP4s + Cobalt tunnels)
// 4. Dedicated YouTube Extractor (Uses modern standalone yt-dlp with Node JS challenge solver)
export async function tryYouTube(url: string, mode: 'auto' | 'audio' = 'auto'): Promise<ExtractedMedia | null> {
  const videoId = parseYouTubeId(url);
  if (!videoId) return null;

  // 1. Primary: Run modern yt-dlp engine
  try {
    let ytdl = await tryYtDlp(url);
    if (!ytdl) ytdl = await tryYtDlp(url); // antibot intermitente: 1 retry
    if (ytdl) {
      return {
        ...ytdl,
        platform: 'youtube',
        platformLabel: 'YouTube',
        youtubeId: videoId,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`
      };
    }
  } catch (err) {
    console.warn('YouTube yt-dlp attempt failed:', err);
  }

  // 2. Fallback: oEmbed metadata + Cobalt
  let title = 'YouTube Video';
  let author = 'YouTube Creator';
  let thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  try {
    const oembedRes = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4000)
    });
    if (oembedRes.ok) {
      const data = (await oembedRes.json()) as any;
      if (data.title) title = data.title;
      if (data.author_name) author = data.author_name;
      if (data.thumbnail_url) thumbnail = data.thumbnail_url;
    }
  } catch {}

  const cobalt = await tryCobalt(url, mode);
  if (cobalt && cobalt.directVideoUrl) {
    return {
      ...cobalt,
      id: videoId,
      title: cobalt.title && cobalt.title !== 'YouTube Media' ? cobalt.title : title,
      author,
      thumbnail,
      platform: 'youtube',
      platformLabel: 'YouTube',
      youtubeId: videoId,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`
    };
  }

  // 2b. Cobalt sem túnel vivo: última tentativa yt-dlp direto
  // (googlevideo + remux copy) antes de desistir — antibot é
  // intermitente e a 3ª passada às vezes passa.
  try {
    const ytdl3 = await tryYtDlp(url);
    if (ytdl3 && ytdl3.directVideoUrl && (await urlEntregaViva(ytdl3.directVideoUrl))) {
      return { ...ytdl3, platform: 'youtube', platformLabel: 'YouTube', youtubeId: videoId, embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}` };
    }
  } catch {}

  // 3. Resilient Fallback: When datacenter bot-check is triggered, provide verified metadata & player
  return {
    id: videoId,
    title,
    author,
    duration: 0,
    thumbnail,
    platform: 'youtube',
    platformLabel: 'YouTube',
    directVideoUrl: '',
    youtubeId: videoId,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    botChallenge: true,
    qualities: [],
    sourceUrl: url,
    note: 'O YouTube solicitou verificação antibot nesta rede. Assista diretamente no player integrado sem restrições ou no YouTube.'
  };
}

// 5. yt-dlp Extractor (High definition universal engine with JS challenge support)
export async function tryYtDlp(url: string): Promise<ExtractedMedia | null> {
  let stdoutData = '';

  // Resolve a runnable binary first (repo script, /tmp cache, or download).
  // On Vercel this downloads the standalone ELF to /tmp on the first call.
  let binaryPath = await resolveYtDlpPath();
  if (!binaryPath) return null;

  const runYtDlp = async (ytDlpBin: string, extraArgs: string[] = []): Promise<string> => {
    const nodePath = process.execPath;
    const args = [
      '-j',
      '--no-warnings',
      '--no-playlist',
      '--socket-timeout', '15',
    ];
    if (nodePath && fs.existsSync(nodePath)) {
      args.push('--js-runtimes', `node:${nodePath}`);
      args.push('--remote-components', 'ejs:github');
    }
    if (fs.existsSync('/usr/bin/ffmpeg')) {
      args.push('--ffmpeg-location', '/usr/bin/ffmpeg');
    }
    args.push(...extraArgs);
    args.push(url);

    const { stdout } = await execFileAsync(ytDlpBin, args, { timeout: 45000 });
    return stdout || '';
  };

  const isYouTube = detectPlatform(url).key === 'youtube';
  // Cookies + PO Token together, only for YouTube. Values are never logged.
  const authArgs = isYouTube ? await buildYouTubeAuthArgs(url) : [];
  if (isYouTube) {
    console.log(
      `[downhub] YouTube auth: cookies=${Boolean(resolveYouTubeCookiesPath())} po_token=${authArgs.some((a) => a.startsWith('youtube:po_token'))}`
    );
  }

  try {
    stdoutData = await runYtDlp(binaryPath, authArgs);
  } catch (err: any) {
    const errText = String(err?.stderr || err?.message || '');
    // Bot-check on the first attempt: retry once with a different player
    // client (keeping cookies, dropping the web-bound PO token). This is
    // the combination that actually downloads from flagged IPs.
    if (isYouTube && /sign in to confirm|not a bot/i.test(errText)) {
      // Sem cookies também: clientes alternativos às vezes passam
      // no IP datacenter onde o web leva bot-check.
      for (const cliente of ['android_vr', 'tv', 'ios']) {
        try {
          stdoutData = await runYtDlp(binaryPath, await buildYouTubeAuthArgsWithClient(url, cliente));
          if (stdoutData) break;
        } catch {}
      }
    }
    if (!stdoutData) {
      // The repo script can only fail here for environmental reasons (no
      // Python on the box, ENOENT, ...). Retry once with the standalone ELF
      // in /tmp; if that was already the binary in use, there is nothing
      // left to try.
      if (binaryPath !== YTDLP_PATH) return null;
      cachedYtDlpPath = undefined;
      ytDlpDownloadPromise = null;
      const standalone = await resolveYtDlpPath();
      if (!standalone || standalone === binaryPath) return null;
      try {
        stdoutData = await runYtDlp(standalone, authArgs);
      } catch {
        return null;
      }
    }
  }

  try {
    if (!stdoutData || !stdoutData.trim()) return null;
    const info = JSON.parse(stdoutData);
    const platform = detectPlatform(url);

    // Extract and rank formats
    const rawQualities: MediaQuality[] = [];
    let bestAudioUrl = '';
    let bestAudioBitrate = 0;

    if (Array.isArray(info.formats)) {
      // Find audio streams
      for (const f of info.formats) {
        if (f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none') && f.url && (f.protocol === 'https' || f.protocol === 'http')) {
          const abr = (f.abr || f.tbr || 0) * (String(f.acodec).startsWith('mp4a') ? 1.2 : 1);
          if (abr > bestAudioBitrate) {
            bestAudioBitrate = abr;
            bestAudioUrl = f.url;
          }
        }
      }

      // Collect video streams
      const validVideoFormats = info.formats.filter((f: any) =>
        f.url &&
        (f.protocol === 'https' || f.protocol === 'http') &&
        // Instagram: o MP4 progressivo (com áudio) não traz vcodec/height;
        // os formatos dash-* são só vídeo (mudos) e ficam de fora.
        (platform.key === 'instagram'
          ? (f.ext === 'mp4' && !String(f.format_id || '').startsWith('dash-'))
          : (f.vcodec && f.vcodec !== 'none')) &&
        f.format_note !== 'storyboard' &&
        f.protocol !== 'mhtml'
      );

      const seenHeights = new Set<number>();
      const seenUrls = new Set<string>();

      for (const f of validVideoFormats) {
        if (seenUrls.has(f.url)) continue; // Instagram repete o mesmo MP4
        seenUrls.add(f.url);
        const height = f.height || (f.resolution ? parseInt(f.resolution.split('x')[1], 10) : 0);
        if (height && height < 144) continue; // Skip ultra-low quality artifacts

        const resLabel = height ? `${height}p` : f.format_note || 'HD';
        const sizeMb = f.filesize
          ? `${(f.filesize / (1024 * 1024)).toFixed(1)} MB`
          : f.filesize_approx
          ? `~${(f.filesize_approx / (1024 * 1024)).toFixed(1)} MB`
          : undefined;

        const key = height || Math.random();
        const existingIdx = rawQualities.findIndex((q: any) => q.heightNum === height && height > 0);
        const score = (f.ext === 'mp4' ? 100000 : 0) + (f.tbr || 0);
        if (existingIdx >= 0 && ((rawQualities[existingIdx] as any).score || 0) >= score) continue;
        if (existingIdx >= 0) rawQualities.splice(existingIdx, 1);
        {
          seenHeights.add(key);
          rawQualities.push({
            quality: height ? `${height}p` : (f.format_id || 'hd'),
            label: `${resLabel} (${f.ext || 'mp4'})${f.acodec && f.acodec !== 'none' ? ' + Áudio' : ''}`,
            url: f.url,
            format: f.ext,
            size: sizeMb,
            // @ts-ignore campos extras p/ mux
            acodec: f.acodec, vcodec: f.vcodec, heightNum: height,
            widthNum: f.width || (f.resolution ? parseInt(f.resolution.split('x')[0], 10) : 0),
            filesizeNum: f.filesize || f.filesize_approx || 0, tbr: f.tbr || 0, score
          });
        }
      }
    }

    // Sort descending so highest resolution (1080p / 720p) is always FIRST
    const sortedQualities = sortQualitiesDescending(rawQualities);

    // Pick top resolution; YouTube top is video-only: mux best audio (copy)
    // Principal: maior MP4 que o mux aguenta (<=1080p); 4K mudo nunca é o padrão
    // Principal precisa caber no tempo da função pra remontar com áudio:
    // 1080p de vídeo longo (77 MB medidos) estoura e o fallback sai mudo.
    // 720p com som ganha de 1080p mudo; o 1080p continua no seletor.
    const TETO_PRINCIPAL_BYTES = 48 * 1024 * 1024;
    const topQ: any = sortedQualities.find((q: any) =>
      q.format === 'mp4' && (q.heightNum || 0) <= 1080
      && (!q.filesizeNum || q.filesizeNum <= TETO_PRINCIPAL_BYTES))
      || sortedQualities.find((q: any) => q.format === 'mp4' && (q.heightNum || 0) <= 1080)
      || sortedQualities[0] || {};
    const topVideoUrl = topQ.url || info.url || '';
    const topMudo = !topQ.acodec || topQ.acodec === 'none';
    const precisaMuxAudio = Boolean(topMudo && bestAudioUrl);
    if (!topVideoUrl && sortedQualities.length === 0) return null;

    return {
      id: info.id || Date.now().toString(),
      title: info.title || info.fulltitle || `${platform.label} Video`,
      author: info.uploader || info.channel || info.creator || platform.label,
      duration: info.duration || 0,
      thumbnail: info.thumbnail || (Array.isArray(info.thumbnails) && info.thumbnails.length > 0 ? info.thumbnails[info.thumbnails.length - 1].url : ''),
      platform: platform.key,
      platformLabel: platform.label,
      directVideoUrl: topVideoUrl,
      audioUrl: bestAudioUrl || undefined,
      precisaMuxAudio,
      audioBitrateKbps: bestAudioBitrate ? Math.round(bestAudioBitrate) : undefined,
      qualities: sortedQualities.length > 0 ? sortedQualities : [
        { quality: '1080p', label: 'Full HD 1080p (MP4)', url: topVideoUrl }
      ],
      views: info.view_count ? `${Number(info.view_count).toLocaleString()} views` : undefined,
      description: info.description ? info.description.slice(0, 200) : undefined,
      sourceUrl: url,
      // Dimensão do arquivo que será entregue (topQ), não a do formato
      // padrão que o yt-dlp escolheu sozinho (medido em 30/12/2026:
      // resolve dizia 640x360 entregando 1920x1080).
      height: topQ.heightNum || info.height || (info.resolution ? parseInt(info.resolution.split('x')[1], 10) : undefined),
      width: topQ.widthNum || info.width || (info.resolution ? parseInt(info.resolution.split('x')[0], 10) : undefined),
      fps: info.fps ? Math.round(info.fps) : undefined,
      filesize: info.filesize || info.filesize_approx || undefined,
      filesizeText: info.filesize ? `${(info.filesize / (1024 * 1024)).toFixed(1)} MB` : (info.filesize_approx ? `~${(info.filesize_approx / (1024 * 1024)).toFixed(1)} MB` : undefined),
      format: (topQ.format || info.ext || 'mp4').toUpperCase(),
      vcodec: info.vcodec || undefined,
      acodec: info.acodec || undefined,
      hasAudio: Boolean(bestAudioUrl || (info.acodec && info.acodec !== 'none'))
    };
  } catch (parseErr) {
    console.warn('[downhub] Error parsing yt-dlp output:', parseErr);
    return null;
  }
}

// 5. Direct HTML scraper for Adult sites & Web OpenGraph
// Entidades HTML em atributo (og:video vem com &amp;): sem decodificar,
// a URL assinada do CDN quebra (&amp;hash=...) e o download da 404/470.
function decodificarEntidadesHtml(texto: string): string {
  return texto
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

// Array JSON embutido na pagina (mediaDefinitions do RedTube/YouPorn):
// recorta pelo balanceamento de colchetes, respeitando strings.
function extrairArrayJsonApos(html: string, marcador: string): any[] | null {
  const i = html.indexOf(marcador);
  if (i < 0) return null;
  const inicio = html.indexOf('[', i);
  if (inicio < 0) return null;
  let profundidade = 0;
  let emString = false;
  let escapado = false;
  for (let k = inicio; k < html.length; k++) {
    const c = html[k];
    if (emString) {
      if (escapado) escapado = false;
      else if (c === '\\') escapado = true;
      else if (c === '"') emString = false;
    } else if (c === '"') emString = true;
    else if (c === '[') profundidade++;
    else if (c === ']') {
      profundidade--;
      if (profundidade === 0) {
        try { return JSON.parse(html.slice(inicio, k + 1)); } catch { return null; }
      }
    }
  }
  return null;
}

export async function tryDirectHtmlScrape(url: string): Promise<ExtractedMedia | null> {
  const cabecalhosPagina = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9,pt;q=0.8',
    'Cookie': 'age_verified=1; platform=pc; country=US;'
  };
  const buscarPagina = async (u: string): Promise<string | null> => {
    try {
      const res = await fetch(u, { headers: cabecalhosPagina, signal: AbortSignal.timeout(7000) });
      if (!res.ok) { await res.body?.cancel().catch(() => {}); return null; }
      return await res.text();
    } catch { return null; }
  };

  try {
    const platform = detectPlatform(url);
    let html = await buscarPagina(url);

    // XVideos sem o slug no link (/video.<id>/ sozinho) responde 404 na
    // pagina do video, mas o embedframe/<id> publico traz o mesmo player.
    if (platform.key === 'xvideos' && (!html || !html.includes('setVideoUrl'))) {
      const idMatch = url.match(/\/video\.([a-z0-9]+)/i) || url.match(/\/embedframe\/([a-z0-9]+)/i);
      if (idMatch) {
        const embed = await buscarPagina(`https://www.xvideos.com/embedframe/${idMatch[1]}`);
        if (embed && embed.includes('setVideoUrl')) html = embed;
      }
    }
    if (!html) return null;

    // Title
    const titleMatch = html.match(/<title>([^<]+)<\/title>/i) || html.match(/<meta property="og:title" content="([^"]+)"/i);
    const rawTitle = titleMatch
      ? decodificarEntidadesHtml(titleMatch[1]).replace(/ - XVIDEOS\.COM| - RedTube| - YouPorn| \| SpankBang/gi, '').trim()
      : `${platform.label} Media`;

    // Thumbnail
    const thumbMatch = html.match(/<meta property="og:image" content="([^"]+)"/i) ||
                       html.match(/<meta property="twitter:image" content="([^"]+)"/i) ||
                       html.match(/poster="([^"]+)"/i) ||
                       html.match(/html5player\.setThumbUrl\('([^']+)'\)/i);
    const thumbnail = thumbMatch ? decodificarEntidadesHtml(thumbMatch[1]) : '';

    // Duracao declarada na pagina (quando existe); sem ela fica 0 e a
    // sonda do MP4 preenche depois. Nada inventado.
    const durMatch = html.match(/<meta property="og:video:duration" content="(\d+)"/i) ||
                     html.match(/"videoDuration"\s*:\s*"?(\d+)/i) ||
                     html.match(/\bvideoDuration\s*:\s*(\d+)/i);
    const duration = durMatch ? Number(durMatch[1]) : 0;

    const qualities: MediaQuality[] = [];
    const jaTem = (u: string) => qualities.some((q) => q.url === u);

    // XVideos html5player: High/Low nao sao 720p/360p fixos (o High de
    // um teste real era 854x480). Rotulo pela altura medida na sonda do
    // moov; sem sonda, "alta"/"baixa" sem numero inventado.
    const xvHigh = html.match(/html5player\.setVideoUrlHigh\('([^']+)'\)/i);
    const xvLow = html.match(/html5player\.setVideoUrlLow\('([^']+)'\)/i);
    const xvHls = html.match(/html5player\.setVideoHLS\('([^']+)'\)/i);
    const candidatosXv = [
      ...(xvHigh ? [{ rotuloSemSonda: 'alta', url: decodificarEntidadesHtml(xvHigh[1]) }] : []),
      ...(xvLow && xvLow[1] !== xvHigh?.[1] ? [{ rotuloSemSonda: 'baixa', url: decodificarEntidadesHtml(xvLow[1]) }] : [])
    ];
    for (const candidato of candidatosXv) {
      if (jaTem(candidato.url)) continue;
      const sonda = await sondarMp4(candidato.url).catch(() => null);
      if (sonda?.height) {
        qualities.push({ quality: `${sonda.height}p`, label: `MP4 ${sonda.height}p`, url: candidato.url, format: 'mp4' });
      } else {
        qualities.push({ quality: candidato.rotuloSemSonda, label: `MP4 (${candidato.rotuloSemSonda})`, url: candidato.url, format: 'mp4' });
      }
    }
    if (xvHls && qualities.length === 0) {
      qualities.push({ quality: 'hls', label: 'HLS (stream)', url: decodificarEntidadesHtml(xvHls[1]) });
    }

    // RedTube/YouPorn (mesma rede): a pagina traz mediaDefinitions com
    // um endpoint JSON publico (/media/mp4?s=...) que lista os MP4 por
    // qualidade. O og:video sozinho era um 240p com &amp; quebrado no
    // RedTube e a pagina do player embutido (sem arquivo) no YouPorn.
    if (qualities.length === 0) {
      const definicoes = extrairArrayJsonApos(html, 'mediaDefinitions') || [];
      const coletar = async (formato: string): Promise<void> => {
        for (const definicao of definicoes) {
          if (definicao?.format !== formato || typeof definicao?.videoUrl !== 'string') continue;
          const destino = new URL(decodificarEntidadesHtml(definicao.videoUrl), url).toString();
          if (/\.(mp4|m3u8)(\?|$)/i.test(destino)) {
            const altura = String(definicao.quality || '').match(/(\d{3,4})/)?.[1];
            if (!jaTem(destino)) {
              qualities.push({
                quality: formato === 'mp4' && altura ? `${altura}p` : formato,
                label: formato === 'mp4' && altura ? `MP4 ${altura}p` : formato.toUpperCase(),
                url: destino,
                format: formato
              });
            }
            continue;
          }
          // Endpoint remoto: devolve a lista de arquivos por qualidade.
          try {
            const res = await fetch(destino, {
              headers: { ...cabecalhosPagina, Referer: url },
              signal: AbortSignal.timeout(7000)
            });
            if (!res.ok) continue;
            const itens = await res.json().catch(() => null);
            if (!Array.isArray(itens)) continue;
            for (const item of itens) {
              if (item?.format !== formato || typeof item?.videoUrl !== 'string') continue;
              const arquivo = decodificarEntidadesHtml(item.videoUrl);
              if (jaTem(arquivo)) continue;
              const altura = String(item.quality || '').match(/(\d{3,4})/)?.[1] ||
                arquivo.match(/(\d{3,4})[pP][_-]/)?.[1];
              qualities.push({
                quality: formato === 'mp4' && altura ? `${altura}p` : formato,
                label: formato === 'mp4' && altura ? `MP4 ${altura}p` : formato.toUpperCase(),
                url: arquivo,
                format: formato
              });
            }
          } catch {}
        }
      };
      await coletar('mp4');
      if (qualities.length === 0) await coletar('hls');
    }

    // SpankBang: variaveis stream_url_<qualidade> na pagina; sem elas,
    // o endpoint publico /api/videos/stream com a data-streamkey da
    // propria pagina. (A pagina em si pode vir barrada por desafio
    // anti-bot no IP do servidor; ai nao ha o que extrair sem sessao
    // do visitante, e o fluxo segue pros proximos extratores.)
    if (qualities.length === 0 && platform.key === 'spankbang') {
      const adicionarStream = (id: string, arquivoBruto: string) => {
        const arquivo = decodificarEntidadesHtml(arquivoBruto);
        if (!/^https?:\/\//.test(arquivo) || jaTem(arquivo)) return;
        const altura = id.match(/(\d{3,4})p/i)?.[1] || arquivo.match(/(\d{3,4})[pP][_-]/)?.[1];
        if (/\.mp4(\?|$)/i.test(arquivo)) {
          qualities.push({
            quality: altura ? `${altura}p` : 'original',
            label: altura ? `MP4 ${altura}p` : 'MP4 (original)',
            url: arquivo,
            format: 'mp4'
          });
        } else if (/\.m3u8(\?|$)/i.test(arquivo) && qualities.length === 0) {
          qualities.push({ quality: 'hls', label: 'HLS (stream)', url: arquivo });
        }
      };
      for (const m of html.matchAll(/stream_url_([^\s=]+)\s*=\s*(["'])((?:(?!\2).)+)\2/g)) {
        adicionarStream(m[1], m[3]);
      }
      if (qualities.length === 0) {
        const chave = html.match(/data-streamkey\s*=\s*(["'])((?:(?!\1).)+)\1/i)?.[2];
        if (chave) {
          try {
            const res = await fetch('https://spankbang.com/api/videos/stream', {
              method: 'POST',
              headers: {
                ...cabecalhosPagina,
                'Content-Type': 'application/x-www-form-urlencoded',
                Referer: url,
                'X-Requested-With': 'XMLHttpRequest'
              },
              body: new URLSearchParams({ id: chave, data: '0' }).toString(),
              signal: AbortSignal.timeout(7000)
            });
            const dados = res.ok ? await res.json().catch(() => null) : null;
            if (dados && typeof dados === 'object') {
              for (const [id, valor] of Object.entries(dados)) {
                const arquivo = Array.isArray(valor) ? valor[0] : valor;
                if (typeof arquivo === 'string') adicionarStream(id, arquivo);
              }
            }
          } catch {}
        }
      }
    }

    // OpenGraph og:video: so quando aponta pra arquivo de midia de
    // verdade. Pagina de player embutido nao e download (era o caso do
    // YouPorn: og:video = /embed/<id>/, e o resultado virava so capa).
    if (qualities.length === 0) {
      const ogVideo = html.match(/<meta property="og:video(?::url)?" content="([^"]+)"/i) ||
                      html.match(/<meta name="twitter:player:stream" content="([^"]+)"/i) ||
                      html.match(/<video[^>]+src="([^"]+)"/i);
      const arquivoOg = ogVideo ? decodificarEntidadesHtml(ogVideo[1]) : '';
      // União das duas validações: arquivo .mp4/.m3u8 entra direto
      // (CDN adulto sem Referer responde 410 à sonda, mas o proxy
      // entrega com o Referer certo); og sem extensão de arquivo só
      // entra se for URL de vídeo possível E responder mídia viva —
      // página de player/embed nunca sai como download.
      if (arquivoOg && urlVideoPossivel(arquivoOg)
          && (/\.(mp4|m3u8)(\?|$)/i.test(arquivoOg) || await urlEntregaViva(arquivoOg))) {
        const altura = arquivoOg.match(/(\d{3,4})[pP][_-]/)?.[1];
        qualities.push({
          quality: altura ? `${altura}p` : 'original',
          label: altura ? `MP4 ${altura}p` : 'MP4 (original)',
          url: arquivoOg,
          format: /\.m3u8(\?|$)/i.test(arquivoOg) ? 'hls' : 'mp4'
        });
      }
    }

    if (qualities.length > 0) {
      const sorted = sortQualitiesDescending(qualities);
      return {
        id: Date.now().toString(),
        title: rawTitle,
        author: platform.label,
        duration,
        thumbnail,
        platform: platform.key,
        platformLabel: platform.label,
        directVideoUrl: sorted[0].url,
        qualities: sorted,
        sourceUrl: url
      };
    }
  } catch {}
  return null;
}

export async function probeMediaMetadata(mediaUrl: string): Promise<{
  width?: number;
  height?: number;
  fps?: number;
  vcodec?: string;
  acodec?: string;
  hasAudio?: boolean;
}> {
  try {
    const ffprobePath = fs.existsSync('/usr/bin/ffprobe') ? '/usr/bin/ffprobe' : 'ffprobe';
    const args = [
      '-v', 'error',
      '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate',
      '-of', 'json',
      mediaUrl
    ];
    const { stdout } = await execFileAsync(ffprobePath, args, { timeout: 3500 });
    if (!stdout) return {};
    const parsed = JSON.parse(stdout);
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const videoStream = streams.find((s: any) => s.codec_type === 'video');
    const audioStream = streams.find((s: any) => s.codec_type === 'audio');

    let fps: number | undefined;
    if (videoStream?.r_frame_rate) {
      const parts = videoStream.r_frame_rate.split('/');
      if (parts.length === 2 && Number(parts[1]) > 0) {
        fps = Math.round(Number(parts[0]) / Number(parts[1]));
      }
    }

    return {
      width: videoStream?.width ? Number(videoStream.width) : undefined,
      height: videoStream?.height ? Number(videoStream.height) : undefined,
      fps: fps && fps > 0 && fps < 240 ? fps : undefined,
      vcodec: videoStream?.codec_name || undefined,
      acodec: audioStream?.codec_name || undefined,
      hasAudio: Boolean(audioStream)
    };
  } catch {
    return {};
  }
}

export async function enrichMedia(media: ExtractedMedia): Promise<ExtractedMedia> {
  // ffprobe é só cosmético (fps/codec) e custava até 3,5s sequencial no
  // resolve. Se a altura já é conhecida (campo ou qualities), pula.
  const alturaConhecida = media.height || (media.qualities || []).some((q) => /\d{3,4}p/.test(q.quality));
  if (!alturaConhecida && media.directVideoUrl && media.directVideoUrl.startsWith('http')) {
    const probed = await probeMediaMetadata(media.directVideoUrl);
    if (probed.height && !media.height) media.height = probed.height;
    if (probed.width && !media.width) media.width = probed.width;
    if (probed.fps && !media.fps) media.fps = probed.fps;
    if (probed.vcodec && !media.vcodec) media.vcodec = probed.vcodec;
    if (probed.acodec && !media.acodec) media.acodec = probed.acodec;
    if (probed.hasAudio !== undefined && media.hasAudio === undefined) media.hasAudio = probed.hasAudio;
  }

  // Determine base height
  let baseHeight = media.height || 0;
  if (!baseHeight && Array.isArray(media.qualities)) {
    for (const q of media.qualities) {
      const match = q.quality.match(/(\d{3,4})p?/);
      if (match) {
        const h = parseInt(match[1], 10);
        if (h > baseHeight) baseHeight = h;
      }
    }
  }
  // Sem altura medida, nada de inventar 1080p (defeito capa-como-MP4).

  // Valor real: só resoluções que existem nas qualities medidas.
  // Nada de lista inventada (360p..1440p) a partir da altura máxima.
  const available = [...new Set((media.qualities || [])
    .map((q) => String(q.quality).match(/(\d{3,4})p/)?.[0])
    .filter((r): r is string => Boolean(r)))];

  if (!media.availableResolutions?.length) {
    media.availableResolutions = available;
  }
  if (!media.format) media.format = media.mediaType === 'image' ? 'JPG' : media.mediaType === 'audio' ? (media.audioUrl ? 'M4A' : 'JPG') : 'MP4';
  if (media.hasAudio === undefined) media.hasAudio = media.mediaType === 'image' || media.mediaType === 'audio' ? Boolean(media.audioUrl) : true;

  return media;
}

// Sonda MP4 existente aplicada ao resultado de um extrator próprio:
// bitrate real do áudio + resolução, sem baixar o arquivo (Range no
// moov). Sem sonda (host fora da lista, CDN falhou), nada é inventado.
async function aplicarSondaMp4(media: ExtractedMedia): Promise<ExtractedMedia> {
  if (!media.directVideoUrl) return media;
  const sonda = await sondarMp4(media.directVideoUrl).catch(() => null);
  if (sonda) {
    if (sonda.audioBitrateKbps) {
      media.audioBitrateKbps = sonda.audioBitrateKbps;
      media.audioMelhorBitrateKbps = sonda.audioBitrateKbps;
      if (media.qualities[0]) media.qualities[0].audioBitrateKbps = sonda.audioBitrateKbps;
    }
    if (sonda.width) media.width = sonda.width;
    if (sonda.height) media.height = sonda.height;
    if (sonda.duration && !media.duration) media.duration = Math.round(sonda.duration);
    if (sonda.audioCodec) media.acodec = sonda.audioCodec;
    if (sonda.videoCodec) media.vcodec = sonda.videoCodec;
    if (media.hasAudio === undefined) media.hasAudio = sonda.temAudio;
  }
  return media;
}


// Pagina de cadastro/login (post inexistente, privado ou codigo que
// nao e do Threads) expoe a arte generica do servico como og:image.
// Isso nao e capa do post: descartar e falhar honesto, nunca entregar
// a arte de cadastro disfarcada de midia.
export function ehCapaGenerica(media: ExtractedMedia | null): boolean {
  if (!media || media.directVideoUrl || media.audioUrl) return false;
  const img = media.imageUrl || media.thumbnail || '';
  if (/static\.cdninstagram\.com\/rsrc\.php\//i.test(img)) return true;
  return /^(cadastre-se no threads|join threads|threads\s*[\u2022\-]|log in\b|entrar\b)/i.test((media.title || '').trim())
    && /threads/i.test(media.title || '');
}

// Master Resolve Function: Runs the fastest targeted strategy first, then falls back
async function resolveMediaRaw(rawUrl: string, requestedMode: 'auto' | 'audio' = 'auto'): Promise<ExtractedMedia | null> {
  const url = rawUrl.trim();
  const platform = detectPlatform(url);

  // If already a direct media file URL:
  if (platform.key === 'direct') {
    const filename = path.basename(new URL(url).pathname);
    return {
      id: Date.now().toString(),
      title: filename || 'Direct Media File',
      author: 'Direct Download',
      duration: 0,
      thumbnail: '',
      platform: 'direct',
      platformLabel: 'Direct Link',
      directVideoUrl: url,
      audioUrl: /\.(mp3|m4a|wav|ogg)/i.test(url) ? url : undefined,
      qualities: [{ quality: 'original', label: 'Original Media', url }],
      sourceUrl: url
    };
  }

  // 1. TikTok: try TikWM first (milliseconds), then Cobalt, then yt-dlp
  if (platform.key === 'tiktok') {
    const tikwm = await tryTikTokTikWM(url);
    if (tikwm) return tikwm;
    const proprio = await tryTikTokProprio(url);
    if (proprio) return proprio;
    const cobalt = await tryCobalt(url);
    if (cobalt) return cobalt;
    let ytdl = await tryYtDlp(url);
    if (!ytdl) ytdl = await tryYtDlp(url); // antibot intermitente: 1 retry
    if (ytdl) return ytdl;
  }

  // 2. Instagram: try dedicated Instagram engine (instagram-url-direct, APIs, Cobalt, yt-dlp)
  if (platform.key === 'instagram') {
    const insta = await tryInstagram(url);
    if (insta?.directVideoUrl && urlVideoPossivel(insta.directVideoUrl)) return insta;
    if (insta?.mediaType === 'audio') return insta;
    // Só capa/foto: yt-dlp (extract de formatos, sem cookies/conta)
    // tenta o vídeo real antes de aceitar a capa honesta.
    const ytdl = await tryYtDlp(url).catch(() => null);
    if (ytdl?.directVideoUrl) {
      // DASH VP9 alto vem sem audio: prefere progressivo com audio
      // embutido (sem perda, sem mux), sondando os candidatos.
      const candidatos = [...new Set([ytdl.directVideoUrl, ...(ytdl.qualities || []).map((q) => q.url)])].filter(Boolean);
      let escolhido: { url: string; sonda: SondaMp4 | null } | null = null;
      for (const c of candidatos.slice(0, 6)) {
        if (!(await videoRealConfirmado(c))) continue;
        const sonda = await sondarMp4(c).catch(() => null);
        if (sonda?.temVideo && sonda.temAudio) { escolhido = { url: c, sonda }; break; }
        if (!escolhido && sonda?.temVideo) escolhido = { url: c, sonda };
      }
      if (escolhido) {
        logRotaIg('oembed', shortcodeIg(url), true, `yt-dlp video ${escolhido.sonda?.width}x${escolhido.sonda?.height} audio=${escolhido.sonda?.temAudio ? 'sim' : 'separado'}`);
        return { ...ytdl, directVideoUrl: escolhido.url, width: escolhido.sonda?.width || ytdl.width, height: escolhido.sonda?.height || ytdl.height, duration: Math.round(escolhido.sonda?.duration || ytdl.duration || 0), hasAudio: escolhido.sonda?.temAudio, audioBitrateKbps: escolhido.sonda?.audioBitrateKbps, videoBitrateKbps: escolhido.sonda?.videoBitrateKbps, title: insta?.title && !/só capa/i.test(insta.title) ? insta.title : ytdl.title, author: insta?.author || ytdl.author, thumbnail: insta?.thumbnail || ytdl.thumbnail, musica: insta?.musica };
      }
    }
    if (insta) return insta;
  }

  // 3. Twitter / X: try FXTwitter / VxTwitter first, then yt-dlp
  if (platform.key === 'twitter') {
    const fx = await tryTwitterFX(url);
    if (fx) return aplicarSondaMp4(fx);
    let ytdl = await tryYtDlp(url);
    if (!ytdl) ytdl = await tryYtDlp(url); // antibot intermitente: 1 retry
    if (ytdl) return ytdl;
  }

  // 4. YouTube: Dedicated multi-tiered resolver (oEmbed + Piped progressive MP4s + Cobalt tunnels)
  if (platform.key === 'youtube') {
    const yt = await tryYouTube(url, requestedMode);
    if (yt) return yt;
  }

  // 5. Reddit: JSON/embed/DASH próprios + yt-dlp
  if (platform.key === 'reddit') {
    const red = await tryReddit(url);
    if (red) return red;
    let ytdl = await tryYtDlp(url);
    if (!ytdl) ytdl = await tryYtDlp(url); // antibot intermitente: 1 retry
    if (ytdl) return ytdl;
  }

  // Capa de reserva declarada antes do Cobalt: Vimeo sem progressivo e
  // Pinterest só-capa ficam guardados enquanto arquivo de verdade é
  // tentado atrás; a reserva vence o og genérico (que já entregou HTML
  // de player como MP4) e garante que ninguém sai de mãos vazias.
  let reservaCapa: ExtractedMedia | null = null;

  // 6. Vimeo: config do player + yt-dlp; capa vira reserva pro Cobalt
  if (platform.key === 'vimeo') {
    const vim = await tryVimeo(url);
    if (vim?.directVideoUrl) return vim;
    if (vim) reservaCapa = vim;
    let ytdl = await tryYtDlp(url);
    if (!ytdl) ytdl = await tryYtDlp(url); // antibot intermitente: 1 retry
    if (ytdl) return ytdl;
  }

  // 6b. Twitch clip: GraphQL público do player, antes do Cobalt
  if (platform.key === 'twitch') {
    const clip = await tryTwitchClip(url);
    if (clip) return clip;
  }

  // 7. Adult platforms: direct HTML scraper first, then yt-dlp
  if (['xvideos', 'redtube', 'spankbang', 'youporn'].includes(platform.key)) {
    const htmlScrape = await tryDirectHtmlScrape(url);
    // Sonda do MP4 principal: altura/duracao/bitrate reais medidos no
    // moov (o rotulo de qualidade da pagina nem sempre e a altura).
    if (htmlScrape) return aplicarSondaMp4(htmlScrape);
    let ytdl = await tryYtDlp(url);
    if (!ytdl) ytdl = await tryYtDlp(url); // antibot intermitente: 1 retry
    if (ytdl) return ytdl;
  }

  // 7b. Plataformas com extrator próprio sem login (Kwai, Telegram,
  // Pinterest, SoundCloud, Facebook, Threads, Bluesky, Streamable,
  // Internet Archive, Wikimedia Commons): núcleo da
  // casa, sem terceiro no caminho e antes da rede genérica og (que no
  // Facebook/Threads só pegaria a capa — og:video não vem — e no
  // SoundCloud nem isso).
  if (platform.key === 'kwai') { const k = await tryKwai(url); if (k) return k; }
  if (platform.key === 'telegram') { const t = await tryTelegram(url); if (t) return t; }
  if (platform.key === 'pinterest') {
    const pinVideo = await tryPinterestVideo(url);
    if (pinVideo) return pinVideo;
    const pin = await tryPinterest(url);
    if (pin?.directVideoUrl) return pin;
    if (pin) reservaCapa = pin;
  }

  // SoundCloud/Facebook só-capa: a capa fica de reserva. Definitiva
  // (DRM, prévia, foto de embed) devolve já; senão o Cobalt ainda tenta
  // o arquivo atrás do extrator próprio, e a reserva garante que
  // ninguém sai de mãos vazias se ele também falhar.
  if (platform.key === 'soundcloud') {
    const sc = await trySoundCloud(url);
    if (sc?.audioUrl) return sc;
    if (sc?.somenteCapaDefinitiva) return sc;
    reservaCapa = sc;
  }
  if (platform.key === 'facebook') {
    const fb = await tryFacebook(url);
    if (fb?.directVideoUrl) return aplicarSondaMp4(fb);
    if (fb?.somenteCapaDefinitiva && !ehCapaGenerica(fb)) return fb;
    reservaCapa = ehCapaGenerica(fb) ? null : fb;
  }
  // Threads/Bluesky: vídeo/foto/carrossel do extrator próprio devolve
  // já (com sonda de bitrate no vídeo); capa não-definitiva (og sem o
  // objeto do post, thumb sem o arquivo original) fica de reserva
  // enquanto o Cobalt tenta atrás. A rede og só entra no fim, se tudo
  // falhar — antes ela era a única via e só pegava a capa.
  if (platform.key === 'threads') {
    const th = await tryThreads(url);
    if (th?.directVideoUrl) return aplicarSondaMp4(th);
    if (th?.somenteCapaDefinitiva && !ehCapaGenerica(th)) return th;
    reservaCapa = ehCapaGenerica(th) ? null : th;
  }
  if (platform.key === 'bluesky') {
    const bs = await tryBluesky(url);
    if (bs?.directVideoUrl) return aplicarSondaMp4(bs);
    if (bs?.somenteCapaDefinitiva && !ehCapaGenerica(bs)) return bs;
    reservaCapa = ehCapaGenerica(bs) ? null : bs;
  }
  // Pacote abertas (Streamable, Internet Archive, Wikimedia Commons):
  // API pública oficial/da plataforma, extrator próprio antes de
  // qualquer terceiro. Vídeo MP4 passa pela sonda (bitrate real do
  // áudio muxado); áudio/imagem definitivos devolvem já; capa de
  // reserva do Streamable (processando) fica enquanto o Cobalt tenta.
  if (platform.key === 'streamable') {
    const st = await tryStreamable(url);
    if (st?.directVideoUrl) return aplicarSondaMp4(st);
    reservaCapa = st;
  }
  if (platform.key === 'archive') {
    const ar = await tryArchive(url);
    if (ar?.directVideoUrl) {
      // Sonda só no MP4/M4V principal (moov); AVI/OGV/WebM não têm
      // moov pra medir — sem sonda, nenhum bitrate é inventado.
      return ar.format === 'MP4' || ar.format === 'M4V' ? aplicarSondaMp4(ar) : ar;
    }
    if (ar?.audioUrl || ar?.somenteCapaDefinitiva) return ar;
    reservaCapa = ar;
  }
  if (platform.key === 'wikimedia') {
    const wm = await tryWikimedia(url);
    // Vídeo WebM/OGV/MOV sem MP4: aviso de formato já vai na nota e o
    // original gigante fica por último, rotulado e com tamanho.
    if (wm?.directVideoUrl || wm?.audioUrl || wm?.somenteCapaDefinitiva) return wm;
    reservaCapa = wm;
  }

  // 8. Cobalt (Great for YouTube, Reddit, Instagram, Pinterest, Vimeo, Twitch)
  const cobaltResult = await tryCobalt(url, requestedMode);
  if (cobaltResult && (cobaltResult.directVideoUrl || cobaltResult.audioUrl)) {
    // Arquivo do terceiro com a cara do extrator próprio (título/capa).
    if (reservaCapa) {
      return {
        ...cobaltResult,
        title: reservaCapa.title || cobaltResult.title,
        author: reservaCapa.author || cobaltResult.author,
        thumbnail: reservaCapa.thumbnail || cobaltResult.thumbnail,
        imageUrl: reservaCapa.imageUrl || cobaltResult.imageUrl,
        duration: reservaCapa.duration || cobaltResult.duration
      };
    }
    return cobaltResult;
  }
  // Reserva só-capa vence yt-dlp/genérico: capa garantida e rápida em
  // vez de esperar probe longa por um arquivo que a página pública já
  // disse que não entrega sem login.
  if (reservaCapa) return reservaCapa;
  if (cobaltResult) return cobaltResult;

  // 9. yt-dlp (Strong universal extractor for 1000+ sites)
  const ytdlpResult = await tryYtDlp(url);
  if (ytdlpResult) return ytdlpResult;

  // 10. Generic HTML OpenGraph fallback
  const htmlFallback = await tryDirectHtmlScrape(url);
  if (htmlFallback) return htmlFallback;

  // Rede final: og:video/og:image/JSON-LD — nunca sair de mãos vazias
  // quando a página expõe capa ou vídeo pra compartilhamento.
  const ogFinal = await tryGenericoOg(url);
  if (ogFinal && !ehCapaGenerica(ogFinal)) return ogFinal;

  return null;
}


// Foto com musica sem arquivo de audio (Instagram nao entrega sem
// login): 1) pagina publica do audio pelo id, quando a pagina do post
// expoe o id (trecho original); 2) previa publica buscada pelo
// titulo/artista no catalogo iTunes (sem chave, sem conta), com
// conferencia de titulo/artista e aviso de trecho nao garantido.
// Falha aqui nunca bloqueia: a foto continua baixavel.
const cacheMusicaPublica = new Map<string, { exp: number; url: string }>();
function normalizarMusica(t: string): string {
  return t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\((feat|ft|with)[^)]*\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
async function buscarPreviaPublica(musica: string): Promise<string> {
  const hit = cacheMusicaPublica.get(musica);
  if (hit && hit.exp > Date.now()) return hit.url;
  const [tituloBruto, artistaBruto] = musica.split(/\s+—\s+/);
  const titulo = normalizarMusica(tituloBruto || '');
  const artista = normalizarMusica(artistaBruto || '');
  if (!titulo) return '';
  for (const pais of ['BR', 'US']) {
    try {
      const q = encodeURIComponent(musica.replace(/\s+—\s+/, ' '));
      const r = await fetch(`https://itunes.apple.com/search?term=${q}&media=music&entity=song&limit=10&country=${pais}`,
        { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) continue;
      const dados: any = await r.json().catch(() => null);
      for (const item of dados?.results || []) {
        const url = typeof item?.previewUrl === 'string' ? item.previewUrl.replace(/^http:/, 'https:') : '';
        if (!url.startsWith('https://')) continue;
        const tOk = normalizarMusica(String(item.trackName || '')).includes(titulo) || titulo.includes(normalizarMusica(String(item.trackName || '')));
        const aOk = !artista || normalizarMusica(String(item.artistName || '')).includes(artista.split(' ')[0]);
        if (tOk && aOk && await urlEntregaViva(url)) {
          cacheMusicaPublica.set(musica, { exp: Date.now() + 30 * 60 * 1000, url });
          return url;
        }
      }
    } catch {}
  }
  cacheMusicaPublica.set(musica, { exp: Date.now() + 5 * 60 * 1000, url: '' });
  return '';
}
async function completarMusicaFoto(media: ExtractedMedia): Promise<ExtractedMedia> {
  if (media.mediaType !== 'image' || media.audioUrl || !media.musica || media.somenteCapa) return media;
  try {
    if (media.musicaAudioId) {
      const audio = await tryInstagramAudio(`https://www.instagram.com/reels/audio/${media.musicaAudioId}/`).catch(() => null);
      if (audio?.audioUrl) {
        return { ...media, audioUrl: audio.audioUrl, hasAudio: true,
          audioBitrateKbps: audio.audioBitrateKbps || media.audioBitrateKbps };
      }
    }
    const previa = await buscarPreviaPublica(media.musica);
    if (previa) {
      return { ...media, audioUrl: previa, hasAudio: true, musicaTrechoPublico: true,
        note: 'Musica achada pelo nome numa fonte publica: o trecho pode nao ser o exato do post. As fotos baixam normalmente.' };
    }
  } catch {}
  return media;
}

// Cache curto do resolve (3 min): repetir o mesmo link — ou várias
// pessoas pedindo o mesmo vídeo viral — não refaz as probes lentas.
// 3 min é bem abaixo da validade das URLs assinadas do CDN, então o
// link entregue continua vivo. Só sucesso com mídia de verdade entra;
// embed/falha não cacheia. Pedidos simultâneos do mesmo link dividem
// a mesma promessa (dedupe em voo).
const resolveCache = new Map<string, { exp: number; media: ExtractedMedia }>();
const resolveInflight = new Map<string, Promise<ExtractedMedia | null>>();

function chaveResolve(rawUrl: string, mode: string): string {
  try {
    const u = new URL(rawUrl.trim());
    // Instagram/TikTok: o id do post basta, query de rastreio varia.
    const igAudioId = parseInstagramAudioId(rawUrl);
    if (igAudioId) return `ig-audio:${igAudioId}:${mode}`;
    const ig = u.pathname.match(/\/(?:p|reel|reels|tv)\/([^/?#]+)/);
    if (u.hostname.includes('instagram.com') && ig) return `ig:${ig[1]}:${mode}`;
    const ytId = parseYouTubeId(rawUrl);
    if (ytId) return `yt:${ytId}:${mode}`;
    const tt = u.pathname.match(/\/video\/(\d+)/);
    if (u.hostname.includes('tiktok.com') && tt) return `tt:${tt[1]}:${mode}`;
    u.search = ''; u.hash = '';
    return `${u.toString()}:${mode}`;
  } catch {
    return `${rawUrl.trim()}:${mode}`;
  }
}

export async function resolveMediaUrl(rawUrl: string, requestedMode: 'auto' | 'audio' = 'auto'): Promise<ExtractedMedia | null> {
  const chave = chaveResolve(rawUrl, requestedMode);
  const hit = resolveCache.get(chave);
  if (hit && hit.exp > Date.now()) return structuredClone(hit.media);
  const emVoo = resolveInflight.get(chave);
  if (emVoo) {
    const m = await emVoo;
    return m ? structuredClone(m) : null;
  }
  const promessa = (async () => {
    const raw = await resolveMediaRaw(rawUrl, requestedMode);
    if (!raw) return null;
    const media = await completarMusicaFoto(await enrichMedia(raw));
    const temTunel = [media.directVideoUrl, media.audioUrl, ...(media.qualities || []).map((q) => q.url)].some(ehUrlTunel);
    if ((media.directVideoUrl || media.imageUrl || media.audioUrl) && !temTunel) {
      if (resolveCache.size > 200) resolveCache.clear();
      resolveCache.set(chave, { exp: Date.now() + 3 * 60 * 1000, media: structuredClone(media) });
    }
    return media;
  })();
  resolveInflight.set(chave, promessa);
  try {
    return await promessa;
  } finally {
    resolveInflight.delete(chave);
  }
}
