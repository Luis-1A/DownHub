import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Download,
  Play,
  Pause,
  Film,
  Music,
  Link2,
  Clipboard,
  Check,
  Trash2,
  History,
  Layers,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  X,
  Volume2,
  VolumeX,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileVideo,
  ArrowRight,
  Sparkles
} from 'lucide-react';

const REDES: Record<string, string> = {
  'tiktok.com': 'TikTok',
  'douyin.com': 'TikTok',
  'youtube.com': 'YouTube',
  'youtu.be': 'YouTube',
  'instagram.com': 'Instagram',
  'twitter.com': 'X (Twitter)',
  'x.com': 'X (Twitter)',
  'pornhub.com': 'Pornhub',
  'xvideos.com': 'XVideos',
  'redtube.com': 'RedTube',
  'spankbang.com': 'SpankBang',
  'youporn.com': 'YouPorn',
  'reddit.com': 'Reddit',
  'facebook.com': 'Facebook',
  'vimeo.com': 'Vimeo',
  'pinterest.com': 'Pinterest',
  'twitch.tv': 'Twitch'
};

function detectarRede(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^(www|vt|vm|m)\./, '');
    const chave = Object.keys(REDES).find((d) => host.endsWith(d));
    return chave ? REDES[chave] : '';
  } catch {
    return '';
  }
}
import {
  testFirebaseConnection,
  saveDownloadToFirestore,
  fetchDownloadsFromFirestore,
  deleteDownloadFromFirestore,
  autoCleanupFirestore,
  clearAllFirestoreDownloads,
  type CloudDownloadRecord
} from './lib/firebase.ts';
import { resolveClientDirect } from './lib/clientResolver.ts';

interface MediaQuality {
  quality: string;
  label: string;
  url: string;
  proxyUrl?: string;
  format?: string;
  size?: string;
}

interface ExtractedMedia {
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
  qualities: MediaQuality[];
  views?: string;
  youtubeId?: string;
  embedUrl?: string;
  botChallenge?: boolean;
  sourceUrl: string;
}

interface HistoryItem {
  id: string;
  title: string;
  platform: string;
  platformLabel: string;
  thumbnail: string;
  url: string;
  downloadUrl: string;
  timestamp: number;
  format: 'video' | 'audio';
  cloudSynced?: boolean;
}

// Supported platforms list with genuine engine support
const PRIMARY_PLATFORMS = [
  { name: 'Pornhub', key: 'pornhub', sample: 'https://www.pornhub.com/view_video.php?viewkey=6ac55fc0d74e3', badge: 'PH' },
  { name: 'XVideos', key: 'xvideos', sample: 'https://www.xvideos.com/video.omiiaic590f/sneaky_quiet_sex_with_sister_s_best_friend', badge: 'XV' },
  { name: 'TikTok', key: 'tiktok', sample: 'https://vt.tiktok.com/ZSgV5fY7m/', badge: 'TT' },
  { name: 'YouTube', key: 'youtube', sample: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', badge: 'YT' },
  { name: 'Instagram', key: 'instagram', sample: 'https://www.instagram.com/reels/', badge: 'IG' },
  { name: 'Direct MP4', key: 'direct', sample: 'https://www.w3schools.com/html/mov_bbb.mp4', badge: 'MP4' },
  { name: 'Vimeo', key: 'vimeo', sample: 'https://vimeo.com/76979871', badge: 'VM' },
  { name: 'X / Twitter', key: 'twitter', sample: 'https://x.com/elonmusk', badge: 'X' },
];

const ADDITIONAL_PLATFORMS = [
  { name: 'XVideos', key: 'xvideos' },
  { name: 'RedTube', key: 'redtube' },
  { name: 'SpankBang', key: 'spankbang' },
  { name: 'YouPorn', key: 'youporn' },
  { name: 'Pinterest', key: 'pinterest' },
  { name: 'SoundCloud', key: 'soundcloud' },
  { name: 'Facebook', key: 'facebook' },
  { name: 'Twitch Clipes', key: 'twitch' },
];

export default function App() {
  const [urlInput, setUrlInput] = useState('');
  const [downloadFormat, setDownloadFormat] = useState<'video' | 'audio'>('video');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeMedia, setActiveMedia] = useState<ExtractedMedia | null>(null);
  
  // Real-time detected network from input URL
  const detectedPlatform = useMemo(() => detectarRede(urlInput.trim()), [urlInput]);

  // Secondary views
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isBatchOpen, setIsBatchOpen] = useState(false);
  const [showAllPlatforms, setShowAllPlatforms] = useState(false);
  
  // Batch states
  const [batchInput, setBatchInput] = useState('');
  const [batchResults, setBatchResults] = useState<Array<{ url: string; success: boolean; media?: ExtractedMedia; error?: string }>>([]);
  const [isBatchLoading, setIsBatchLoading] = useState(false);

  // History state
  const [history, setHistory] = useState<HistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem('pornhub3_history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Video preview player state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadStatusText, setDownloadStatusText] = useState('');
  const [activeDownloadUrl, setActiveDownloadUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Sync Firebase Firestore and run automatic database cleanup on boot
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await testFirebaseConnection();

        // 1. Automatic database cleanup (removes items older than 48h or over 30 items)
        await autoCleanupFirestore(48, 30);

        // 2. Fetch active records
        const cloudItems = await fetchDownloadsFromFirestore();
        if (mounted && cloudItems && cloudItems.length > 0) {
          setHistory((prev) => {
            const map = new Map<string, HistoryItem>();
            // Keep local items that are fresh (< 48h)
            const cutoff = Date.now() - 48 * 60 * 60 * 1000;
            for (const item of prev) {
              if (item.timestamp >= cutoff) map.set(item.url, item);
            }
            for (const c of cloudItems) {
              if (!map.has(c.url) && c.timestamp >= cutoff) {
                map.set(c.url, {
                  id: c.id,
                  title: c.title,
                  platform: c.platform,
                  platformLabel: c.platformLabel,
                  thumbnail: c.thumbnail || '',
                  url: c.url,
                  downloadUrl: c.downloadUrl,
                  timestamp: c.timestamp,
                  format: c.format,
                  cloudSynced: true
                });
              }
            }
            return Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp).slice(0, 30);
          });
        }
      } catch (e) {
        console.warn('Firebase init:', e);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Save history to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('pornhub3_history', JSON.stringify(history));
    } catch {}
  }, [history]);

  // Format seconds to mm:ss
  const formatDuration = (seconds: number) => {
    if (!seconds || seconds <= 0) return 'Duração Indefinida';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  // Format relative time
  const formatTimeAgo = (timestamp: number) => {
    const diff = Date.now() - timestamp;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Agora mesmo';
    if (mins < 60) return `Há ${mins} min`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `Há ${hours} h`;
    const days = Math.floor(hours / 24);
    return `Há ${days} dias`;
  };

  // Handle single resolve (Server /api/resolve with client fallback)
  const handleResolve = async (targetUrl?: string) => {
    const rawUrl = targetUrl || urlInput;
    if (!rawUrl.trim()) {
      setErrorMsg('Por favor, cole ou digite uma URL de vídeo ou áudio.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setActiveMedia(null);
    setIsPlaying(false);

    let media: ExtractedMedia | null = null;

    // 1. Attempt Server Backend /api/resolve
    try {
      const res = await fetch('/api/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: rawUrl.trim(),
          format: downloadFormat
        })
      });

      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        if (data && data.success && data.media) {
          media = data.media;
        }
      }
    } catch (apiErr) {
      console.warn('[pornhub3.0] Backend route unavailable, falling over to client resolver:', apiErr);
    }

    // 2. Client-side direct fallback
    if (!media) {
      try {
        const mode = downloadFormat === 'audio' ? 'audio' : 'auto';
        const clientMedia = await resolveClientDirect(rawUrl.trim(), mode);
        if (clientMedia) {
          media = {
            ...clientMedia,
            proxyVideoUrl: clientMedia.proxyVideoUrl || clientMedia.directVideoUrl,
            proxyAudioUrl: clientMedia.proxyAudioUrl || clientMedia.audioUrl
          };
        }
      } catch (clientErr) {
        console.warn('[pornhub3.0] Client direct resolve failed:', clientErr);
      }
    }

    if (!media) {
      setErrorMsg(
        'Não foi possível extrair a mídia deste link no momento. Verifique se a postagem é pública e tente novamente.'
      );
      setIsLoading(false);
      return;
    }

    setActiveMedia(media);

    // Record in history & Firebase Firestore
    const newHistoryItem: HistoryItem = {
      id: media.id || Date.now().toString(),
      title: media.title,
      platform: media.platform,
      platformLabel: media.platformLabel,
      thumbnail: media.thumbnail,
      url: media.sourceUrl,
      downloadUrl: media.proxyVideoUrl || media.directVideoUrl,
      timestamp: Date.now(),
      format: downloadFormat,
      cloudSynced: true
    };

    setHistory((prev) => [newHistoryItem, ...prev.filter((i) => i.url !== media.sourceUrl)].slice(0, 50));

    saveDownloadToFirestore({
      id: newHistoryItem.id,
      title: newHistoryItem.title,
      url: newHistoryItem.url,
      downloadUrl: newHistoryItem.downloadUrl,
      platform: newHistoryItem.platform,
      platformLabel: newHistoryItem.platformLabel,
      thumbnail: newHistoryItem.thumbnail,
      duration: media.duration,
      format: downloadFormat,
      timestamp: newHistoryItem.timestamp
    });

    setIsLoading(false);
  };

  // High-performance robust download with multi-tier fallback
  const triggerDownload = async (downloadUrl: string, filename: string) => {
    setActiveDownloadUrl(downloadUrl);
    const cleanFilename = filename.replace(/[^\w\s.-]/gi, '_').trim() || 'pornhub3.0_media.mp4';
    setDownloadProgress(15);
    setDownloadStatusText('Conectando ao fluxo de alta velocidade...');

    let proxyDownloadUrl = downloadUrl;
    try {
      if (downloadUrl.startsWith('/api/proxy') || downloadUrl.includes('/api/proxy?')) {
        const parsed = new URL(downloadUrl, window.location.origin);
        parsed.searchParams.set('filename', cleanFilename);
        parsed.searchParams.set('download', 'true');
        proxyDownloadUrl = parsed.pathname + parsed.search;
      } else {
        proxyDownloadUrl = `/api/proxy?url=${encodeURIComponent(downloadUrl)}&download=true&filename=${encodeURIComponent(cleanFilename)}`;
      }
    } catch {
      proxyDownloadUrl = `/api/proxy?url=${encodeURIComponent(downloadUrl)}&download=true&filename=${encodeURIComponent(cleanFilename)}`;
    }

    // 1. Try Blob fetch if server proxy is responsive
    try {
      if (proxyDownloadUrl.startsWith('/api/proxy')) {
        const res = await fetch(proxyDownloadUrl);
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && !contentType.includes('text/html')) {
          setDownloadProgress(60);
          setDownloadStatusText('Transferindo arquivo...');
          const blob = await res.blob();
          setDownloadProgress(95);
          setDownloadStatusText('Salvando...');

          const blobUrl = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = blobUrl;
          a.download = cleanFilename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          window.URL.revokeObjectURL(blobUrl);

          setDownloadProgress(100);
          setDownloadStatusText('Download concluído com sucesso!');
          setTimeout(() => {
            setDownloadProgress(null);
            setActiveDownloadUrl(null);
          }, 1500);
          return;
        }
      }
    } catch {}

    // 2. Direct browser anchor fallback
    setDownloadStatusText('Iniciando transferência direta...');
    const targetDirectUrl = downloadUrl.startsWith('/api/proxy')
      ? (activeMedia?.directVideoUrl || proxyDownloadUrl)
      : downloadUrl;

    const a = document.createElement('a');
    a.href = targetDirectUrl;
    a.download = cleanFilename;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    setDownloadProgress(100);
    setTimeout(() => {
      setDownloadProgress(null);
      setActiveDownloadUrl(null);
    }, 1500);
  };

  // Delete from history
  const handleDeleteHistoryItem = (item: HistoryItem) => {
    setHistory((prev) => prev.filter((i) => i.id !== item.id));
    deleteDownloadFromFirestore(item.id);
  };

  // Clear all history both locally and from Firestore
  const handleClearAllHistory = async () => {
    try {
      await clearAllFirestoreDownloads();
    } catch {}
    setHistory([]);
    try {
      localStorage.removeItem('pornhub3_history');
    } catch {}
  };

  // Clipboard paste handler (robust fallback for mobile, desktop, and restricted iframes)
  const handlePasteClipboard = async () => {
    let pastedText = '';

    // 1. Try modern Async Clipboard API
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.readText) {
      try {
        pastedText = await navigator.clipboard.readText();
      } catch (err) {
        console.warn('Clipboard readText restricted:', err);
      }
    }

    if (pastedText && pastedText.trim()) {
      setUrlInput(pastedText.trim());
      setErrorMsg(null);
      return;
    }

    // 2. Fallback: focus and select input field
    const el = document.getElementById('url-input-field') as HTMLInputElement | null;
    if (el) {
      el.focus();
      el.select();
    }

    // 3. Prompt fallback if browser security blocks clipboard in iframe
    try {
      const promptText = window.prompt('Cole o link do vídeo aqui:');
      if (promptText && promptText.trim()) {
        setUrlInput(promptText.trim());
        setErrorMsg(null);
      }
    } catch {}
  };

  // Batch download resolver
  const handleBatchResolve = async () => {
    const urls = batchInput
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.startsWith('http://') || s.startsWith('https://'));

    if (urls.length === 0) {
      setErrorMsg('Cole ao menos um link válido (um por linha).');
      return;
    }

    setIsBatchLoading(true);
    setBatchResults([]);
    setErrorMsg(null);

    let batchSuccess = false;

    try {
      const res = await fetch('/api/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls })
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        if (data && data.success && Array.isArray(data.items)) {
          setBatchResults(data.items);
          batchSuccess = true;
        }
      }
    } catch {}

    if (!batchSuccess) {
      const results = await Promise.allSettled(
        urls.slice(0, 15).map(async (u) => {
          const media = await resolveClientDirect(u);
          if (!media) throw new Error('Falha');
          return media;
        })
      );

      const items = results.map((r, i) => {
        if (r.status === 'fulfilled' && r.value) {
          const media = r.value;
          return {
            url: urls[i],
            success: true,
            media: {
              ...media,
              proxyVideoUrl: media.directVideoUrl
            }
          };
        } else {
          return {
            url: urls[i],
            success: false,
            error: 'Falha ao processar link'
          };
        }
      });

      setBatchResults(items);
    }

    setIsBatchLoading(false);
  };

  // Quick select sample
  const handleSelectSample = (sampleUrl: string) => {
    setUrlInput(sampleUrl);
    setErrorMsg(null);
    handleResolve(sampleUrl);
  };

  return (
    <div className="min-h-screen text-[#f6f2ff] flex flex-col relative overflow-x-hidden selection:bg-[#ffb38a] selection:text-[#3a1a0a]">
      {/* Animated Aurora Background */}
      <div className="aurora" aria-hidden="true">
        <i></i>
        <i></i>
      </div>

      {/* TOP BAR */}
      <header className="fixed top-0 left-0 right-0 z-40 px-5 pt-5 pb-3 flex justify-between items-center max-w-[660px] mx-auto pointer-events-none">
        <div
          onClick={() => {
            setActiveMedia(null);
            setErrorMsg(null);
            setIsBatchOpen(false);
          }}
          className="flex items-center gap-2 cursor-pointer pointer-events-auto select-none group"
          title="pornhub 3.0 - Fast Multimedia Downloader"
        >
          <div className="flex items-center tracking-tight text-xl sm:text-2xl font-black">
            <span className="text-[#f6f2ff]">pornhub</span>
            <span className="bg-[#ffb38a] text-[#21184d] px-1.5 py-0.5 rounded-md ml-1 text-base sm:text-lg font-black shadow-[0_0_12px_rgba(255,179,138,0.35)]">
              3.0
            </span>
          </div>
          <span className="hidden sm:inline-flex items-center text-[10px] uppercase font-mono tracking-wider px-2 py-0.5 rounded-full bg-[rgba(255,255,255,0.06)] text-[#a69dc6] border border-[rgba(255,255,255,0.12)]">
            Fast Multimedia
          </span>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setIsBatchOpen((v) => !v)}
            className="flex items-center gap-1.5 bg-[rgba(255,255,255,0.07)] border border-[rgba(255,255,255,0.12)] text-[#f6f2ff] text-xs sm:text-sm px-3.5 py-2 rounded-full cursor-pointer backdrop-blur-md hover:bg-white/10 transition-colors"
            title="Download de várias URLs"
          >
            <Layers className="w-3.5 h-3.5 text-[#ffb38a]" />
            <span className="hidden sm:inline">Em Lote</span>
          </button>

          <button
            type="button"
            onClick={() => setIsHistoryOpen(true)}
            className="flex items-center gap-2 bg-[rgba(255,255,255,0.07)] border border-[rgba(255,255,255,0.12)] text-[#f6f2ff] text-xs sm:text-sm px-3.5 py-2 rounded-full cursor-pointer backdrop-blur-md hover:bg-white/10 transition-colors"
            aria-label="Abrir histórico"
          >
            <span>Histórico</span>
            <b className="bg-[#b9a6ff] text-[#21184d] rounded-full min-w-[20px] h-[20px] flex items-center justify-center text-[0.75rem] px-1 font-bold">
              {history.length}
            </b>
          </button>
        </div>
      </header>

      {/* MAIN CONTENT AREA */}
      <main className="max-w-[620px] mx-auto w-full min-h-screen flex flex-col justify-center px-4 pt-24 pb-16">
        {isBatchOpen ? (
          /* BATCH CONTAINER */
          <div className="w-full bg-[rgba(255,255,255,0.07)] border border-[rgba(255,255,255,0.12)] rounded-3xl p-6 sm:p-7 backdrop-blur-md animate-entrance space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[rgba(255,255,255,0.12)]">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#ffb38a]" />
                <h2 className="text-lg font-bold text-[#f6f2ff]">Download em Lote</h2>
              </div>
              <button
                onClick={() => setIsBatchOpen(false)}
                className="mini-btn p-1.5"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[#a69dc6]">
              Cole uma lista de links (um por linha, até 15 links simultâneos):
            </p>

            <textarea
              rows={4}
              value={batchInput}
              onChange={(e) => setBatchInput(e.target.value)}
              placeholder="https://www.youtube.com/...&#10;https://www.tiktok.com/...&#10;https://www.instagram.com/..."
              className="w-full bg-[#14102b]/60 text-sm text-[#f6f2ff] placeholder-[#a69dc6]/60 p-3.5 rounded-2xl border border-[rgba(255,255,255,0.12)] focus:border-[#b9a6ff] outline-none font-mono resize-none transition-colors"
            />

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[#a69dc6]">
                Detecção inteligente de formato
              </span>
              <button
                onClick={handleBatchResolve}
                disabled={isBatchLoading || !batchInput.trim()}
                className="go-btn"
              >
                {isBatchLoading ? (
                  <>
                    <span className="spin-loader" />
                    <span>Processando...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Baixar Lote</span>
                  </>
                )}
              </button>
            </div>

            {batchResults.length > 0 && (
              <div className="pt-3 border-t border-[rgba(255,255,255,0.12)] space-y-2 max-h-60 overflow-y-auto">
                {batchResults.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-3 rounded-xl bg-[rgba(255,255,255,0.04)] border border-[rgba(255,255,255,0.08)] text-xs"
                  >
                    <div className="truncate flex-1 pr-3">
                      <p className="font-medium text-[#f6f2ff] truncate">{item.media?.title || item.url}</p>
                      <p className="text-[#a69dc6] truncate">{item.url}</p>
                    </div>
                    {item.success && item.media ? (
                      <button
                        onClick={() => triggerDownload(item.media!.directVideoUrl, `${item.media!.title}.mp4`)}
                        className="px-3 py-1.5 bg-[#b9a6ff] text-[#21184d] font-bold rounded-lg hover:brightness-110 flex items-center gap-1 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Baixar
                      </button>
                    ) : (
                      <span className="text-[#ff8fa3] font-medium shrink-0">Indisponível</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* CORE MAIN VIEW */
          <div className="w-full flex flex-col animate-entrance">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide uppercase bg-[rgba(255,179,138,0.15)] text-[#ffb38a] border border-[rgba(255,179,138,0.3)]">
                pornhub 3.0
              </span>
              <span className="text-xs text-[#a69dc6]">Universal Downloader</span>
            </div>
            <h1 className="text-[clamp(2.4rem,8.5vw,3.8rem)] leading-none font-extrabold tracking-[-0.035em] text-[#f6f2ff]">
              Cole o link.<br />Leve o vídeo.
            </h1>
            <p className="text-[#a69dc6] mt-4 mb-8 text-base leading-snug max-w-[42ch]">
              Baixe vídeos e áudios do YouTube, Instagram, TikTok, Pornhub, XVideos, X/Twitter e mais de 1000 plataformas com velocidade máxima.
            </p>

            {/* A PÍLULA: INPUT + COLAR + ENVIAR LINK */}
            <div className="pilula">
              <input
                id="url-input-field"
                type="url"
                inputMode="url"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                onKeyDown={(e) => e.key === 'Enter' && handleResolve()}
                placeholder="https://..."
                autoComplete="off"
                aria-label="Link do vídeo"
              />

              {urlInput && (
                <button
                  type="button"
                  onClick={() => {
                    setUrlInput('');
                    setErrorMsg(null);
                  }}
                  className="mini-btn text-xs"
                  title="Limpar link"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handlePasteClipboard}
                className="mini-btn font-semibold text-xs sm:text-sm"
                title="Colar da área de transferência"
              >
                Colar
              </button>

              <button
                type="button"
                onClick={() => handleResolve()}
                disabled={isLoading}
                className="go-btn"
              >
                {isLoading && <span className="spin-loader" />}
                <span>{isLoading ? 'Buscando' : 'Enviar Link'}</span>
              </button>
            </div>

            {/* FORMATO + REDE RECONHECIDA */}
            <div className="flex items-center justify-between gap-3 mt-4 flex-wrap text-sm">
              <div className="seg-box" role="group" aria-label="Formato">
                <button
                  type="button"
                  aria-pressed={downloadFormat === 'video'}
                  onClick={() => setDownloadFormat('video')}
                >
                  Vídeo
                </button>
                <button
                  type="button"
                  aria-pressed={downloadFormat === 'audio'}
                  onClick={() => setDownloadFormat('audio')}
                >
                  Áudio
                </button>
              </div>

              <div className="text-xs sm:text-sm text-[#a69dc6] min-h-[1.5em] flex items-center">
                {detectedPlatform ? (
                  <span>
                    <b className="text-[#8fe3c0] font-semibold">{detectedPlatform}</b> reconhecido
                  </span>
                ) : null}
              </div>
            </div>

            {/* MENSAGEM DE ERRO SE HOUVER */}
            {errorMsg && (
              <div className="mt-4 p-4 rounded-2xl border border-[rgba(255,143,163,0.4)] bg-[rgba(255,143,163,0.1)] text-[#ff8fa3] text-sm leading-relaxed animate-entrance">
                {errorMsg}
              </div>
            )}

            {/* BARRA DE PROGRESSO DE DOWNLOAD */}
            {downloadProgress !== null && (
              <div className="mt-4 p-4 rounded-2xl bg-[rgba(255,255,255,0.06)] border border-[rgba(255,255,255,0.12)] space-y-2 animate-entrance">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#b9a6ff] font-medium">{downloadStatusText}</span>
                  <span className="text-[#f6f2ff] font-mono font-bold">{downloadProgress}%</span>
                </div>
                <div className="w-full h-1.5 bg-[#14102b] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#b9a6ff] to-[#ffb38a] transition-all duration-300"
                    style={{ width: `${downloadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* RESULTADO (PREVIEW + OPÇÕES DE DOWNLOAD) */}
            {activeMedia && (
              <section className="mt-6 bg-[rgba(255,255,255,0.07)] border border-[rgba(255,255,255,0.12)] rounded-[26px] overflow-hidden backdrop-blur-md animate-entrance">
                {/* Visualizador / Player */}
                <div className="relative aspect-video bg-black flex items-center justify-center overflow-hidden">
                  {isPlaying ? (
                    activeMedia.embedUrl ? (
                      <iframe
                        src={`${activeMedia.embedUrl}?autoplay=1`}
                        title={activeMedia.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="w-full h-full border-0"
                      />
                    ) : (
                      <video
                        ref={videoRef}
                        src={activeMedia.proxyVideoUrl || activeMedia.directVideoUrl}
                        controls
                        autoPlay
                        muted={isMuted}
                        className="w-full h-full object-contain"
                        onEnded={() => setIsPlaying(false)}
                      />
                    )
                  ) : (
                    <>
                      {activeMedia.thumbnail ? (
                        <img
                          src={activeMedia.thumbnail}
                          alt={activeMedia.title}
                          className="w-full h-full object-cover opacity-90"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-[#14102b] text-[#a69dc6]">
                          <Film className="w-16 h-16" />
                        </div>
                      )}

                      <button
                        onClick={() => setIsPlaying(true)}
                        className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-[#ffb38a] text-[#3a1a0a] flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition-transform"
                        title="Pré-visualizar vídeo"
                      >
                        <Play className="w-6 h-6 fill-[#3a1a0a] translate-x-0.5" />
                      </button>

                      {activeMedia.duration > 0 && (
                        <span className="absolute bottom-3 right-3 px-2 py-1 bg-black/80 text-white text-xs font-mono rounded-md">
                          {formatDuration(activeMedia.duration)}
                        </span>
                      )}

                      <span className="absolute top-3 left-3 px-2.5 py-1 bg-[#1e1840]/90 backdrop-blur-md text-[#ffb38a] text-xs font-semibold rounded-md border border-[rgba(255,255,255,0.12)]">
                        {activeMedia.platformLabel}
                      </span>
                    </>
                  )}
                </div>

                {/* Informações */}
                <div className="p-5 pb-2">
                  <h2 className="text-lg font-bold leading-snug tracking-tight text-[#f6f2ff]">{activeMedia.title}</h2>
                  <p className="text-sm text-[#a69dc6] mt-1">
                    {[activeMedia.platformLabel, activeMedia.author].filter(Boolean).join(' • ')}
                  </p>
                </div>

                {/* Opções de Download */}
                <div className="p-5 pt-3 grid gap-2.5">
                  {/* Botão Principal Lilás */}
                  {downloadFormat === 'video' ? (
                    <button
                      onClick={() => triggerDownload(activeMedia.proxyVideoUrl || activeMedia.directVideoUrl, `${activeMedia.title}.mp4`)}
                      className="flex justify-between items-center gap-2 p-3.5 px-4 rounded-2xl bg-[#b9a6ff] hover:bg-[#cbbcff] text-[#21184d] font-bold text-sm transition-all shadow-sm active:scale-[0.99]"
                    >
                      <span className="flex items-center gap-2">
                        <Download className="w-4 h-4" />
                        Baixar Vídeo MP4 (Melhor Qualidade)
                      </span>
                      <small className="opacity-80 font-mono text-xs">HD</small>
                    </button>
                  ) : (
                    <button
                      onClick={() => triggerDownload(activeMedia.proxyAudioUrl || activeMedia.audioUrl || activeMedia.directVideoUrl, `${activeMedia.title}.mp3`)}
                      className="flex justify-between items-center gap-2 p-3.5 px-4 rounded-2xl bg-[#b9a6ff] hover:bg-[#cbbcff] text-[#21184d] font-bold text-sm transition-all shadow-sm active:scale-[0.99]"
                    >
                      <span className="flex items-center gap-2">
                        <Download className="w-4 h-4" />
                        Baixar Áudio MP3
                      </span>
                      <small className="opacity-80 font-mono text-xs">MP3</small>
                    </button>
                  )}

                  {/* Formato Alternativo */}
                  {downloadFormat === 'video' ? (
                    <button
                      onClick={() => triggerDownload(activeMedia.proxyAudioUrl || activeMedia.audioUrl || activeMedia.directVideoUrl, `${activeMedia.title}.mp3`)}
                      className="flex justify-between items-center gap-2 p-3 px-4 rounded-2xl bg-[rgba(255,255,255,0.08)] hover:bg-[rgba(255,255,255,0.14)] border border-[rgba(255,255,255,0.12)] text-[#f6f2ff] font-medium text-xs sm:text-sm transition-all"
                    >
                      <span className="flex items-center gap-2">
                        <Music className="w-4 h-4 text-[#b9a6ff]" />
                        Baixar como Áudio MP3
                      </span>
                      <small className="text-[#a69dc6] font-mono text-xs">Áudio</small>
                    </button>
                  ) : (
                    <button
                      onClick={() => triggerDownload(activeMedia.proxyVideoUrl || activeMedia.directVideoUrl, `${activeMedia.title}.mp4`)}
                      className="flex justify-between items-center gap-2 p-3 px-4 rounded-2xl bg-[rgba(255,255,255,0.08)] hover:bg-[rgba(255,255,255,0.14)] border border-[rgba(255,255,255,0.12)] text-[#f6f2ff] font-medium text-xs sm:text-sm transition-all"
                    >
                      <span className="flex items-center gap-2">
                        <Film className="w-4 h-4 text-[#ffb38a]" />
                        Baixar como Vídeo MP4
                      </span>
                      <small className="text-[#a69dc6] font-mono text-xs">Vídeo</small>
                    </button>
                  )}

                  {/* Qualidades adicionais */}
                  {activeMedia.qualities && activeMedia.qualities.length > 1 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {activeMedia.qualities.slice(0, 4).map((q, i) => (
                        <button
                          key={i}
                          onClick={() => triggerDownload(q.proxyUrl || q.url, `${activeMedia.title}_${q.quality}.mp4`)}
                          className="px-3 py-1.5 rounded-xl bg-[rgba(255,255,255,0.05)] hover:bg-[rgba(255,255,255,0.1)] border border-[rgba(255,255,255,0.1)] text-xs text-[#a69dc6] hover:text-[#f6f2ff] transition-all flex items-center gap-1.5"
                        >
                          <Download className="w-3 h-3 text-[#b9a6ff]" />
                          <span>{q.label || q.quality}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={() => {
                        setActiveMedia(null);
                        setUrlInput('');
                      }}
                      className="text-xs text-[#a69dc6] hover:text-[#f6f2ff] transition-colors"
                    >
                      Inserir outro link
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* PLATAFORMAS COMPATÍVEIS */}
            <div className="mt-12 flex flex-col items-center">
              <span className="text-[11px] sm:text-xs font-semibold text-[#a69dc6]/80 uppercase tracking-wider mb-3">
                Plataformas suportadas
              </span>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {PRIMARY_PLATFORMS.map((plat) => (
                  <button
                    key={plat.key}
                    onClick={() => handleSelectSample(plat.sample)}
                    title={`Testar link do ${plat.name}`}
                    className="px-3 py-1.5 rounded-xl bg-[rgba(255,255,255,0.06)] hover:bg-[rgba(255,255,255,0.12)] border border-[rgba(255,255,255,0.1)] text-xs font-medium text-[#f6f2ff] transition-all active:scale-95"
                  >
                    {plat.name}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowAllPlatforms((v) => !v)}
                className="mt-3 text-xs text-[#a69dc6] hover:text-[#f6f2ff] transition-colors flex items-center gap-1"
              >
                <span>{showAllPlatforms ? 'Ocultar extras' : 'Ver todas (+8 plataformas)'}</span>
                {showAllPlatforms ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>

              {showAllPlatforms && (
                <div className="mt-3 flex flex-wrap justify-center gap-2 animate-entrance max-w-md">
                  {ADDITIONAL_PLATFORMS.map((item) => (
                    <span
                      key={item.key}
                      className="px-2.5 py-1 text-[11px] font-medium text-[#a69dc6] bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.1)] rounded-lg"
                    >
                      {item.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* HISTÓRICO DRAWER (Inspirado no painel do Baixador) */}
      {isHistoryOpen && (
        <div
          onClick={() => setIsHistoryOpen(false)}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 transition-opacity"
        />
      )}

      <aside className={`painel-drawer ${isHistoryOpen ? 'aberto' : ''}`} aria-label="Histórico">
        <header className="flex justify-between items-center mb-4 pb-2 border-b border-[rgba(255,255,255,0.12)]">
          <h3 className="font-bold text-lg text-[#f6f2ff]">Histórico de Downloads</h3>
          <button className="mini-btn font-medium text-xs" onClick={() => setIsHistoryOpen(false)}>
            Fechar
          </button>
        </header>

        <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-1">
          {history.length === 0 ? (
            <p className="text-center text-sm text-[#a69dc6] py-8">
              Seus downloads aparecerão aqui.
            </p>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.08)] text-sm"
              >
                {item.thumbnail ? (
                  <img
                    src={item.thumbnail}
                    alt=""
                    className="w-12 h-12 rounded-xl object-cover bg-black/50 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-[#2a2254] flex items-center justify-center shrink-0 text-[#b9a6ff]">
                    {item.format === 'audio' ? <Music className="w-5 h-5" /> : <Film className="w-5 h-5" />}
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <span className="font-medium text-[#f6f2ff] truncate block">{item.title}</span>
                  <div className="flex items-center gap-2 mt-0.5 text-xs text-[#a69dc6]">
                    <span>{item.platformLabel}</span>
                    <span>•</span>
                    <span>{formatTimeAgo(item.timestamp)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => {
                      setUrlInput(item.url);
                      setIsHistoryOpen(false);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[#b9a6ff] hover:bg-[#b9a6ff]/10"
                    title="Usar link novamente"
                  >
                    Usar de novo
                  </button>

                  <button
                    onClick={() => triggerDownload(item.downloadUrl, `${item.title}.${item.format === 'audio' ? 'mp3' : 'mp4'}`)}
                    className="p-1.5 rounded-lg text-[#f6f2ff] hover:text-[#ffb38a] hover:bg-white/5"
                    title="Baixar novamente"
                  >
                    <Download className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => handleDeleteHistoryItem(item)}
                    className="p-1.5 rounded-lg text-[#a69dc6] hover:text-[#ff8fa3] hover:bg-white/5"
                    title="Excluir"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* LIMPEZA AUTOMÁTICA & PURGA DO BANCO DE DADOS */}
        <div className="mt-4 pt-3 border-t border-[rgba(255,255,255,0.12)] flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#8fe3c0] font-medium">
              <span className="w-2 h-2 rounded-full bg-[#8fe3c0] animate-pulse" />
              Limpeza automática ativa (48h)
            </span>
            <span className="text-[#a69dc6]">
              {history.length} {history.length === 1 ? 'item' : 'itens'}
            </span>
          </div>

          {history.length > 0 && (
            <div className="flex justify-between items-center pt-1">
              <span className="text-[11px] text-[#a69dc6]">
                Auto-limpa registros antigos
              </span>
              <button
                onClick={handleClearAllHistory}
                className="text-xs font-semibold text-[#ff8fa3] hover:underline flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Limpar Banco de Dados
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
