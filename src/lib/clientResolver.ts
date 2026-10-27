/**
 * Client-Side Direct Media Resolver for pornhub3.0
 * 
 * Works 100% in pure static environments (such as Vercel SPA deployments, Netlify, Cloudflare Pages),
 * completely bypassing server requirements by communicating directly with CORS-enabled public extractors.
 */

export interface ClientMediaQuality {
  quality: string;
  label: string;
  url: string;
  proxyUrl?: string;
  format?: string;
  size?: string;
}

export interface ClientExtractedMedia {
  id: string;
  title: string;
  author: string;
  duration: number;
  thumbnail: string;
  platform: string;
  platformLabel: string;
  directVideoUrl: string;
  proxyVideoUrl?: string;
  audioUrl?: string;
  proxyAudioUrl?: string;
  qualities: ClientMediaQuality[];
  views?: string;
  youtubeId?: string;
  embedUrl?: string;
  sourceUrl: string;
}

const COBALT_ENDPOINTS = [
  'https://co.otomir23.me/',
  'https://cobaltapi.cjs.nz/',
  'https://api.cobalt.tools/'
];

export function detectPlatformClient(rawUrl: string): { key: string; label: string } {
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

// 1. TikTok Client Resolver (TikWM has CORS enabled)
async function resolveTikTokClient(url: string): Promise<ClientExtractedMedia | null> {
  try {
    const res = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`);
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    if (json?.code === 0 && json?.data) {
      const d = json.data;
      const directVideo = d.hdplay || d.play || d.wmplay;
      const qualities: ClientMediaQuality[] = [];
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
  } catch (e) {
    console.warn('[ClientResolver] TikTok failed:', e);
  }
  return null;
}

// 2. Twitter / X Client Resolver (FXTwitter has CORS enabled)
async function resolveTwitterClient(url: string): Promise<ClientExtractedMedia | null> {
  try {
    const match = url.match(/(?:twitter|x)\.com\/[^/]+\/status\/(\d+)/i);
    if (!match) return null;
    const tweetId = match[1];

    const res = await fetch(`https://api.fxtwitter.com/status/${tweetId}`);
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    const tweet = json?.tweet;
    if (tweet?.media?.videos && tweet.media.videos.length > 0) {
      const vid = tweet.media.videos[0];
      const directUrl = vid.url;
      const qualities: ClientMediaQuality[] = [];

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
  } catch (e) {
    console.warn('[ClientResolver] Twitter failed:', e);
  }
  return null;
}

// 3. YouTube Client Resolver (oEmbed + Piped + Cobalt)
async function resolveYouTubeClient(url: string, mode: 'auto' | 'audio' = 'auto'): Promise<ClientExtractedMedia | null> {
  const match = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/)([^"&?\/\s]{11})/i);
  const videoId = match ? match[1] : null;
  if (!videoId) return null;

  let title = 'YouTube Video';
  let author = 'YouTube Creator';
  let thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  try {
    const oembedRes = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
    if (oembedRes.ok) {
      const data = (await oembedRes.json()) as any;
      if (data.title) title = data.title;
      if (data.author_name) author = data.author_name;
      if (data.thumbnail_url) thumbnail = data.thumbnail_url;
    }
  } catch {}

  const qualities: ClientMediaQuality[] = [];
  let directVideoUrl = '';
  let audioUrl = '';
  let duration = 0;

  // Try Piped API
  const pipedInstances = [
    'https://api.piped.private.coffee',
    'https://pipedapi.tokhmi.xyz',
    'https://pipedapi.leptons.xyz'
  ];

  for (const base of pipedInstances) {
    try {
      const pRes = await fetch(`${base}/streams/${videoId}`);
      if (!pRes.ok) continue;
      const pData = (await pRes.json()) as any;
      if (pData.duration) duration = pData.duration;
      if (pData.title && title === 'YouTube Video') title = pData.title;
      if (pData.uploader && author === 'YouTube Creator') author = pData.uploader;

      if (Array.isArray(pData.videoStreams)) {
        const progressive = pData.videoStreams.filter((s: any) => !s.videoOnly && s.url && s.format === 'MP4');
        for (const s of progressive) {
          qualities.push({
            quality: s.quality || 'HD',
            label: `MP4 (${s.quality || 'HD'})`,
            url: s.url,
            format: 'mp4'
          });
        }
      }

      if (Array.isArray(pData.audioStreams) && pData.audioStreams.length > 0) {
        audioUrl = pData.audioStreams[0].url;
        qualities.push({
          quality: 'mp3',
          label: 'Áudio MP3 / M4A',
          url: audioUrl,
          format: 'mp3'
        });
      }

      if (qualities.length > 0) {
        directVideoUrl = qualities[0].url;
        break;
      }
    } catch {}
  }

  // Try Cobalt fallback
  if (qualities.length === 0) {
    const cobalt = await resolveCobaltClient(url, mode);
    if (cobalt && cobalt.directVideoUrl) {
      directVideoUrl = cobalt.directVideoUrl;
      qualities.push({
        quality: '1080p',
        label: 'Full HD 1080p (Cobalt)',
        url: cobalt.directVideoUrl
      });
    }
  }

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

// 4. Cobalt Client Resolver (For Pornhub, Instagram, Reddit, Facebook, etc.)
async function resolveCobaltClient(url: string, mode: 'auto' | 'audio' = 'auto'): Promise<ClientExtractedMedia | null> {
  const platform = detectPlatformClient(url);

  for (const base of COBALT_ENDPOINTS) {
    try {
      const res = await fetch(base, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          url,
          videoQuality: '1080',
          downloadMode: mode === 'audio' ? 'audio' : 'auto',
          audioFormat: 'mp3'
        })
      });

      if (!res.ok) continue;
      const data = (await res.json()) as any;
      if (data && (data.status === 'tunnel' || data.status === 'redirect' || data.status === 'stream')) {
        const streamUrl = data.url;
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
    } catch {}
  }
  return null;
}

// Main Client Fallback Resolver
export async function resolveClientDirect(rawUrl: string, mode: 'auto' | 'audio' = 'auto'): Promise<ClientExtractedMedia | null> {
  const url = rawUrl.trim();
  const platform = detectPlatformClient(url);

  // Direct media link
  if (platform.key === 'direct') {
    return {
      id: Date.now().toString(),
      title: 'Direct Media File',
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

  // 1. TikTok
  if (platform.key === 'tiktok') {
    const tt = await resolveTikTokClient(url);
    if (tt) return tt;
  }

  // 2. Twitter / X
  if (platform.key === 'twitter') {
    const tw = await resolveTwitterClient(url);
    if (tw) return tw;
  }

  // 3. YouTube
  if (platform.key === 'youtube') {
    const yt = await resolveYouTubeClient(url, mode);
    if (yt) return yt;
  }

  // 4. Cobalt (Pornhub, Adult, Reddit, Instagram, etc.)
  const cobalt = await resolveCobaltClient(url, mode);
  if (cobalt) return cobalt;

  return null;
}
