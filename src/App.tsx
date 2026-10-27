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
  { name: 'Pornhub', key: 'pornhub', sample: 'https://www.pornhub.com/view_video.php?viewkey=648f93630f9a2', badge: 'PH' },
  { name: 'TikTok', key: 'tiktok', sample: 'https://vt.tiktok.com/ZSgV5fY7m/', badge: 'TT' },
  { name: 'YouTube', key: 'youtube', sample: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', badge: 'YT' },
  { name: 'X / Twitter', key: 'twitter', sample: 'https://x.com/NASA/status/1788647039578030219', badge: 'X' },
  { name: 'Instagram', key: 'instagram', sample: 'https://www.instagram.com/reel/C7X3o4Xp5YQ/', badge: 'IG' },
  { name: 'Reddit', key: 'reddit', sample: 'https://www.reddit.com/r/videos/comments/test/', badge: 'RD' },
  { name: 'Direct MP4', key: 'direct', sample: 'https://www.w3schools.com/html/mov_bbb.mp4', badge: 'MP4' },
  { name: 'Vimeo', key: 'vimeo', sample: 'https://vimeo.com/76979871', badge: 'VM' },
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
    <div className="min-h-screen bg-[#070A12] text-[#F7F8FC] flex flex-col relative overflow-x-hidden selection:bg-[#FF9800] selection:text-black">
      {/* Ambient background glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-[1000px] h-[360px] opacity-70 blur-[100px] -z-10"
        style={{
          background: 'radial-gradient(ellipse 65% 55% at 50% 0%, rgba(52, 120, 255, 0.12), transparent 75%)'
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[800px] h-[320px] opacity-60 blur-[120px] -z-10"
        style={{
          background: 'radial-gradient(ellipse 60% 50% at 50% 100%, rgba(255, 152, 0, 0.05), transparent 75%)'
        }}
      />

      {/* HEADER */}
      <header className="sticky top-0 z-40 bg-[#070A12]/85 backdrop-blur-md border-b border-[#151A29]/60 px-5 sm:px-8 h-16 sm:h-[70px] flex items-center transition-colors">
        <div className="w-full max-w-5xl mx-auto flex items-center justify-between">
          {/* Brand */}
          <div
            onClick={() => {
              setActiveMedia(null);
              setErrorMsg(null);
              setIsBatchOpen(false);
            }}
            className="flex items-center gap-2 cursor-pointer select-none group"
            title="pornhub 3.0"
          >
            <div className="flex items-center tracking-tight text-xl sm:text-2xl font-black">
              <span className="text-[#F7F8FC]">pornhub</span>
              <span className="bg-[#FF9800] text-[#070A12] px-1.5 py-0.5 rounded ml-1 text-lg sm:text-xl font-black shadow-[0_0_14px_rgba(255,152,0,0.35)]">
                3.0
              </span>
            </div>
            <span className="hidden sm:inline-flex items-center text-[10px] uppercase font-mono tracking-wider px-2 py-0.5 rounded-full bg-[#101522] text-[#9AA4B8] border border-[#1F273D]">
              Fast Multimedia
            </span>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            {/* Batch mode toggle */}
            <button
              onClick={() => setIsBatchOpen((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all ${
                isBatchOpen
                  ? 'bg-[#151A29] text-[#FF9800] border border-[#FF9800]/30'
                  : 'text-[#9AA4B8] hover:text-[#F7F8FC] hover:bg-[#101522]'
              }`}
              title="Baixar em lote (múltiplas URLs)"
            >
              <Layers className="w-4 h-4" />
              <span className="hidden sm:inline">Em Lote</span>
            </button>

            {/* History button */}
            <button
              onClick={() => setIsHistoryOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium text-[#9AA4B8] hover:text-[#F7F8FC] hover:bg-[#101522] transition-colors relative"
              title="Abrir histórico de downloads"
            >
              <History className="w-4 h-4" />
              <span className="hidden sm:inline">Histórico</span>
              {history.length > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold bg-[#151A29] text-[#FF9800] border border-[#1F273D] rounded-full">
                  {history.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-5 sm:px-6 pt-8 pb-16 flex flex-col items-center">
        {/* BATCH DOWNLOAD MODAL / DRAWER IF OPEN */}
        {isBatchOpen ? (
          <div className="w-full max-w-2xl bg-[#101522] border border-[#1F273D] rounded-2xl p-6 sm:p-7 shadow-2xl animate-entrance space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#1F273D]">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#FF9800]" />
                <h2 className="text-lg font-bold text-[#F7F8FC]">Download em Lote</h2>
              </div>
              <button
                onClick={() => setIsBatchOpen(false)}
                className="p-1.5 text-[#9AA4B8] hover:text-white rounded-lg hover:bg-[#151A29]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[#9AA4B8]">
              Cole uma lista de links (um por linha, até 15 URLs simultâneas):
            </p>

            <textarea
              rows={4}
              value={batchInput}
              onChange={(e) => setBatchInput(e.target.value)}
              placeholder="https://www.tiktok.com/...&#10;https://www.pornhub.com/...&#10;https://www.youtube.com/..."
              className="w-full bg-[#070A12] text-sm text-[#F7F8FC] placeholder-[#5A657D] p-3.5 rounded-xl border border-[#1F273D] focus:border-[#3478FF] outline-none font-mono resize-none transition-colors"
            />

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[#5A657D]">
                Formatos serão convertidos conforme disponibilidade
              </span>
              <button
                onClick={handleBatchResolve}
                disabled={isBatchLoading || !batchInput.trim()}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-gradient-to-r from-[#FFB21A] to-[#FF8500] text-[#070A12] shadow-md hover:brightness-105 active:scale-95 disabled:opacity-50 transition-all"
              >
                {isBatchLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Processando...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Baixar Lote
                  </>
                )}
              </button>
            </div>

            {/* Batch results list */}
            {batchResults.length > 0 && (
              <div className="pt-3 border-t border-[#1F273D] space-y-2 max-h-60 overflow-y-auto">
                {batchResults.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-3 rounded-xl bg-[#070A12] border border-[#1F273D] text-xs"
                  >
                    <div className="truncate flex-1 pr-3">
                      <p className="font-medium text-[#F7F8FC] truncate">{item.media?.title || item.url}</p>
                      <p className="text-[#9AA4B8] truncate">{item.url}</p>
                    </div>
                    {item.success && item.media ? (
                      <button
                        onClick={() => triggerDownload(item.media!.directVideoUrl, `${item.media!.title}.mp4`)}
                        className="px-3 py-1.5 bg-[#FF9800] text-[#070A12] font-bold rounded-lg hover:brightness-110 flex items-center gap-1 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Baixar
                      </button>
                    ) : (
                      <span className="text-rose-400 font-medium shrink-0">Indisponível</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* PRIMARY CORE FLOW */
          <div className="w-full flex flex-col items-center animate-entrance">
            {/* 1. VISUAL IDENTITY ELEMENT (Elemento visual de destaque) */}
            <div className="mb-6 flex justify-center">
              <div className="relative w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center rounded-3xl bg-[#101522] border border-[#1F273D] shadow-[0_0_35px_rgba(52,120,255,0.14)] group">
                {/* Sleek subtle orange arc on top right representing speed & motion */}
                <svg
                  className="absolute -top-1 -right-1 w-10 h-10 pointer-events-none text-[#FF9800]/80"
                  viewBox="0 0 40 40"
                  fill="none"
                >
                  <path
                    d="M 5 2 C 22 2 38 18 38 35"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>

                {/* Inner ambient glow */}
                <div className="absolute inset-0 rounded-3xl bg-radial from-[#3478FF]/10 to-transparent pointer-events-none" />

                {/* Central Play/Stream Graphic */}
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#151A29] border border-[#3478FF]/30 flex items-center justify-center text-[#3478FF] shadow-[0_0_15px_rgba(52,120,255,0.25)]">
                  <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-[#3478FF] translate-x-0.5" />
                </div>
              </div>
            </div>

            {/* 2. MAIN TITLE */}
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-center text-[#F7F8FC] max-w-2xl leading-tight">
              Baixe Multimídia{' '}
              <span className="bg-gradient-to-r from-[#FFB31A] to-[#FF8500] bg-clip-text text-transparent">
                Sem Limites
              </span>
            </h1>

            {/* 3. SHORT SUPPORTING DESCRIPTION */}
            <p className="mt-3 text-center text-sm sm:text-base text-[#9AA4B8] max-w-md">
              Baixe vídeos e áudios em alta qualidade, sem complicação.
            </p>

            {/* FORM CONTAINER */}
            <div className="mt-8 w-full max-w-xl flex flex-col space-y-3.5">
              {/* 4. LINK INPUT FIELD */}
              <div className="relative group">
                <div className="flex items-center h-14 sm:h-16 px-4 sm:px-5 rounded-2xl bg-[#101522] border border-[#1F273D] focus-within:border-[#3478FF] focus-within:ring-2 focus-within:ring-[#3478FF]/20 transition-all duration-200">
                  {/* Link icon */}
                  <Link2
                    className={`w-5 h-5 shrink-0 transition-colors mr-3 ${
                      urlInput.trim() ? 'text-[#3478FF]' : 'text-[#9AA4B8]'
                    }`}
                  />

                  {/* Input */}
                  <input
                    id="url-input-field"
                    type="url"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && handleResolve()}
                    placeholder="Cole o link do vídeo aqui..."
                    className="w-full bg-transparent text-[#F7F8FC] placeholder-[#5A657D] text-sm sm:text-base outline-none tracking-normal truncate"
                  />

                  {/* Right side actions */}
                  <div className="flex items-center gap-1.5 ml-2 shrink-0">
                    {urlInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setUrlInput('');
                          setErrorMsg(null);
                        }}
                        className="p-1.5 text-[#5A657D] hover:text-[#F7F8FC] transition-colors rounded-lg hover:bg-[#151A29]"
                        title="Limpar campo"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handlePasteClipboard}
                      className="px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-medium rounded-xl bg-[#151A29] hover:bg-[#1B2236] text-[#F7F8FC] border border-[#222B42] active:scale-95 transition-all flex items-center gap-1.5"
                      title="Colar da área de transferência"
                    >
                      <Clipboard className="w-3.5 h-3.5 text-[#9AA4B8]" />
                      Colar
                    </button>
                  </div>
                </div>
              </div>

              {/* Inline error feedback if present */}
              {errorMsg && (
                <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-950/40 border border-rose-900/50 text-rose-300 text-xs sm:text-sm animate-entrance">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* 5. MAIN SUBMIT LINK BUTTON (Passo 1: Enviar Link) */}
              <button
                type="button"
                onClick={() => handleResolve()}
                disabled={isLoading}
                className="w-full h-14 sm:h-16 rounded-2xl font-black text-base sm:text-lg text-[#070A12] bg-gradient-to-r from-[#FFB21A] to-[#FF8500] shadow-[0_8px_24px_rgba(255,140,0,0.25)] hover:shadow-[0_10px_32px_rgba(255,140,0,0.36)] active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-150 flex items-center justify-center gap-2.5 select-none"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin text-[#070A12]" />
                    <span>Analisando Link...</span>
                  </>
                ) : (
                  <>
                    <ArrowRight className="w-5 h-5 sm:w-6 sm:h-6 text-[#070A12] stroke-[2.8]" />
                    <span>Enviar Link</span>
                  </>
                )}
              </button>

              {/* 6. FORMAT SELECTOR */}
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4">
                <span className="text-xs font-medium text-[#9AA4B8] uppercase tracking-wider select-none">
                  Formato preferido:
                </span>

                <div className="inline-flex p-1 rounded-2xl bg-[#101522] border border-[#1F273D] w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setDownloadFormat('video')}
                    className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-150 ${
                      downloadFormat === 'video'
                        ? 'bg-[#FF9800] text-[#070A12] shadow-sm'
                        : 'text-[#9AA4B8] hover:text-[#F7F8FC] hover:bg-[#151A29]'
                    }`}
                  >
                    <Film className="w-4 h-4" />
                    <span>Vídeo (MP4)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDownloadFormat('audio')}
                    className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-150 ${
                      downloadFormat === 'audio'
                        ? 'bg-[#FF9800] text-[#070A12] shadow-sm'
                        : 'text-[#9AA4B8] hover:text-[#F7F8FC] hover:bg-[#151A29]'
                    }`}
                  >
                    <Music className="w-4 h-4" />
                    <span>Áudio (MP3)</span>
                  </button>
                </div>
              </div>

              {/* Active Download Progress Indicator */}
              {downloadProgress !== null && (
                <div className="p-4 rounded-2xl bg-[#101522] border border-[#3478FF]/40 space-y-2 animate-entrance">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#3478FF] font-medium">{downloadStatusText}</span>
                    <span className="text-[#F7F8FC] font-mono font-bold">{downloadProgress}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#151A29] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#3478FF] to-[#FF9800] transition-all duration-300"
                      style={{ width: `${downloadProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* EXTRACTED MEDIA RESULT (Passo 2: Resultado e Download) */}
            {activeMedia && (
              <div className="mt-8 w-full max-w-xl bg-[#101522] border border-[#1F273D] rounded-2xl overflow-hidden shadow-2xl animate-entrance">
                {/* Media Preview Player or Thumbnail */}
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
                          className="w-full h-full object-cover opacity-85"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-[#070A12] text-[#5A657D]">
                          <FileVideo className="w-16 h-16" />
                        </div>
                      )}

                      {/* Play Button Overlay */}
                      <button
                        onClick={() => setIsPlaying(true)}
                        className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-[#FF9800] text-[#070A12] flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition-transform"
                        title="Pré-visualizar mídia"
                      >
                        <Play className="w-6 h-6 fill-[#070A12] translate-x-0.5" />
                      </button>

                      {/* Duration Tag */}
                      {activeMedia.duration > 0 && (
                        <span className="absolute bottom-3 right-3 px-2 py-1 bg-black/80 text-white text-xs font-mono rounded-md">
                          {formatDuration(activeMedia.duration)}
                        </span>
                      )}

                      {/* Platform Tag */}
                      <span className="absolute top-3 left-3 px-2.5 py-1 bg-[#101522]/90 backdrop-blur-md text-[#FF9800] text-xs font-semibold rounded-md border border-[#1F273D]">
                        {activeMedia.platformLabel}
                      </span>
                    </>
                  )}
                </div>

                {/* Media Details & Download Actions */}
                <div className="p-5 space-y-4">
                  <div>
                    <h3 className="font-bold text-[#F7F8FC] text-base sm:text-lg line-clamp-2">
                      {activeMedia.title}
                    </h3>
                    <p className="text-xs text-[#9AA4B8] mt-1">
                      {activeMedia.author || activeMedia.platformLabel}
                    </p>
                  </div>

                  {/* Available Download Qualities */}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-[#9AA4B8] uppercase tracking-wider">
                      Opções disponíveis:
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {/* Best MP4 / Direct */}
                      <button
                        onClick={() =>
                          triggerDownload(
                            activeMedia.proxyVideoUrl || activeMedia.directVideoUrl,
                            `${activeMedia.title}.mp4`
                          )
                        }
                        className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#151A29] hover:bg-[#1C2438] border border-[#1F273D] text-xs sm:text-sm font-semibold text-[#F7F8FC] transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <Film className="w-4 h-4 text-[#FF9800]" />
                          <span>Vídeo MP4 (Melhor)</span>
                        </div>
                        <Download className="w-4 h-4 text-[#9AA4B8]" />
                      </button>

                      {/* Audio MP3 */}
                      <button
                        onClick={() =>
                          triggerDownload(
                            activeMedia.proxyAudioUrl || activeMedia.audioUrl || activeMedia.directVideoUrl,
                            `${activeMedia.title}.mp3`
                          )
                        }
                        className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#151A29] hover:bg-[#1C2438] border border-[#1F273D] text-xs sm:text-sm font-semibold text-[#F7F8FC] transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <Music className="w-4 h-4 text-[#3478FF]" />
                          <span>Áudio MP3</span>
                        </div>
                        <Download className="w-4 h-4 text-[#9AA4B8]" />
                      </button>
                    </div>

                    {/* Secondary qualities if available */}
                    {activeMedia.qualities && activeMedia.qualities.length > 1 && (
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        {activeMedia.qualities.slice(0, 4).map((q, i) => (
                          <button
                            key={i}
                            onClick={() =>
                              triggerDownload(
                                q.proxyUrl || q.url,
                                `${activeMedia.title}_${q.quality}.mp4`
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#070A12] border border-[#1F273D] text-xs text-[#9AA4B8] hover:text-[#F7F8FC] hover:border-[#3478FF] transition-colors flex items-center gap-1.5"
                          >
                            <Download className="w-3 h-3 text-[#3478FF]" />
                            <span>{q.label || q.quality}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Reset action */}
                  <div className="pt-2 border-t border-[#1F273D] flex justify-end">
                    <button
                      onClick={() => {
                        setActiveMedia(null);
                        setUrlInput('');
                      }}
                      className="text-xs text-[#9AA4B8] hover:text-[#F7F8FC] transition-colors"
                    >
                      Inserir outro link
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 7. COMPATIBILITY SECTION (Compatibilidade com plataformas) */}
            <div className="mt-12 sm:mt-16 w-full max-w-xl flex flex-col items-center">
              <span className="text-[11px] sm:text-xs font-semibold text-[#5A657D] uppercase tracking-wider text-center select-none">
                Plataformas compatíveis
              </span>

              {/* Primary platform icon row */}
              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
                {PRIMARY_PLATFORMS.map((plat) => (
                  <button
                    key={plat.key}
                    onClick={() => handleSelectSample(plat.sample)}
                    title={`Testar com link de exemplo do ${plat.name}`}
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#101522] border border-[#1F273D] hover:border-[#3478FF]/50 hover:bg-[#151A29] flex items-center justify-center text-[#9AA4B8] hover:text-[#F7F8FC] transition-all group relative active:scale-95"
                  >
                    <span className="text-[11px] font-mono font-bold group-hover:text-[#FF9800]">
                      {plat.badge}
                    </span>
                  </button>
                ))}
              </div>

              {/* View all toggle */}
              <button
                type="button"
                onClick={() => setShowAllPlatforms((v) => !v)}
                className="mt-3 text-xs text-[#5A657D] hover:text-[#9AA4B8] transition-colors flex items-center gap-1"
              >
                <span>{showAllPlatforms ? 'Ocultar extras' : 'Ver todas (+8 plataformas)'}</span>
                {showAllPlatforms ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>

              {/* Extended platforms expanded */}
              {showAllPlatforms && (
                <div className="mt-3 flex flex-wrap justify-center gap-2 animate-entrance max-w-md">
                  {ADDITIONAL_PLATFORMS.map((item) => (
                    <span
                      key={item.key}
                      className="px-2.5 py-1 text-[11px] font-medium text-[#9AA4B8] bg-[#101522] border border-[#1F273D] rounded-lg"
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

      {/* HISTORY SLIDE-OVER DRAWER */}
      {isHistoryOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <div
            onClick={() => setIsHistoryOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
          />

          {/* Drawer Panel */}
          <div className="relative w-full max-w-md bg-[#101522] border-l border-[#1F273D] h-full flex flex-col shadow-2xl z-10 animate-entrance">
            {/* Header */}
            <div className="px-5 py-4 border-b border-[#1F273D] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-[#FF9800]" />
                <h3 className="font-bold text-[#F7F8FC] text-base">Histórico de Downloads</h3>
              </div>
              <button
                onClick={() => setIsHistoryOpen(false)}
                className="p-1.5 text-[#9AA4B8] hover:text-white rounded-lg hover:bg-[#151A29]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {history.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-[#5A657D]">
                  <History className="w-10 h-10 mb-2 opacity-50" />
                  <p className="text-sm font-medium text-[#9AA4B8]">Nenhum download ainda</p>
                  <p className="text-xs text-[#5A657D] mt-1">
                    Os vídeos que você baixar aparecerão aqui para fácil acesso.
                  </p>
                </div>
              ) : (
                history.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-[#070A12] border border-[#1F273D] flex items-center gap-3 group"
                  >
                    {item.thumbnail ? (
                      <img
                        src={item.thumbnail}
                        alt=""
                        className="w-12 h-12 rounded-lg object-cover bg-zinc-900 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-[#151A29] flex items-center justify-center shrink-0 text-[#9AA4B8]">
                        {item.format === 'audio' ? <Music className="w-5 h-5" /> : <Film className="w-5 h-5" />}
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-[#F7F8FC] truncate">{item.title}</p>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[#5A657D]">
                        <span>{item.platformLabel}</span>
                        <span>·</span>
                        <span>{formatTimeAgo(item.timestamp)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => triggerDownload(item.downloadUrl, `${item.title}.${item.format === 'audio' ? 'mp3' : 'mp4'}`)}
                        className="p-2 rounded-lg text-[#9AA4B8] hover:text-[#FF9800] hover:bg-[#151A29]"
                        title="Baixar novamente"
                      >
                        <Download className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() => handleDeleteHistoryItem(item)}
                        className="p-2 rounded-lg text-[#5A657D] hover:text-rose-400 hover:bg-[#151A29]"
                        title="Excluir do histórico"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer com Sistema de Limpeza Automática */}
            <div className="p-4 border-t border-[#1F273D] bg-[#070A12]/50 flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Limpeza automática ativa (48h)
                </span>
                <span className="text-[#5A657D] text-[11px]">
                  {history.length} {history.length === 1 ? 'item salvo' : 'itens salvos'}
                </span>
              </div>

              {history.length > 0 && (
                <div className="flex items-center justify-between pt-1 border-t border-[#1F273D]/60">
                  <span className="text-[11px] text-[#5A657D]">
                    Auto-limpa itens antigos
                  </span>
                  <button
                    onClick={handleClearAllHistory}
                    className="text-xs font-semibold text-rose-400 hover:text-rose-300 transition-colors flex items-center gap-1 hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Limpar Banco de Dados
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* FOOTER */}
      <footer className="w-full border-t border-[#151A29]/60 py-6 px-5 text-center">
        <p className="text-xs sm:text-[13px] text-[#5A657D]">
          pornhub 3.0 · Simples, rápido e prático.
        </p>
      </footer>
    </div>
  );
}
