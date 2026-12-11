import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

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
  // True when this stream already carries audio. Video-only DASH streams
  // (YouTube 1080p+ has no progressive format with audio) must be
  // labelled as such and must never be served as the default download.
  hasAudio?: boolean;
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
  return [...qualities].sort((a, b) => getScore(b) - getScore(a));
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
  availableResolutions?: string[];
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
    
    if (host.includes('pornhub.com')) return { key: 'pornhub', label: 'Pornhub' };
    if (host.includes('xvideos.com')) return { key: 'xvideos', label: 'XVideos' };
    if (host.includes('redtube.com')) return { key: 'redtube', label: 'Redtube' };
    if (host.includes('spankbang.com')) return { key: 'spankbang', label: 'SpankBang' };
    if (host.includes('youporn.com')) return { key: 'youporn', label: 'YouPorn' };
    if (host.includes('tiktok.com') || host.includes('douyin.com')) return { key: 'tiktok', label: 'TikTok' };
    if (host.includes('youtube.com') || host.includes('youtu.be')) return { key: 'youtube', label: 'YouTube' };
    if (host.includes('twitter.com') || host.includes('x.com')) return { key: 'twitter', label: 'X (Twitter)' };
    if (host.includes('instagram.com')) return { key: 'instagram', label: 'Instagram' };
    if (host.includes('reddit.com') || host.includes('redd.it')) return { key: 'reddit', label: 'Reddit' };
    if (host.includes('facebook.com') || host.includes('fb.watch')) return { key: 'facebook', label: 'Facebook' };
    if (host.includes('pinterest.com') || host.includes('pin.it')) return { key: 'pinterest', label: 'Pinterest' };
    if (host.includes('twitch.tv')) return { key: 'twitch', label: 'Twitch' };
    if (host.includes('vimeo.com')) return { key: 'vimeo', label: 'Vimeo' };
    if (host.includes('soundcloud.com')) return { key: 'soundcloud', label: 'SoundCloud' };
    if (/\.(mp4|webm|mkv|mov|mp3|m4a|wav)(\?|$)/i.test(url.pathname)) return { key: 'direct', label: 'Direct Media' };
    
    return { key: 'web', label: 'Web Video' };
  } catch {
    return { key: 'unknown', label: 'Desconhecido' };
  }
}

// 1. TikTok via TikWM API (Fast watermark-free MP4 + Photo Mode synthesis to single MP4)
// NOTE: TikWM's own processing takes ~8-10s per video (measured Dec 2026:
// processed_time ~7.9s, total ~8-9.5s), so the timeout must stay well above
// that. The old 8s timeout aborted almost every request, which made ALL
// TikTok downloads fail with 422 (Cobalt instances time out for TikTok;
// yt-dlp falls back to the standalone binary in /tmp — see resolveYtDlpPath).
export async function tryTikTokTikWM(url: string): Promise<ExtractedMedia | null> {
  try {
    const res = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      signal: AbortSignal.timeout(20000)
    });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    if (json?.code === 0 && json?.data) {
      const d = json.data;
      const isPhotoMode = Array.isArray(d.images) && d.images.length > 0;

      // Handle TikTok Photo Mode (carrossel de fotos com música) -> single MP4 video!
      if (isPhotoMode) {
        const photoCount = d.images.length;
        const postId = String(d.id || Date.now());
        const audioTrack = d.music || d.music_info?.play || undefined;
        const duration = d.duration || Math.max(photoCount * 3, 6);
        const slideshowVideoUrl = `/api/slideshow/${postId}.mp4`;

        registerTikTokSlideshow(postId, {
          id: postId,
          title: d.title || `TikTok Carrossel (${photoCount} fotos)`,
          images: d.images,
          audioUrl: audioTrack,
          author: d.author?.nickname || d.author?.unique_id || 'TikTok Creator',
          cover: d.cover || d.images[0],
          sourceUrl: url
        });

        const qualities: MediaQuality[] = [
          {
            quality: '1080p',
            label: `Vídeo MP4 HD (${photoCount} fotos + música original)`,
            url: slideshowVideoUrl
          }
        ];

        return {
          id: postId,
          title: d.title || `TikTok Photo Mode (${photoCount} Fotos)`,
          author: d.author?.nickname || d.author?.unique_id || 'TikTok Creator',
          duration,
          thumbnail: d.cover || d.images[0] || '',
          platform: 'tiktok',
          platformLabel: 'TikTok (Photo Mode)',
          directVideoUrl: slideshowVideoUrl,
          audioUrl: audioTrack,
          qualities,
          views: d.play_count ? `${Number(d.play_count).toLocaleString()} views` : undefined,
          sourceUrl: url,
          isPhotoMode: true,
          photoCount,
          note: `Publicação com ${photoCount} fotografias convertida automaticamente em um único vídeo MP4 de alta definição com áudio sincronizado.`
        };
      }

      const directVideo = d.hdplay || d.play || d.wmplay;
      if (!directVideo) return null;

      const qualities: MediaQuality[] = [];
      if (d.hdplay) qualities.push({ quality: '1080p', label: 'HD 1080p (Sem marca)', url: d.hdplay });
      if (d.play) qualities.push({ quality: '720p', label: 'SD 720p (Sem marca)', url: d.play });
      if (d.wmplay) qualities.push({ quality: 'watermark', label: 'Original com marca', url: d.wmplay });

      return {
        id: d.id || Date.now().toString(),
        title: d.title || 'TikTok Video',
        author: d.author?.nickname || d.author?.unique_id || 'TikTok Creator',
        duration: d.duration || 0,
        thumbnail: d.cover || d.origin_cover || '',
        platform: 'tiktok',
        platformLabel: 'TikTok',
        directVideoUrl: directVideo,
        audioUrl: d.music || undefined,
        qualities: qualities.length > 0 ? qualities : [{ quality: 'hd', label: 'MP4 HD', url: directVideo }],
        views: d.play_count ? `${Number(d.play_count).toLocaleString()} views` : undefined,
        sourceUrl: url
      };
    }
  } catch (err: any) {
    console.warn('[pornhub3.0] TikWM extractor warning:', err?.message || err);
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
          const directUrl = vid.url;
          const qualities: MediaQuality[] = [];

          if (vid.variants && Array.isArray(vid.variants)) {
            for (const variant of vid.variants) {
              if (variant.content_type === 'video/mp4' && variant.url) {
                const bitrateMatch = variant.url.match(/\/vid\/(\d+x\d+)\//);
                const label = bitrateMatch ? bitrateMatch[1] : (variant.bitrate ? `${Math.round(variant.bitrate / 1000)}k` : 'MP4');
                qualities.push({
                  quality: label,
                  label: `MP4 (${label})`,
                  url: variant.url
                });
              }
            }
          }

          return {
            id: tweetId,
            title: tweet.text || 'X / Twitter Video',
            author: tweet.author?.name ? `@${tweet.author.screen_name} (${tweet.author.name})` : (username ? `@${username}` : 'Twitter User'),
            duration: vid.duration ? Math.round(vid.duration / 1000) : 0,
            thumbnail: vid.thumbnail_url || tweet.media?.photos?.[0]?.url || '',
            platform: 'twitter',
            platformLabel: 'X (Twitter)',
            directVideoUrl: directUrl,
            qualities: qualities.length > 0 ? sortQualitiesDescending(qualities) : [{ quality: 'hd', label: 'MP4 HD', url: directUrl }],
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

// 2.1 Dedicated Instagram Extractor (Fast parallel probes + Ultra-IGDL + Snapsave + Cobalt + embed fallback)
export async function tryInstagram(url: string): Promise<ExtractedMedia | null> {
  const match = url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([^/?#&]+)/i);
  const shortcode = match ? match[1] : '';

  // 1. Probe ultra-igdl
  try {
    const ultra = await import('ultra-igdl');
    const client = new (ultra.ultraigdl || (ultra as any).default || ultra)();
    const result = (await client.download(url)) as any;
    if (result && Array.isArray(result.media) && result.media.length > 0) {
      const topMedia = result.media.find((m: any) => m.type === 'video' && m.url) || result.media[0];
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
          qualities: [{ quality: '1080p', label: 'Instagram HD (MP4)', url: topMedia.url }],
          sourceUrl: url
        };
      }
    }
  } catch {}

  // 2. Probe snapsave-media-downloader
  try {
    const snap = await import('snapsave-media-downloader');
    const snapsaveFn = snap.snapsave || (snap as any).default;
    if (typeof snapsaveFn === 'function') {
      const snapRes = (await snapsaveFn(url, { retry: 1, retryDelay: 500 })) as any;
      if (snapRes && snapRes.success && snapRes.data?.media && Array.isArray(snapRes.data.media)) {
        const video = snapRes.data.media.find((m: any) => m.type === 'video' && m.url) || snapRes.data.media[0];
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
            qualities: [{ quality: '1080p', label: 'Instagram HD (MP4)', url: video.url }],
            sourceUrl: url
          };
        }
      }
    }
  } catch {}

  // 3. Probe Cobalt
  try {
    const cobalt = await tryCobalt(url);
    if (cobalt && cobalt.directVideoUrl) return cobalt;
  } catch {}

  // 4. Probe btch-downloader with safe timeout
  try {
    const { igdl } = await import('btch-downloader');
    const igPromise = igdl(url);
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000));
    const res = (await Promise.race([igPromise, timeoutPromise])) as any;

    if (res && res.status && Array.isArray(res.result) && res.result.length > 0) {
      const validMedia = res.result.filter((r: any) => r.url && (r.url.startsWith('http://') || r.url.startsWith('https://')));
      if (validMedia.length > 0) {
        const top = validMedia[0];
        const qualities: MediaQuality[] = validMedia.map((m: any, idx: number) => ({
          quality: `item_${idx + 1}`,
          label: `Mídia ${idx + 1} (Alta Definição)`,
          url: m.url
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
          qualities,
          sourceUrl: url
        };
      }
    }
  } catch {}

  // 5. Embed player with resilient playback and direct app link
  if (shortcode) {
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
export async function tryReddit(url: string): Promise<ExtractedMedia | null> {
  try {
    const cleanUrl = url.split('?')[0].replace(/\/+$/, '');
    const jsonUrl = `${cleanUrl}.json`;
    const res = await fetch(jsonUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      signal: AbortSignal.timeout(6000)
    });
    if (res.ok) {
      const data = (await res.json()) as any;
      const post = data?.[0]?.data?.children?.[0]?.data;
      if (post) {
        const title = post.title || 'Reddit Video';
        const author = post.author ? `u/${post.author}` : 'Reddit User';
        const thumbnail = post.thumbnail && post.thumbnail.startsWith('http') ? post.thumbnail : '';
        const media = post.secure_media || post.media;
        const redditVideo = media?.reddit_video;
        if (redditVideo?.fallback_url) {
          const videoUrl = redditVideo.fallback_url;
          const height = redditVideo.height || 720;
          return {
            id: post.id || Date.now().toString(),
            title,
            author,
            duration: redditVideo.duration || 0,
            thumbnail,
            platform: 'reddit',
            platformLabel: 'Reddit',
            directVideoUrl: videoUrl,
            qualities: [
              { quality: `${height}p`, label: `Reddit HD (${height}p)`, url: videoUrl }
            ],
            sourceUrl: url
          };
        }
      }
    }
  } catch {}
  return null;
}

// 2.3 Dedicated Vimeo Extractor
export async function tryVimeo(url: string): Promise<ExtractedMedia | null> {
  const match = url.match(/vimeo\.com\/(?:channels\/(?:\w+\/)?|groups\/[^\/]*\/videos\/|album\/(?:\d+\/)?video\/|video\/|)(\d+)/);
  if (match) {
    const vimeoId = match[1];
    try {
      const res = await fetch(`https://player.vimeo.com/video/${vimeoId}/config`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        signal: AbortSignal.timeout(6000)
      });
      if (res.ok) {
        const data = (await res.json()) as any;
        const videoInfo = data?.video;
        const files = data?.request?.files?.progressive;
        if (Array.isArray(files) && files.length > 0) {
          const qualities = files.map((f: any) => ({
            quality: f.quality || 'hd',
            label: `Vimeo MP4 (${f.quality || 'HD'})`,
            url: f.url
          }));
          const sorted = sortQualitiesDescending(qualities);
          return {
            id: vimeoId,
            title: videoInfo?.title || 'Vimeo Video',
            author: videoInfo?.owner?.name || 'Vimeo Creator',
            duration: videoInfo?.duration || 0,
            thumbnail: videoInfo?.thumbs?.['640'] || videoInfo?.thumbs?.['1280'] || '',
            platform: 'vimeo',
            platformLabel: 'Vimeo',
            directVideoUrl: sorted[0].url,
            qualities: sorted,
            sourceUrl: url
          };
        }
      }
    } catch {}
  }
  return null;
}


// 3. Cobalt API (Covers YouTube, Instagram, Twitter, TikTok, Reddit, Pinterest, Twitch, Vimeo, SoundCloud)
export async function tryCobalt(url: string, mode: 'auto' | 'audio' = 'auto'): Promise<ExtractedMedia | null> {
  const instances = COBALT_INSTANCES.slice(0, 3);
  
  const queryInstance = async (base: string): Promise<ExtractedMedia> => {
    const res = await fetch(base, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'pornhub3.0-downloader/3.0'
      },
      body: JSON.stringify({
        url,
        // Cobalt's maximum: cap the fallback at 2160p (4K) instead of
        // 1080p, so videos that offer higher resolutions are not
        // needlessly downscaled by the fallback path.
        videoQuality: '2160',
        downloadMode: mode === 'audio' ? 'audio' : 'auto',
        audioFormat: 'mp3'
      }),
      signal: AbortSignal.timeout(2800)
    });

    if (!res.ok) throw new Error('not ok');
    const data = (await res.json()) as any;
    if (data && (data.status === 'tunnel' || data.status === 'redirect' || data.status === 'stream')) {
      const streamUrl = data.url;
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
    const ytdl = await tryYtDlp(url);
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
    }
    if (fs.existsSync('/usr/bin/ffmpeg')) {
      args.push('--ffmpeg-location', '/usr/bin/ffmpeg');
    }
    args.push(...extraArgs);
    args.push(url);

    const { stdout } = await execFileAsync(ytDlpBin, args, { timeout: 25000 });
    return stdout || '';
  };

  const isYouTube = detectPlatform(url).key === 'youtube';
  // Cookies + PO Token together, only for YouTube. Values are never logged.
  const authArgs = isYouTube ? await buildYouTubeAuthArgs(url) : [];
  if (isYouTube) {
    console.log(
      `[pornhub3.0] YouTube auth: cookies=${Boolean(resolveYouTubeCookiesPath())} po_token=${authArgs.some((a) => a.startsWith('youtube:po_token'))}`
    );
  }

  try {
    stdoutData = await runYtDlp(binaryPath, authArgs);
  } catch (err: any) {
    const errText = String(err?.stderr || err?.message || '');
    // Bot-check on the first attempt: retry once with a different player
    // client (keeping cookies, dropping the web-bound PO token). This is
    // the combination that actually downloads from flagged IPs.
    if (isYouTube && /sign in to confirm|not a bot/i.test(errText) && authArgs.length > 0) {
      console.warn('[pornhub3.0] YouTube bot-check on web client, retrying with android_vr client + cookies');
      try {
        stdoutData = await runYtDlp(binaryPath, await buildYouTubeAuthArgsWithClient(url, 'android_vr'));
      } catch {
        // fall through to the standalone-binary retry below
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
    // Video formats ranked best-first (with-audio first, then by height).
    // Declared here so the default URL below works even when yt-dlp
    // returns no formats list at all.
    let ranked: { f: any; hasAudio: boolean }[] = [];

    if (Array.isArray(info.formats)) {
      // Find audio streams
      for (const f of info.formats) {
        if (f.acodec && f.acodec !== 'none' && f.url && (f.protocol === 'https' || f.protocol === 'http')) {
          const abr = f.abr || f.tbr || 0;
          if (abr > bestAudioBitrate) {
            bestAudioBitrate = abr;
            bestAudioUrl = f.url;
          }
        }
      }

      // Collect video streams, one entry per height.
      const validVideoFormats = info.formats.filter((f: any) =>
        f.url &&
        (f.protocol === 'https' || f.protocol === 'http') &&
        (f.vcodec && f.vcodec !== 'none') &&
        f.format_note !== 'storyboard' &&
        f.protocol !== 'mhtml'
      );

      //
      // QUALITY BUG (fixed here): YouTube serves 1080p+ only as video-only
      // DASH streams (acodec 'none') — modern uploads have NO progressive
      // format with audio at all (verified Dec 2026 on Rick Astley:
      // 48 formats, 0 with video+audio; the 2160p/1440p/1080p streams
      // are all silent). The old code picked the highest height
      // regardless of audio, so the default "best quality" download was
      // a SILENT video, while the UI claimed "Áudio Original". It also
      // pushed one entry per mp4 format at the same height, so 1080p
      // appeared 3+ times.
      //
      // Fix: keep a single best entry per height (prefer a stream that
      // already carries audio, then mp4, then highest bitrate), list the
      // with-audio streams FIRST, and only then the video-only ones,
      // labelled "(sem áudio)". The default download is the best stream
      // WITH audio; a video-only stream is used only when no format
      // with audio exists at all, and the media is flagged hasAudio=false
      // so the UI warns instead of promising audio.
      const bestByHeight = new Map<number, { f: any; hasAudio: boolean }>();
      for (const f of validVideoFormats) {
        const height = f.height || (f.resolution ? parseInt(f.resolution.split('x')[1], 10) : 0);
        if (height < 240) continue; // Skip ultra-low quality artifacts
        const hasAudio = Boolean(f.acodec && f.acodec !== 'none');
        const score = (hasAudio ? 100000 : 0) + (f.ext === 'mp4' ? 10000 : 0) + (f.tbr || 0);
        const prev = bestByHeight.get(height);
        const prevScore = prev
          ? ((prev.hasAudio ? 100000 : 0) + (prev.f.ext === 'mp4' ? 10000 : 0) + (prev.f.tbr || 0))
          : -1;
        if (!prev || score > prevScore) bestByHeight.set(height, { f, hasAudio });
      }

      const rankedFormats = [...bestByHeight.values()].sort((a, b) => {
        // With-audio first, then highest resolution.
        if (a.hasAudio !== b.hasAudio) return a.hasAudio ? -1 : 1;
        const ha = a.f.height || 0;
        const hb = b.f.height || 0;
        return hb - ha;
      });
      ranked = rankedFormats;

      for (const { f, hasAudio } of ranked) {
        const height = f.height || (f.resolution ? parseInt(f.resolution.split('x')[1], 10) : 0);
        const resLabel = height ? `${height}p` : f.format_note || 'HD';
        const sizeMb = f.filesize
          ? `${(f.filesize / (1024 * 1024)).toFixed(1)} MB`
          : f.filesize_approx
          ? `~${(f.filesize_approx / (1024 * 1024)).toFixed(1)} MB`
          : undefined;
        rawQualities.push({
          quality: height ? `${height}p` : (f.format_id || 'hd'),
          label: `${resLabel} (${f.ext || 'mp4'})${hasAudio ? ' + Áudio' : ' (sem áudio)'}`,
          url: f.url,
          format: f.ext,
          size: sizeMb,
          hasAudio
        });
      }
    }

    // The list is already in download order: best with-audio first,
    // then video-only by resolution. Do NOT re-sort by height alone —
    // that would put a silent 2160p stream back on top.
    const sortedQualities = rawQualities;

    // Pick the best stream WITH audio for the default download URL.
    const chosen = ranked.length > 0 ? ranked[0] : null;
    const topVideoUrl = chosen ? chosen.f.url : (info.url || '');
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
      qualities: sortedQualities.length > 0 ? sortedQualities : [
        { quality: '1080p', label: 'Full HD 1080p (MP4)', url: topVideoUrl, hasAudio: Boolean(info.acodec && info.acodec !== 'none') }
      ],
      views: info.view_count ? `${Number(info.view_count).toLocaleString()} views` : undefined,
      description: info.description ? info.description.slice(0, 200) : undefined,
      sourceUrl: url,
      // Describe the file actually served (the chosen format), NOT
      // yt-dlp's default merged selection: info.vcodec/acodec describe
      // a merge that never happens on the direct-download path, which
      // made the UI claim H.264 + audio for a silent VP9 file.
      height: chosen?.f.height || info.height || (info.resolution ? parseInt(info.resolution.split('x')[1], 10) : undefined),
      width: chosen?.f.width || info.width || (info.resolution ? parseInt(info.resolution.split('x')[0], 10) : undefined),
      fps: info.fps ? Math.round(info.fps) : undefined,
      filesize: chosen?.f.filesize || chosen?.f.filesize_approx || info.filesize || info.filesize_approx || undefined,
      filesizeText: (() => {
        const s = chosen?.f.filesize || chosen?.f.filesize_approx || info.filesize || info.filesize_approx;
        return s ? `${(s / (1024 * 1024)).toFixed(1)} MB` : undefined;
      })(),
      format: chosen?.f.ext ? chosen.f.ext.toUpperCase() : (info.ext ? info.ext.toUpperCase() : 'MP4'),
      vcodec: chosen?.f.vcodec || undefined,
      acodec: chosen && chosen.f.acodec && chosen.f.acodec !== 'none' ? chosen.f.acodec : undefined,
      hasAudio: chosen ? chosen.hasAudio : Boolean(bestAudioUrl || (info.acodec && info.acodec !== 'none'))
    };
  } catch (parseErr) {
    console.warn('[pornhub3.0] Error parsing yt-dlp output:', parseErr);
    return null;
  }
}

// 5. Direct HTML scraper for Adult sites & Web OpenGraph
export async function tryDirectHtmlScrape(url: string): Promise<ExtractedMedia | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9,pt;q=0.8',
        'Cookie': 'age_verified=1; platform=pc;'
      },
      signal: AbortSignal.timeout(7000)
    });
    if (!res.ok) return null;
    const html = await res.text();
    const platform = detectPlatform(url);

    // Title
    const titleMatch = html.match(/<title>([^<]+)<\/title>/i) || html.match(/<meta property="og:title" content="([^"]+)"/i);
    const rawTitle = titleMatch ? titleMatch[1].replace(/ - Pornhub\.com| - XVIDEOS\.COM| - RedTube/gi, '').trim() : `${platform.label} Media`;

    // Thumbnail
    const thumbMatch = html.match(/<meta property="og:image" content="([^"]+)"/i) ||
                       html.match(/<meta property="twitter:image" content="([^"]+)"/i) ||
                       html.match(/poster="([^"]+)"/i);
    const thumbnail = thumbMatch ? thumbMatch[1] : '';

    // Video streams
    const qualities: MediaQuality[] = [];
    
    // Pornhub mediaDefinitions / flashvars
    const phMatch = html.match(/mediaDefinitions\s*:\s*(\[.+?\])\s*,\s*video_unavailable/s) ||
                    html.match(/flashvars_\d+\s*=\s*(\{.+?\});/s);
    if (phMatch) {
      try {
        const mediaDefs = JSON.parse(phMatch[1]);
        if (Array.isArray(mediaDefs)) {
          for (const item of mediaDefs) {
            if (item.videoUrl && item.format === 'mp4') {
              qualities.push({
                quality: `${item.quality}p`,
                label: `${item.quality}p Full MP4`,
                url: item.videoUrl
              });
            }
          }
        }
      } catch {}
    }

    // XVideos html5player
    const xvHigh = html.match(/html5player\.setVideoUrlHigh\('([^']+)'\)/i);
    const xvLow = html.match(/html5player\.setVideoUrlLow\('([^']+)'\)/i);
    const xvHls = html.match(/html5player\.setVideoHLS\('([^']+)'\)/i);
    if (xvHigh) qualities.push({ quality: '720p', label: 'Alta Definição (720p)', url: xvHigh[1] });
    if (xvLow) qualities.push({ quality: '360p', label: 'Padrão (360p)', url: xvLow[1] });
    if (xvHls && qualities.length === 0) qualities.push({ quality: 'hls', label: 'HLS Stream', url: xvHls[1] });

    // OpenGraph og:video
    const ogVideo = html.match(/<meta property="og:video(?::url)?" content="([^"]+)"/i) ||
                    html.match(/<meta name="twitter:player:stream" content="([^"]+)"/i) ||
                    html.match(/<video[^>]+src="([^"]+)"/i);
    if (ogVideo && qualities.length === 0) {
      qualities.push({ quality: 'hd', label: 'MP4 Video', url: ogVideo[1] });
    }

    if (qualities.length > 0) {
      const sorted = sortQualitiesDescending(qualities);
      return {
        id: Date.now().toString(),
        title: rawTitle,
        author: platform.label,
        duration: 0,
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
  // If height/width/fps not set and directVideoUrl is accessible
  if ((!media.height || !media.fps) && media.directVideoUrl && media.directVideoUrl.startsWith('http')) {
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
  if (!baseHeight) baseHeight = 1080;

  const candidateList = [
    { res: '360p', h: 360 },
    { res: '480p', h: 480 },
    { res: '720p', h: 720 },
    { res: '1080p', h: 1080 },
    { res: '1440p', h: 1440 },
    { res: '2160p', h: 2160 }
  ];

  const available = candidateList
    .filter((c) => c.h <= baseHeight)
    .map((c) => c.res);

  media.availableResolutions = available.length > 0 ? available : ['360p'];
  if (!media.format) media.format = 'MP4';
  if (media.hasAudio === undefined) media.hasAudio = true;

  return media;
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
    const cobalt = await tryCobalt(url);
    if (cobalt) return cobalt;
    const ytdl = await tryYtDlp(url);
    if (ytdl) return ytdl;
  }

  // 2. Instagram: try dedicated Instagram engine (instagram-url-direct, APIs, Cobalt, yt-dlp)
  if (platform.key === 'instagram') {
    const insta = await tryInstagram(url);
    if (insta) return insta;
  }

  // 3. Twitter / X: try FXTwitter / VxTwitter first, then yt-dlp
  if (platform.key === 'twitter') {
    const fx = await tryTwitterFX(url);
    if (fx) return fx;
    const ytdl = await tryYtDlp(url);
    if (ytdl) return ytdl;
  }

  // 4. YouTube: Dedicated multi-tiered resolver (oEmbed + Piped progressive MP4s + Cobalt tunnels)
  if (platform.key === 'youtube') {
    const yt = await tryYouTube(url, requestedMode);
    if (yt) return yt;
  }

  // 5. Reddit: Dedicated JSON extractor + yt-dlp
  if (platform.key === 'reddit') {
    const red = await tryReddit(url);
    if (red) return red;
    const ytdl = await tryYtDlp(url);
    if (ytdl) return ytdl;
  }

  // 6. Vimeo: Dedicated player config + yt-dlp
  if (platform.key === 'vimeo') {
    const vim = await tryVimeo(url);
    if (vim) return vim;
    const ytdl = await tryYtDlp(url);
    if (ytdl) return ytdl;
  }

  // 7. Pornhub & Adult platforms: direct HTML scraper first (gets flashvars/mediaDefinitions), then yt-dlp
  if (['pornhub', 'xvideos', 'redtube', 'spankbang', 'youporn'].includes(platform.key)) {
    const htmlScrape = await tryDirectHtmlScrape(url);
    if (htmlScrape) return htmlScrape;
    const ytdl = await tryYtDlp(url);
    if (ytdl) return ytdl;
  }

  // 8. Cobalt (Great for YouTube, Reddit, Instagram, Pinterest, Vimeo, Twitch)
  const cobaltResult = await tryCobalt(url, requestedMode);
  if (cobaltResult) {
    return cobaltResult;
  }

  // 9. yt-dlp (Strong universal extractor for 1000+ sites)
  const ytdlpResult = await tryYtDlp(url);
  if (ytdlpResult) return ytdlpResult;

  // 10. Generic HTML OpenGraph fallback
  const htmlFallback = await tryDirectHtmlScrape(url);
  if (htmlFallback) return htmlFallback;

  return null;
}

export async function resolveMediaUrl(rawUrl: string, requestedMode: 'auto' | 'audio' = 'auto'): Promise<ExtractedMedia | null> {
  const raw = await resolveMediaRaw(rawUrl, requestedMode);
  if (!raw) return null;
  return enrichMedia(raw);
}
