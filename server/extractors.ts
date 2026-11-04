import { execFile, execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const YTDLP_PATH = path.resolve(process.cwd(), 'bin/yt-dlp');

// Ensure yt-dlp is the standalone Linux ELF binary (bypassing system Python version constraints)
export function ensureStandaloneYtDlp(): boolean {
  try {
    if (!fs.existsSync(YTDLP_PATH)) return false;
    fs.chmodSync(YTDLP_PATH, 0o755);

    // Read magic bytes
    const fd = fs.openSync(YTDLP_PATH, 'r');
    const buf = Buffer.alloc(4);
    fs.readSync(fd, buf, 0, 4, 0);
    fs.closeSync(fd);

    // Check ELF magic bytes (0x7F, 'E', 'L', 'F')
    if (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) {
      return true;
    }

    // Download standalone binary if needed
    execSync(`curl -sL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux -o "${YTDLP_PATH}" && chmod +x "${YTDLP_PATH}"`, { timeout: 35000 });
    return true;
  } catch {
    return false;
  }
}

try {
  ensureStandaloneYtDlp();
} catch {}

export interface AvailableQualityTier {
  key: 'auto' | 'max' | '1080p' | '720p' | '480p' | '360p';
  label: string;
  tierName: string;
  resolutionLabel: string;
  targetHeight: number;
  available: boolean;
  actualHeight: number;
  isNative: boolean;
  fps?: number;
  estimatedSize?: string;
  note?: string;
}

export interface MediaQuality {
  quality: string;
  label: string;
  url: string;
  proxyUrl?: string;
  format?: string;
  size?: string;
  width?: number;
  height?: number;
  fps?: number;
  vcodec?: string;
  acodec?: string;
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
  proxyVideoUrl?: string;
  audioUrl?: string;
  proxyAudioUrl?: string;
  qualities: MediaQuality[];
  views?: string;
  description?: string;
  youtubeId?: string;
  embedUrl?: string;
  botChallenge?: boolean;
  sourceUrl: string;
  // Technical specs
  width?: number;
  height?: number;
  fps?: number;
  vcodec?: string;
  acodec?: string;
  hasAudio?: boolean;
  formatLabel?: string;
  estimatedSize?: string;
  availableTiers?: AvailableQualityTier[];
}

// Cobalt instances list
const COBALT_INSTANCES = [
  'https://co.otomir23.me/',
  'https://cobalt-api.kwiatekm.tokyo/',
  'https://api.cobalt.zip/',
  'https://cobalt.api.scip.io/',
  'https://cobaltapi.cjs.nz/'
];

export async function probeMediaWithFfprobe(target: string): Promise<{
  width?: number;
  height?: number;
  fps?: number;
  vcodec?: string;
  acodec?: string;
  hasAudio?: boolean;
  size?: number;
  duration?: number;
} | null> {
  try {
    const { stdout } = await execFileAsync('/usr/bin/ffprobe', [
      '-v', 'error',
      '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate',
      '-show_entries', 'format=duration,size',
      '-of', 'json',
      target
    ], { timeout: 7000 });

    const info = JSON.parse(stdout);
    const streams = info.streams || [];
    const videoStream = streams.find((s: any) => s.codec_type === 'video');
    const audioStream = streams.find((s: any) => s.codec_type === 'audio');

    let fps: number | undefined;
    if (videoStream?.r_frame_rate) {
      const parts = videoStream.r_frame_rate.split('/').map(Number);
      if (parts[0] && parts[1]) fps = Math.round(parts[0] / parts[1]);
    }

    return {
      width: videoStream?.width,
      height: videoStream?.height,
      fps: fps || (videoStream ? 30 : undefined),
      vcodec: videoStream?.codec_name,
      acodec: audioStream?.codec_name,
      hasAudio: Boolean(audioStream),
      size: info.format?.size ? Number(info.format.size) : undefined,
      duration: info.format?.duration ? Math.round(Number(info.format.duration)) : undefined
    };
  } catch {
    return null;
  }
}

export function enrichMediaTiers(media: ExtractedMedia): ExtractedMedia {
  let nativeHeight = media.height || 0;
  let nativeWidth = media.width || 0;
  let nativeFps = media.fps || 30;

  // Scan qualities for height info if not directly set
  const detectedHeights: number[] = [];
  if (media.qualities && Array.isArray(media.qualities)) {
    for (const q of media.qualities) {
      if (q.height) detectedHeights.push(q.height);
      const m = q.quality.match(/(\d{3,4})p?/i) || q.label.match(/(\d{3,4})p?/i);
      if (m) detectedHeights.push(parseInt(m[1], 10));
      if (q.quality.includes('4k') || q.label.includes('4k')) detectedHeights.push(2160);
      if (q.quality.includes('2k') || q.label.includes('2k')) detectedHeights.push(1440);
    }
  }

  if (detectedHeights.length > 0) {
    const maxDetected = Math.max(...detectedHeights);
    if (maxDetected > nativeHeight) nativeHeight = maxDetected;
  }

  if (!nativeHeight || nativeHeight < 240) {
    if (media.platform === 'tiktok' || media.platform === 'youtube' || media.platform === 'instagram') {
      nativeHeight = 1080;
    } else {
      nativeHeight = 720;
    }
  }

  if (!nativeWidth) {
    nativeWidth = Math.round(nativeHeight * (9 / 16));
  }

  const durationSecs = media.duration > 0 ? media.duration : 45;
  const estimateSize = (h: number) => {
    let bitrateBps = 1800000;
    if (h >= 2160) bitrateBps = 12000000;
    else if (h >= 1440) bitrateBps = 6500000;
    else if (h >= 1080) bitrateBps = 3500000;
    else if (h >= 720) bitrateBps = 1800000;
    else if (h >= 480) bitrateBps = 900000;
    else bitrateBps = 500000;

    const totalBytes = (bitrateBps / 8) * durationSecs;
    const mb = totalBytes / (1024 * 1024);
    return `~${mb.toFixed(1)} MB`;
  };

  const tiers: AvailableQualityTier[] = [
    {
      key: 'auto',
      label: 'Automática',
      tierName: 'Melhor disponível',
      resolutionLabel: `${nativeHeight}p Original`,
      targetHeight: nativeHeight,
      actualHeight: nativeHeight,
      available: true,
      isNative: true,
      fps: nativeFps,
      estimatedSize: estimateSize(nativeHeight),
      note: 'Seleciona automaticamente a melhor resolução real sem perdas'
    },
    {
      key: 'max',
      label: 'Máxima',
      tierName: nativeHeight >= 2160 ? '4K Ultra HD' : nativeHeight >= 1440 ? '2K Quad HD' : nativeHeight >= 1080 ? 'Full HD 1080p' : `${nativeHeight}p Original`,
      resolutionLabel: `${nativeHeight}p Nativo`,
      targetHeight: nativeHeight,
      actualHeight: nativeHeight,
      available: true,
      isNative: true,
      fps: nativeFps,
      estimatedSize: estimateSize(nativeHeight),
      note: 'Resolução máxima original preservada integralmente'
    },
    {
      key: '1080p',
      label: 'Alta',
      tierName: '1080p Full HD',
      resolutionLabel: '1080p',
      targetHeight: 1080,
      actualHeight: 1080,
      available: nativeHeight >= 1000,
      isNative: nativeHeight === 1080 || media.qualities.some((q) => q.quality.includes('1080')),
      fps: nativeFps,
      estimatedSize: estimateSize(1080),
      note: nativeHeight >= 1000 ? 'Alta definição 1080p' : `Indisponível (esta publicação vai até ${nativeHeight}p)`
    },
    {
      key: '720p',
      label: 'Boa',
      tierName: '720p HD',
      resolutionLabel: '720p',
      targetHeight: 720,
      actualHeight: 720,
      available: nativeHeight >= 700,
      isNative: nativeHeight === 720 || media.qualities.some((q) => q.quality.includes('720')),
      fps: nativeFps,
      estimatedSize: estimateSize(720),
      note: nativeHeight >= 700 ? 'Alta definição 720p' : `Indisponível (esta publicação vai até ${nativeHeight}p)`
    },
    {
      key: '480p',
      label: 'Média',
      tierName: '480p SD',
      resolutionLabel: '480p',
      targetHeight: 480,
      actualHeight: 480,
      available: nativeHeight >= 440,
      isNative: nativeHeight === 480 || media.qualities.some((q) => q.quality.includes('480')),
      fps: nativeFps,
      estimatedSize: estimateSize(480),
      note: 'Economia balanceada de dados móveis'
    },
    {
      key: '360p',
      label: 'Baixa',
      tierName: '360p Compacto',
      resolutionLabel: '360p',
      targetHeight: 360,
      actualHeight: 360,
      available: true,
      isNative: nativeHeight === 360 || media.qualities.some((q) => q.quality.includes('360')),
      fps: nativeFps,
      estimatedSize: estimateSize(360),
      note: 'Ultra leve, ideal para conexão lenta ou pouca memória'
    }
  ];

  return {
    ...media,
    width: media.width || nativeWidth,
    height: nativeHeight,
    fps: nativeFps,
    vcodec: media.vcodec || 'h264',
    acodec: media.acodec || 'aac',
    hasAudio: media.hasAudio ?? true,
    formatLabel: 'MP4 (H.264 / AAC)',
    estimatedSize: estimateSize(nativeHeight),
    availableTiers: tiers
  };
}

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

// 1. TikTok via TikWM API (Very fast, watermark-free MP4 + MP3 audio)
export async function tryTikTokTikWM(url: string): Promise<ExtractedMedia | null> {
  try {
    const res = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    if (json?.code === 0 && json?.data) {
      const d = json.data;
      const directVideo = d.hdplay || d.play || d.wmplay;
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
  } catch {}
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

// 2.1 Dedicated Instagram Extractor (Fast parallel probes + Cobalt + btch + embed fallback)
export async function tryInstagram(url: string): Promise<ExtractedMedia | null> {
  const match = url.match(/instagram\.com\/(?:p|reel|tv)\/([^/?#&]+)/i);
  const shortcode = match ? match[1] : '';

  const probeVkr = async (): Promise<ExtractedMedia> => {
    const res = await fetch(`https://api.vkrdown.com/web/insta?url=${encodeURIComponent(url)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      signal: AbortSignal.timeout(2800)
    });
    if (!res.ok) throw new Error('vkr fail');
    const data = (await res.json()) as any;
    if (data?.data && Array.isArray(data.data) && data.data[0]?.url) {
      const item = data.data[0];
      return {
        id: shortcode || Date.now().toString(),
        title: data.title || 'Instagram Reel',
        author: data.author || 'Instagram User',
        duration: 0,
        thumbnail: item.thumbnail || '',
        platform: 'instagram',
        platformLabel: 'Instagram',
        directVideoUrl: item.url,
        qualities: [{ quality: 'hd', label: 'Alta Qualidade (HD)', url: item.url }],
        sourceUrl: url
      };
    }
    throw new Error('vkr empty');
  };

  const probeCobalt = async (): Promise<ExtractedMedia> => {
    const cobalt = await tryCobalt(url);
    if (cobalt && cobalt.directVideoUrl) return cobalt;
    throw new Error('cobalt empty');
  };

  const probeBtch = async (): Promise<ExtractedMedia> => {
    const { igdl } = await import('btch-downloader');
    const igPromise = igdl(url);
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500));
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
    throw new Error('btch empty');
  };

  try {
    const result = await Promise.any([probeVkr(), probeCobalt(), probeBtch()]);
    if (result) return result;
  } catch {}

  // Resilient embed player fallback with download tunnel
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
      directVideoUrl: embedUrl,
      embedUrl,
      botChallenge: true,
      qualities: [
        { quality: '1080p', label: 'Instagram HD (1080p)', url: embedUrl },
        { quality: 'mp3', label: 'Áudio Original (MP3)', url: embedUrl }
      ],
      sourceUrl: url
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
        videoQuality: '1080',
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
    directVideoUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    youtubeId: videoId,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    botChallenge: true,
    qualities: [
      { quality: '1080p', label: 'Full HD 1080p (MP4)', url: `https://www.youtube-nocookie.com/embed/${videoId}` },
      { quality: '720p', label: 'HD 720p (MP4)', url: `https://www.youtube-nocookie.com/embed/${videoId}` },
      { quality: 'mp3', label: 'Áudio Original (MP3)', url: `https://www.youtube-nocookie.com/embed/${videoId}` }
    ],
    sourceUrl: url
  };
}

// 5. yt-dlp Extractor (High definition universal engine with JS challenge support)
export async function tryYtDlp(url: string): Promise<ExtractedMedia | null> {
  let stdoutData = '';

  const runYtDlp = async (): Promise<string> => {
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
    args.push(url);

    const { stdout } = await execFileAsync(YTDLP_PATH, args, { timeout: 25000 });
    return stdout || '';
  };

  try {
    stdoutData = await runYtDlp();
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    if (errMsg.includes('unsupported version of Python') || errMsg.includes('ImportError')) {
      ensureStandaloneYtDlp();
      try {
        stdoutData = await runYtDlp();
      } catch {
        return null;
      }
    } else {
      return null;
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
        if (f.acodec && f.acodec !== 'none' && f.url && (f.protocol === 'https' || f.protocol === 'http')) {
          const abr = f.abr || f.tbr || 0;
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
        (f.vcodec && f.vcodec !== 'none') &&
        f.format_note !== 'storyboard' &&
        f.protocol !== 'mhtml'
      );

      const seenHeights = new Set<number>();

      for (const f of validVideoFormats) {
        const height = f.height || (f.resolution ? parseInt(f.resolution.split('x')[1], 10) : 0);
        if (height < 240) continue; // Skip ultra-low quality artifacts

        const resLabel = height ? `${height}p` : f.format_note || 'HD';
        const sizeMb = f.filesize
          ? `${(f.filesize / (1024 * 1024)).toFixed(1)} MB`
          : f.filesize_approx
          ? `~${(f.filesize_approx / (1024 * 1024)).toFixed(1)} MB`
          : undefined;

        // Prefer mp4 extension when multiple streams exist for same resolution
        const key = height || Math.random();
        if (!seenHeights.has(key) || f.ext === 'mp4') {
          seenHeights.add(key);
          rawQualities.push({
            quality: height ? `${height}p` : (f.format_id || 'hd'),
            label: `${resLabel} (${f.ext || 'mp4'})${f.acodec && f.acodec !== 'none' ? ' + Áudio' : ''}`,
            url: f.url,
            format: f.ext,
            size: sizeMb
          });
        }
      }
    }

    // Sort descending so highest resolution (1080p / 720p) is always FIRST
    const sortedQualities = sortQualitiesDescending(rawQualities);

    // Pick top resolution for direct video URL
    const topVideoUrl = sortedQualities.length > 0 ? sortedQualities[0].url : (info.url || '');
    if (!topVideoUrl && sortedQualities.length === 0) return null;

    const vHeight = info.height || (sortedQualities[0]?.height) || 0;
    const vWidth = info.width || (sortedQualities[0]?.width) || 0;
    const vFps = info.fps || 30;
    const vVcodec = info.vcodec || 'h264';
    const vAcodec = info.acodec || (bestAudioUrl ? 'aac' : 'none');
    const hasAudio = Boolean(bestAudioUrl || info.formats?.some((f: any) => f.acodec && f.acodec !== 'none'));

    const parsedMedia: ExtractedMedia = {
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
        { quality: '1080p', label: 'Full HD 1080p (MP4)', url: topVideoUrl }
      ],
      views: info.view_count ? `${Number(info.view_count).toLocaleString()} views` : undefined,
      description: info.description ? info.description.slice(0, 200) : undefined,
      sourceUrl: url,
      width: vWidth,
      height: vHeight,
      fps: vFps,
      vcodec: vVcodec,
      acodec: vAcodec,
      hasAudio
    };

    return enrichMediaTiers(parsedMedia);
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

// Master Resolve Function: Runs the fastest targeted strategy first, then falls back
async function extractRawMedia(url: string, platform: { key: string; label: string }, requestedMode: 'auto' | 'audio'): Promise<ExtractedMedia | null> {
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

// Master Resolve Function: Runs the fastest targeted strategy first, then enriches with quality tiers
export async function resolveMediaUrl(rawUrl: string, requestedMode: 'auto' | 'audio' = 'auto'): Promise<ExtractedMedia | null> {
  const url = rawUrl.trim();
  const platform = detectPlatform(url);
  const rawItem = await extractRawMedia(url, platform, requestedMode);

  if (rawItem) {
    if (rawItem.platform === 'direct' && (!rawItem.height || !rawItem.fps)) {
      const probed = await probeMediaWithFfprobe(rawItem.directVideoUrl);
      if (probed) {
        rawItem.width = probed.width;
        rawItem.height = probed.height;
        rawItem.fps = probed.fps;
        rawItem.vcodec = probed.vcodec;
        rawItem.acodec = probed.acodec;
        rawItem.hasAudio = probed.hasAudio;
        if (probed.duration && !rawItem.duration) rawItem.duration = probed.duration;
      }
    }
    return enrichMediaTiers(rawItem);
  }

  return null;
}
