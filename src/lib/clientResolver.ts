/**
 * Client-Side Direct Media Resolver for DownHub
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
  hasWatermark?: boolean;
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
  // Post de fotos (Photo Mode/carrossel): fotos na ordem + música
  // separada. Sem isto o Photo Mode caía no wmplay/capa como "vídeo".
  mediaType?: 'video' | 'image' | 'audio';
  images?: string[];
  isPhotoMode?: boolean;
}

const COBALT_ENDPOINTS = [
  'https://co.otomir23.me/',
  'https://cobaltapi.cjs.nz/',
  'https://api.cobalt.tools/'
];

// Nenhum extrator pode prender o fallback pra sempre.
const buscarComTeto = (url: string, init?: RequestInit, ms = 12_000) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(ms) });

export function detectPlatformClient(rawUrl: string): { key: string; label: string } {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase();

    const eh = (...dominios: string[]) =>
      dominios.some((d) => host === d || host.endsWith(`.${d}`));
    if (eh('xvideos.com')) return { key: 'xvideos', label: 'XVideos' };
    if (eh('redtube.com')) return { key: 'redtube', label: 'Redtube' };
    if (eh('spankbang.com')) return { key: 'spankbang', label: 'SpankBang' };
    if (eh('youporn.com')) return { key: 'youporn', label: 'YouPorn' };
    if (eh('tiktok.com', 'douyin.com')) return { key: 'tiktok', label: 'TikTok' };
    if (eh('youtube.com', 'youtu.be')) return { key: 'youtube', label: 'YouTube' };
    if (eh('twitter.com', 'x.com')) return { key: 'twitter', label: 'X (Twitter)' };
    if (eh('instagram.com')) return { key: 'instagram', label: 'Instagram' };
    if (eh('reddit.com', 'redd.it')) return { key: 'reddit', label: 'Reddit' };
    if (eh('facebook.com', 'fb.watch', 'fb.com')) return { key: 'facebook', label: 'Facebook' };
    if (eh('pinterest.com', 'pin.it')) return { key: 'pinterest', label: 'Pinterest' };
    if (eh('twitch.tv')) return { key: 'twitch', label: 'Twitch' };
    if (eh('vimeo.com')) return { key: 'vimeo', label: 'Vimeo' };
    if (eh('soundcloud.com')) return { key: 'soundcloud', label: 'SoundCloud' };
    if (/\.(mp4|webm|mkv|mov|m4v|3gp|mp3|m4a|aac|ogg|opus|wav|flac|jpg|jpeg|png|webp|gif|avif)(\?|$)/i.test(url.pathname)) return { key: 'direct', label: 'Direct Media' };

    return { key: 'web', label: 'Web Video' };
  } catch {
    return { key: 'unknown', label: 'Desconhecido' };
  }
}

// 1. TikTok Client Resolver (TikWM has CORS enabled)
async function resolveTikTokClient(url: string): Promise<ClientExtractedMedia | null> {
  try {
    const res = await buscarComTeto(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`);
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    if (json?.code === 0 && json?.data) {
      const d = json.data;
      // Photo Mode: fotos + música separada, NÃO é vídeo. Antes as
      // fotos eram ignoradas e o play/wmplay (slideshow com marca)
      // ou a capa viravam o "vídeo" baixado.
      const fotos: string[] = Array.isArray(d.images)
        ? d.images.filter((u: any) => typeof u === 'string' && u) : [];
      if (fotos.length > 0) {
        return {
          id: d.id || Date.now().toString(),
          title: d.title || 'TikTok Foto',
          author: d.author?.nickname || d.author?.unique_id || 'TikTok Creator',
          duration: d.duration || 0,
          thumbnail: d.cover || fotos[0],
          platform: 'tiktok',
          platformLabel: 'TikTok',
          directVideoUrl: '',
          audioUrl: d.music || undefined,
          qualities: [],
          mediaType: 'image',
          images: fotos,
          isPhotoMode: true,
          sourceUrl: url
        };
      }
      const directVideo = d.hdplay || d.play || d.wmplay;
      if (!directVideo) return null;
      const qualities: ClientMediaQuality[] = [];
      if (d.hdplay) qualities.push({ quality: '1080p', label: 'HD 1080p (Sem marca)', url: d.hdplay });
      if (d.play && d.play !== d.hdplay) qualities.push({ quality: '720p', label: 'SD 720p (Sem marca)', url: d.play });
      // Com marca só entra se for a única opção — nunca vence limpa,
      // nem na lista de qualidades.
      if (d.wmplay && qualities.length === 0) {
        qualities.push({ quality: 'watermark', label: 'Original com marca', url: d.wmplay, hasWatermark: true });
      }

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
        qualities,
        mediaType: 'video',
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

    const res = await buscarComTeto(`https://api.fxtwitter.com/status/${tweetId}`);
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    const tweet = json?.tweet;
    const fotosTweet: string[] = Array.isArray(tweet?.media?.photos)
      ? tweet.media.photos.map((f: any) => f?.url).filter(Boolean) : [];
    if ((!tweet?.media?.videos || tweet.media.videos.length === 0) && fotosTweet.length > 0) {
      return {
        id: tweetId,
        title: tweet.text || 'X / Twitter Foto',
        author: tweet.author?.name ? `@${tweet.author.screen_name} (${tweet.author.name})` : 'Twitter User',
        duration: 0,
        thumbnail: fotosTweet[0],
        platform: 'twitter',
        platformLabel: 'X (Twitter)',
        directVideoUrl: '',
        qualities: [],
        mediaType: 'image',
        images: fotosTweet,
        sourceUrl: url
      };
    }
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

      // Maior bitrate primeiro, sem repetir a mesma URL.
      const vistas = new Set<string>();
      const ordenadas = qualities
        .filter((q) => !vistas.has(q.url) && vistas.add(q.url))
        .sort((a, b) => (parseInt(b.quality) || 0) - (parseInt(a.quality) || 0));
      return {
        id: tweetId,
        title: tweet.text || 'X / Twitter Video',
        author: tweet.author?.name ? `@${tweet.author.screen_name} (${tweet.author.name})` : 'Twitter User',
        duration: vid.duration ? Math.round(vid.duration / 1000) : 0,
        thumbnail: vid.thumbnail_url || tweet.media?.photos?.[0]?.url || '',
        platform: 'twitter',
        platformLabel: 'X (Twitter)',
        directVideoUrl: ordenadas[0]?.url || directUrl,
        qualities: ordenadas.length > 0 ? ordenadas : [{ quality: 'hd', label: 'MP4 HD', url: directUrl }],
        mediaType: 'video',
        images: fotosTweet.length > 0 ? fotosTweet : undefined,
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
    const oembedRes = await buscarComTeto(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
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
      const pRes = await buscarComTeto(`${base}/streams/${videoId}`);
      if (!pRes.ok) continue;
      const pData = (await pRes.json()) as any;
      if (pData.duration) duration = pData.duration;
      if (pData.title && title === 'YouTube Video') title = pData.title;
      if (pData.uploader && author === 'YouTube Creator') author = pData.uploader;

      if (Array.isArray(pData.videoStreams)) {
        const progressive = pData.videoStreams
          .filter((s: any) => !s.videoOnly && s.url && s.format === 'MP4')
          .sort((a: any, b: any) => (parseInt(b.quality) || 0) - (parseInt(a.quality) || 0));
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
        const melhorAudio = [...pData.audioStreams]
          .sort((a: any, b: any) => (b.bitrate || 0) - (a.bitrate || 0))[0];
        audioUrl = melhorAudio.url;
        // Extensão honesta: opus/webm rotulado mp3 não toca na galeria.
        const extAudio = /opus|webm/i.test(melhorAudio.format || melhorAudio.mimeType || '') ? 'opus'
          : /mp4|m4a/i.test(melhorAudio.format || melhorAudio.mimeType || '') ? 'm4a' : 'mp3';
        qualities.push({
          quality: extAudio,
          label: `Áudio ${extAudio.toUpperCase()}`,
          url: audioUrl,
          format: extAudio
        });
      }

      const primeiroVideo = qualities.find((q) => q.format === 'mp4');
      if (primeiroVideo) {
        directVideoUrl = primeiroVideo.url;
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

// 4. Cobalt Client Resolver (For Instagram, Reddit, Facebook, etc.)
async function resolveCobaltClient(url: string, mode: 'auto' | 'audio' = 'auto'): Promise<ClientExtractedMedia | null> {
  const platform = detectPlatformClient(url);

  for (const base of COBALT_ENDPOINTS) {
    try {
      const res = await buscarComTeto(base, {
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
      // Carrossel: picker traz vários itens — antes caía em null e
      // nenhuma foto/vídeo do post baixava por este caminho.
      if (data?.status === 'picker' && Array.isArray(data.picker) && data.picker.length > 0) {
        const fotos = data.picker.filter((i: any) => i?.type === 'photo' && i.url).map((i: any) => i.url);
        const videos = data.picker.filter((i: any) => i?.type !== 'photo' && i?.url);
        if (videos.length === 0 && fotos.length > 0) {
          return {
            id: Date.now().toString(),
            title: `${platform.label} Foto`,
            author: platform.label,
            duration: 0,
            thumbnail: fotos[0],
            platform: platform.key,
            platformLabel: platform.label,
            directVideoUrl: '',
            audioUrl: data.audio || undefined,
            qualities: [],
            mediaType: 'image',
            images: fotos,
            isPhotoMode: platform.key === 'tiktok',
            sourceUrl: url
          };
        }
        if (videos.length > 0) {
          return {
            id: Date.now().toString(),
            title: `${platform.label} Media`,
            author: platform.label,
            duration: 0,
            thumbnail: data.picker[0]?.thumb || fotos[0] || '',
            platform: platform.key,
            platformLabel: platform.label,
            directVideoUrl: videos[0].url,
            audioUrl: data.audio || undefined,
            qualities: videos.map((v: any, i: number) => ({
              quality: `video-${i + 1}`, label: `Vídeo ${i + 1} (MP4)`, url: v.url
            })),
            mediaType: 'video',
            images: fotos.length > 0 ? fotos : undefined,
            sourceUrl: url
          };
        }
      }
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
          // Áudio pedido não vira "vídeo": directVideoUrl vazio e o
          // arquivo mora em audioUrl, rotulado como áudio.
          directVideoUrl: mode === 'audio' ? '' : streamUrl,
          audioUrl: mode === 'audio' ? streamUrl : undefined,
          mediaType: mode === 'audio' ? 'audio' : 'video',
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
    const caminho = (() => { try { return new URL(url).pathname; } catch { return url; } })();
    const ehFoto = /\.(jpg|jpeg|png|webp|gif|avif)$/i.test(caminho);
    const ehAudio = /\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i.test(caminho);
    return {
      id: Date.now().toString(),
      title: 'Direct Media File',
      author: 'Direct Download',
      duration: 0,
      thumbnail: ehFoto ? url : '',
      platform: 'direct',
      platformLabel: 'Direct Link',
      directVideoUrl: ehFoto || ehAudio ? '' : url,
      audioUrl: ehAudio ? url : undefined,
      qualities: ehFoto || ehAudio ? [] : [{ quality: 'original', label: 'Original Media', url }],
      mediaType: ehFoto ? 'image' : ehAudio ? 'audio' : 'video',
      images: ehFoto ? [url] : undefined,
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

  // 4. Cobalt (Adult, Reddit, Instagram, etc.)
  const cobalt = await resolveCobaltClient(url, mode);
  if (cobalt) return cobalt;

  return null;
}
