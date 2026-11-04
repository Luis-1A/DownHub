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

export interface MediaQuality {
  quality: string;
  label: string;
  url: string;
  proxyUrl?: string;
  format?: string;
  size?: string;
  height?: number;
  width?: number;
  fps?: number;
  hasAudio?: boolean;
  bitrate?: number;
  vcodec?: string;
  acodec?: string;
  tier?: 'auto' | 'max' | '1080p' | '720p' | '480p' | '360p' | 'other';
  isAvailable?: boolean;
  isOriginal?: boolean;
}

export interface AvailableQualityTiers {
  auto: boolean;
  max: boolean;
  maxLabel: string;
  maxHeight: number;
  p1080: boolean;
  p720: boolean;
  p480: boolean;
  p360: boolean;
}

export function sortQualitiesDescending(qualities: MediaQuality[]): MediaQuality[] {
  const getScore = (q: MediaQuality) => {
    if (q.height) return q.height;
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
  // Enhanced media specs
  maxHeight?: number;
  maxWidth?: number;
  fps?: number;
  hasAudio?: boolean;
  audioBitrate?: string;
  audioCodec?: string;
  videoCodec?: string;
  estimatedSize?: string;
  availableTiers?: AvailableQualityTiers;
}

export function enrichMediaTiers(media: ExtractedMedia): ExtractedMedia {
  let maxHeight = media.maxHeight || 0;
  let maxWidth = media.maxWidth || 0;
  let maxFps = media.fps || 0;
  let hasAudio = media.hasAudio ?? (Boolean(media.audioUrl) || media.qualities.some((q) => q.hasAudio !== false));
  let detectedVcodec = media.videoCodec || '';
  let detectedAcodec = media.audioCodec || '';

  // Scan all provided qualities
  for (const q of media.qualities) {
    const hMatch = q.quality.match(/(\d{3,4})p?/i) || q.label.match(/(\d{3,4})p?/i);
    const h = q.height || (hMatch ? parseInt(hMatch[1], 10) : 0);
    if (h > maxHeight) maxHeight = h;

    const wMatch = q.label.match(/(\d{3,4})x(\d{3,4})/i);
    const w = q.width || (wMatch ? parseInt(wMatch[1], 10) : 0);
    if (w > maxWidth) maxWidth = w;

    if (q.fps && q.fps > maxFps) maxFps = q.fps;
    if (q.hasAudio) hasAudio = true;
    if (q.vcodec && !detectedVcodec) detectedVcodec = q.vcodec;
    if (q.acodec && !detectedAcodec) detectedAcodec = q.acodec;
  }

  // Safe fallback if not parsed
  if (maxHeight === 0) {
    const text = (media.qualities.map((q) => `${q.quality} ${q.label}`).join(' ') + ' ' + media.title).toLowerCase();
    if (text.includes('4k') || text.includes('2160')) maxHeight = 2160;
    else if (text.includes('2k') || text.includes('1440')) maxHeight = 1440;
    else if (text.includes('1080') || text.includes('full hd') || text.includes('fhd')) maxHeight = 1080;
    else if (text.includes('720') || text.includes('hd')) maxHeight = 720;
    else if (text.includes('480')) maxHeight = 480;
    else if (text.includes('360')) maxHeight = 360;
    else maxHeight = 720;
  }

  // Width calculation if missing
  if (maxWidth === 0 && maxHeight > 0) {
    maxWidth = Math.round(maxHeight * (16 / 9));
  }

  const has1080 = maxHeight >= 1080;
  const has720 = maxHeight >= 720;
  const has480 = maxHeight >= 480;
  const has360 = maxHeight >= 360;
  const isHigherThan1080 = maxHeight > 1080;

  const maxLabel = isHigherThan1080
    ? (maxHeight >= 2160 ? '4K Ultra HD (2160p)' : `${maxHeight}p (2K Quad HD)`)
    : (maxHeight >= 1080 ? 'Full HD (1080p)' : (maxHeight >= 720 ? 'HD (720p)' : `${maxHeight}p`));

  const availableTiers: AvailableQualityTiers = {
    auto: true,
    max: true,
    maxLabel: `${maxLabel}${maxFps && maxFps > 30 ? ` ${maxFps}fps` : ''}`,
    maxHeight,
    p1080: has1080,
    p720: has720,
    p480: has480,
    p360: has360
  };

  // Estimate file size if missing based on duration
  let estimatedSize = media.estimatedSize || '';
  if (!estimatedSize) {
    if (media.duration && media.duration > 0) {
      const mbps = maxHeight >= 2160 ? 12.0 : maxHeight >= 1440 ? 6.0 : maxHeight >= 1080 ? 3.0 : maxHeight >= 720 ? 1.6 : 0.8;
      const mb = (media.duration * mbps) / 8;
      estimatedSize = `~${mb.toFixed(1)} MB`;
    } else {
      estimatedSize = media.qualities[0]?.size || '~18 MB';
    }
  }

  const updatedQualities = media.qualities.map((q) => {
    const h = q.height || parseInt((q.quality.match(/\d+/) || ['0'])[0], 10);
    let tier: MediaQuality['tier'] = 'other';
    if (h >= 1440) tier = 'max';
    else if (h >= 1080) tier = '1080p';
    else if (h >= 720) tier = '720p';
    else if (h >= 480) tier = '480p';
    else if (h >= 360) tier = '360p';

    return {
      ...q,
      tier,
      height: q.height || (h > 0 ? h : undefined),
      fps: q.fps || (maxFps > 0 ? maxFps : undefined),
      hasAudio: q.hasAudio ?? hasAudio,
      isAvailable: true
    };
  });

  return {
    ...media,
    maxHeight,
    maxWidth,
    fps: maxFps || (maxHeight >= 720 ? 30 : undefined),
    hasAudio,
    audioBitrate: '320 kbps (Alta Definição)',
    audioCodec: detectedAcodec || 'AAC',
    videoCodec: detectedVcodec || 'H.264',
    estimatedSize,
    availableTiers,
    qualities: updatedQualities
  };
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
        const width = f.width || (f.resolution ? parseInt(f.resolution.split('x')[0], 10) : 0);
        const fps = f.fps ? Math.round(f.fps) : undefined;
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
            label: `${resLabel}${fps && fps > 30 ? ` ${fps}fps` : ''} (${f.ext || 'mp4'})${f.acodec && f.acodec !== 'none' ? ' + Áudio' : ''}`,
            url: f.url,
            format: f.ext,
            size: sizeMb,
            height,
            width,
            fps,
            vcodec: f.vcodec,
            acodec: f.acodec,
            hasAudio: Boolean((f.acodec && f.acodec !== 'none') || bestAudioUrl)
          });
        }
      }
    }

    // Sort descending so highest resolution (1080p / 720p) is always FIRST
    const sortedQualities = sortQualitiesDescending(rawQualities);

    // Pick top resolution for direct video URL
    const topVideoUrl = sortedQualities.length > 0 ? sortedQualities[0].url : (info.url || '');
    if (!topVideoUrl && sortedQualities.length === 0) return null;

    const detectedFps = info.fps || (sortedQualities[0] && sortedQualities[0].fps);
    const maxHeight = sortedQualities[0]?.height || info.height || 0;
    const maxWidth = sortedQualities[0]?.width || info.width || 0;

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
        { quality: '1080p', label: 'Full HD 1080p (MP4)', url: topVideoUrl }
      ],
      views: info.view_count ? `${Number(info.view_count).toLocaleString()} views` : undefined,
      description: info.description ? info.description.slice(0, 200) : undefined,
      maxHeight,
      maxWidth,
      fps: detectedFps ? Math.round(detectedFps) : undefined,
      hasAudio: Boolean(bestAudioUrl || sortedQualities.some((q) => q.hasAudio)),
      sourceUrl: url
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

// Master Resolve Function: Runs the fastest targeted strategy first, then falls back
export async function resolveMediaUrl(rawUrl: string, requestedMode: 'auto' | 'audio' = 'auto'): Promise<ExtractedMedia | null> {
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
