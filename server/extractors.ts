import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const YTDLP_PATH = path.resolve(process.cwd(), 'bin/yt-dlp');

// Ensure execution permissions on bundled binary
try {
  if (fs.existsSync(YTDLP_PATH)) {
    fs.chmodSync(YTDLP_PATH, 0o755);
  }
} catch (e) {
  console.warn('Could not set permissions on yt-dlp:', e);
}

export interface MediaQuality {
  quality: string;
  label: string;
  url: string;
  format?: string;
  size?: string;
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
  sourceUrl: string;
}

// Cobalt instances list
const COBALT_INSTANCES = [
  'https://co.otomir23.me/',
  'https://cobaltapi.cjs.nz/',
  'https://api.cobalt.tools/'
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
  } catch (err) {
    console.warn('TikWM failed:', err);
  }
  return null;
}

// 2. Twitter / X via FXTwitter API (Fast, structured, up to 1080p)
export async function tryTwitterFX(url: string): Promise<ExtractedMedia | null> {
  try {
    const match = url.match(/(?:twitter|x)\.com\/[^/]+\/status\/(\d+)/i);
    if (!match) return null;
    const tweetId = match[1];
    
    const res = await fetch(`https://api.fxtwitter.com/status/${tweetId}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    const tweet = json?.tweet;
    if (tweet?.media?.videos && tweet.media.videos.length > 0) {
      const vid = tweet.media.videos[0];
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
        author: tweet.author?.name ? `@${tweet.author.screen_name} (${tweet.author.name})` : 'Twitter User',
        duration: vid.duration ? Math.round(vid.duration / 1000) : 0,
        thumbnail: vid.thumbnail_url || tweet.media?.photos?.[0]?.url || '',
        platform: 'twitter',
        platformLabel: 'X (Twitter)',
        directVideoUrl: directUrl,
        qualities: qualities.length > 0 ? qualities : [{ quality: 'hd', label: 'MP4 HD', url: directUrl }],
        views: tweet.views ? `${Number(tweet.views).toLocaleString()} views` : undefined,
        sourceUrl: url
      };
    }
  } catch (err) {
    console.warn('FXTwitter failed:', err);
  }
  return null;
}

// 3. Cobalt API (Covers YouTube, Instagram, Twitter, TikTok, Reddit, Pinterest, Twitch, Vimeo, SoundCloud)
export async function tryCobalt(url: string, mode: 'auto' | 'audio' = 'auto'): Promise<ExtractedMedia | null> {
  for (const base of COBALT_INSTANCES) {
    try {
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
        signal: AbortSignal.timeout(8000)
      });

      if (!res.ok) continue;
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
    } catch {
      continue;
    }
  }
  return null;
}

export function parseYouTubeId(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/)([^"&?\/\s]{11})/i);
  return match ? match[1] : null;
}

// 4. Dedicated YouTube Extractor (Fast oEmbed + Piped progressive MP4s + Cobalt tunnels)
export async function tryYouTube(url: string, mode: 'auto' | 'audio' = 'auto'): Promise<ExtractedMedia | null> {
  const videoId = parseYouTubeId(url);
  if (!videoId) return null;

  let title = 'YouTube Video';
  let author = 'YouTube Creator';
  let thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  // Fetch oEmbed metadata (instant, reliable title & author)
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

  const qualities: MediaQuality[] = [];
  let directVideoUrl = '';
  let audioUrl = '';
  let duration = 0;

  // 1. Try Piped API for direct persistent MP4 stream
  const pipedInstances = [
    'https://api.piped.private.coffee',
    'https://pipedapi.tokhmi.xyz',
    'https://pipedapi.leptons.xyz'
  ];

  for (const pipedBase of pipedInstances) {
    try {
      const pRes = await fetch(`${pipedBase}/streams/${videoId}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(5000)
      });
      if (!pRes.ok) continue;
      const pData = (await pRes.json()) as any;
      if (pData.duration) duration = pData.duration;
      if (pData.title && title === 'YouTube Video') title = pData.title;
      if (pData.uploader && author === 'YouTube Creator') author = pData.uploader;

      // Extract progressive MP4 streams
      if (Array.isArray(pData.videoStreams)) {
        const progressive = pData.videoStreams.filter((s: any) => !s.videoOnly && s.url && s.format === 'MP4');
        for (const s of progressive) {
          qualities.push({
            quality: s.quality || 'HD',
            label: `Direct MP4 (${s.quality || 'HD'})`,
            url: s.url,
            format: 'mp4'
          });
        }
      }

      // Extract audio stream
      if (Array.isArray(pData.audioStreams) && pData.audioStreams.length > 0) {
        audioUrl = pData.audioStreams[0].url;
        qualities.push({
          quality: 'mp3',
          label: 'Áudio Original (High Bitrate)',
          url: audioUrl,
          format: 'mp3'
        });
      }

      if (qualities.length > 0) {
        directVideoUrl = qualities[0].url;
        break;
      }
    } catch {
      continue;
    }
  }

  // 2. Try Cobalt API instances for high-speed tunnel
  try {
    const cobalt = await tryCobalt(url, mode);
    if (cobalt && cobalt.directVideoUrl) {
      if (!directVideoUrl) directVideoUrl = cobalt.directVideoUrl;
      if (mode === 'audio') audioUrl = cobalt.directVideoUrl;
      qualities.unshift({
        quality: mode === 'audio' ? 'mp3-cobalt' : '1080p',
        label: mode === 'audio' ? 'Áudio MP3 (320kbps)' : 'Full HD 1080p (Alta Velocidade)',
        url: cobalt.directVideoUrl,
        format: mode === 'audio' ? 'mp3' : 'mp4'
      });
    }
  } catch {}

  if (directVideoUrl || qualities.length > 0) {
    return {
      id: videoId,
      title,
      author,
      duration,
      thumbnail,
      platform: 'youtube',
      platformLabel: 'YouTube',
      directVideoUrl: directVideoUrl || qualities[0]?.url,
      audioUrl: audioUrl || undefined,
      qualities: qualities.length > 0 ? qualities : [{ quality: 'hd', label: 'YouTube MP4', url: directVideoUrl }],
      youtubeId: videoId,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
      sourceUrl: url
    };
  }

  return null;
}

// 5. yt-dlp Extractor (Ultimate fallback & supports Pornhub, XVideos, Redtube, SpankBang, YouTube, etc.)
export async function tryYtDlp(url: string): Promise<ExtractedMedia | null> {
  try {
    const { stdout } = await execFileAsync(YTDLP_PATH, [
      '-j',
      '--no-warnings',
      '--no-playlist',
      '--socket-timeout', '12',
      '--extractor-args', 'youtube:player_client=android,web',
      url
    ], { timeout: 16000 });

    if (!stdout || !stdout.trim()) return null;
    const info = JSON.parse(stdout);
    const platform = detectPlatform(url);

    // Extract available qualities
    const qualities: MediaQuality[] = [];
    if (Array.isArray(info.formats)) {
      // Find direct progressive mp4 or video formats with direct urls
      const httpFormats = info.formats.filter((f: any) => 
        f.url && 
        (f.protocol === 'https' || f.protocol === 'http') &&
        (f.ext === 'mp4' || f.vcodec !== 'none')
      );

      // Group and sort
      for (const f of httpFormats) {
        const resLabel = f.format_note || (f.height ? `${f.height}p` : f.resolution || f.format_id);
        const sizeMb = f.filesize ? `${(f.filesize / (1024 * 1024)).toFixed(1)} MB` : 
                       f.filesize_approx ? `~${(f.filesize_approx / (1024 * 1024)).toFixed(1)} MB` : undefined;
        
        qualities.push({
          quality: f.height ? `${f.height}p` : f.format_id,
          label: `${resLabel} (${f.ext || 'mp4'})`,
          url: f.url,
          format: f.ext,
          size: sizeMb
        });
      }
    }

    // Direct url
    const directUrl = info.url || (qualities.length > 0 ? qualities[qualities.length - 1].url : '');
    if (!directUrl && qualities.length === 0) return null;

    return {
      id: info.id || Date.now().toString(),
      title: info.title || info.fulltitle || `${platform.label} Video`,
      author: info.uploader || info.channel || info.creator || platform.label,
      duration: info.duration || 0,
      thumbnail: info.thumbnail || (Array.isArray(info.thumbnails) && info.thumbnails.length > 0 ? info.thumbnails[info.thumbnails.length - 1].url : ''),
      platform: platform.key,
      platformLabel: platform.label,
      directVideoUrl: directUrl || qualities[0]?.url,
      qualities: qualities.length > 0 ? qualities : [
        { quality: 'best', label: 'Melhor Qualidade (MP4)', url: directUrl }
      ],
      views: info.view_count ? `${Number(info.view_count).toLocaleString()} views` : undefined,
      description: info.description ? info.description.slice(0, 200) : undefined,
      sourceUrl: url
    };
  } catch (err) {
    console.warn('yt-dlp error:', err);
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
      return {
        id: Date.now().toString(),
        title: rawTitle,
        author: platform.label,
        duration: 0,
        thumbnail,
        platform: platform.key,
        platformLabel: platform.label,
        directVideoUrl: qualities[0].url,
        qualities,
        sourceUrl: url
      };
    }
  } catch (err) {
    console.warn('HTML scrape error:', err);
  }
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
  }

  // 2. Twitter / X: try FXTwitter first
  if (platform.key === 'twitter') {
    const fx = await tryTwitterFX(url);
    if (fx) return fx;
  }

  // 3. YouTube: Dedicated multi-tiered resolver (oEmbed + Piped progressive MP4s + Cobalt tunnels)
  if (platform.key === 'youtube') {
    const yt = await tryYouTube(url, requestedMode);
    if (yt) return yt;
  }

  // 4. Pornhub & Adult platforms: try direct HTML scraper first (gets flashvars/mediaDefinitions), then yt-dlp
  if (['pornhub', 'xvideos', 'redtube', 'spankbang', 'youporn'].includes(platform.key)) {
    const htmlScrape = await tryDirectHtmlScrape(url);
    if (htmlScrape) return htmlScrape;
    const ytdl = await tryYtDlp(url);
    if (ytdl) return ytdl;
  }

  // 4. Cobalt (Great for YouTube, Reddit, Instagram, Pinterest, Vimeo, Twitch)
  const cobaltResult = await tryCobalt(url, requestedMode);
  if (cobaltResult) {
    // If cobalt returned without thumbnail or metadata, try augmenting
    return cobaltResult;
  }

  // 5. yt-dlp (Strong universal extractor)
  const ytdlpResult = await tryYtDlp(url);
  if (ytdlpResult) return ytdlpResult;

  // 6. Generic HTML OpenGraph fallback
  const htmlFallback = await tryDirectHtmlScrape(url);
  if (htmlFallback) return htmlFallback;

  return null;
}
