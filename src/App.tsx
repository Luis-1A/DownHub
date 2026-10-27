import React, { useState, useEffect, useRef } from 'react';
import {
  Download,
  Play,
  Pause,
  Film,
  Music,
  Copy,
  Check,
  Trash2,
  History,
  Layers,
  Sparkles,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  X,
  Volume2,
  VolumeX,
  CheckCircle2,
  ArrowRight,
  Flame,
  Zap,
  Maximize2,
  Cloud,
  FileVideo,
  Radio
} from 'lucide-react';
import {
  testFirebaseConnection,
  saveDownloadToFirestore,
  fetchDownloadsFromFirestore,
  deleteDownloadFromFirestore,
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

const POPULAR_PLATFORMS = [
  { name: 'Pornhub', color: 'from-amber-600 to-amber-500', sample: 'https://www.pornhub.com/view_video.php?viewkey=648f93630f9a2' },
  { name: 'TikTok', color: 'from-pink-600 to-rose-500', sample: 'https://vt.tiktok.com/ZSgV5fY7m/' },
  { name: 'YouTube', color: 'from-red-600 to-red-500', sample: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
  { name: 'Twitter / X', color: 'from-blue-600 to-cyan-500', sample: 'https://x.com/NASA/status/1788647039578030219' },
  { name: 'Instagram', color: 'from-purple-600 to-pink-500', sample: 'https://www.instagram.com/reel/C7X3o4Xp5YQ/' },
  { name: 'Reddit', color: 'from-orange-600 to-red-500', sample: 'https://www.reddit.com/r/videos/comments/test/' },
  { name: 'Direct MP4', color: 'from-emerald-600 to-teal-500', sample: 'https://www.w3schools.com/html/mov_bbb.mp4' },
  { name: 'Direct HD', color: 'from-cyan-600 to-blue-500', sample: 'https://media.w3.org/2010/05/sintel/trailer.mp4' },
];

export default function App() {
  const [urlInput, setUrlInput] = useState('');
  const [downloadFormat, setDownloadFormat] = useState<'video' | 'audio'>('video');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeMedia, setActiveMedia] = useState<ExtractedMedia | null>(null);
  const [firebaseActive, setFirebaseActive] = useState(false);
  
  // Navigation tabs: 'single' | 'batch' | 'history'
  const [activeTab, setActiveTab] = useState<'single' | 'batch' | 'history'>('single');
  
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadStatusText, setDownloadStatusText] = useState('');

  // Initialize Firebase connection and sync cloud history
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await testFirebaseConnection();
        if (mounted) setFirebaseActive(true);

        const cloudItems = await fetchDownloadsFromFirestore();
        if (mounted && cloudItems && cloudItems.length > 0) {
          setHistory((prev) => {
            const map = new Map<string, HistoryItem>();
            // Add local
            for (const item of prev) map.set(item.url, item);
            // Merge cloud
            for (const c of cloudItems) {
              if (!map.has(c.url)) {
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
            return Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp).slice(0, 50);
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

  // Handle single resolve (Tier 1: Server /api/resolve, Tier 2: Client-side direct extractor for Vercel)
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
      // Guard against HTML pages on Vercel SPA (which throw SyntaxError on res.json())
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        if (data && data.success && data.media) {
          media = data.media;
        }
      }
    } catch (apiErr) {
      console.warn('[pornhub3.0] Backend route not available, failing over to client extractor:', apiErr);
    }

    // 2. Attempt Client-Side Direct Extractor (Primary for Vercel deployments & static hosts)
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
        'Pedimos sinceras desculpas pelo transtorno! Não conseguimos extrair a mídia deste link no momento. Por favor, verifique se a postagem é pública e tente novamente.'
      );
      setIsLoading(false);
      return;
    }

    setActiveMedia(media);

    // Add to history and sync with Firebase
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

    // Asynchronously record to Firebase Firestore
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

  // High-performance robust download with multi-tier fallback (Blob fetch + direct browser anchor)
  const triggerDownload = async (downloadUrl: string, filename: string) => {
    const cleanFilename = filename.replace(/[^\w\s.-]/gi, '_').trim() || 'pornhub3.0_media.mp4';
    setDownloadProgress(10);
    setDownloadStatusText('Conectando ao stream...');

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
          setDownloadProgress(50);
          setDownloadStatusText('Baixando dados de alta velocidade...');
          const blob = await res.blob();
          setDownloadProgress(95);
          setDownloadStatusText('Salvando arquivo...');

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
          setTimeout(() => setDownloadProgress(null), 1800);
          return;
        }
      }
    } catch {}

    // 2. Direct browser anchor fallback (Works on Vercel SPA without serverless)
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
    setTimeout(() => setDownloadProgress(null), 1500);
  };

  // Delete from history
  const handleDeleteHistoryItem = (item: HistoryItem) => {
    setHistory((prev) => prev.filter((i) => i.id !== item.id));
    deleteDownloadFromFirestore(item.id);
  };

  // Batch resolve (with client-side fallback for Vercel)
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

    // 1. Try server batch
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

    // 2. Fallback: Client-side concurrent batch resolve (for Vercel)
    if (!batchSuccess) {
      const results = await Promise.allSettled(
        urls.slice(0, 15).map(async (u) => {
          const media = await resolveClientDirect(u);
          if (!media) throw new Error('Não foi possível extrair');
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

  // Clipboard paste helper
  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrlInput(text.trim());
        handleResolve(text.trim());
      }
    } catch {
      // Fallback
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#08080a] text-zinc-100 flex flex-col selection:bg-[#ff9900] selection:text-black">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-50 bg-[#0e0e13]/90 backdrop-blur-md border-b border-zinc-800/80 px-4 lg:px-8 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          {/* pornhub3.0 Iconic Brand */}
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => setActiveTab('single')}>
            <div className="flex items-center tracking-tight text-2xl font-black select-none">
              <span className="text-white">pornhub</span>
              <span className="bg-[#ff9900] text-black font-black px-2 py-0.5 rounded ml-1 text-xl shadow-[0_0_12px_rgba(255,153,0,0.5)]">
                3.0
              </span>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-zinc-800/80 text-amber-400 border border-amber-500/20">
              <Zap className="w-3 h-3 fill-amber-400 text-amber-400" />
              Ultra Fast Engine
            </span>
            {firebaseActive && (
              <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
                <Cloud className="w-3 h-3" />
                Firebase Conectado
              </span>
            )}
          </div>

          {/* Navigation Controls */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('single')}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'single'
                  ? 'bg-[#ff9900] text-black font-bold shadow-md shadow-[#ff9900]/20'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-800/60'
              }`}
            >
              Baixador
            </button>

            <button
              onClick={() => setActiveTab('batch')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'batch'
                  ? 'bg-[#ff9900] text-black font-bold shadow-md shadow-[#ff9900]/20'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-800/60'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span className="hidden xs:inline">Em Lote</span>
            </button>

            <button
              onClick={() => setActiveTab('history')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'history'
                  ? 'bg-[#ff9900] text-black font-bold shadow-md shadow-[#ff9900]/20'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-800/60'
              }`}
            >
              <History className="w-4 h-4" />
              <span className="hidden xs:inline">Histórico</span>
              {history.length > 0 && (
                <span className="ml-1 px-1.5 py-0.2 bg-zinc-800 text-amber-400 text-xs rounded-full border border-zinc-700">
                  {history.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8 flex flex-col items-center">
        {/* SINGLE DOWNLOADER TAB */}
        {activeTab === 'single' && (
          <div className="w-full flex flex-col items-center space-y-6">
            {/* Header Hero */}
            <div className="text-center max-w-2xl space-y-2 pt-2 pb-1">
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white flex items-center justify-center gap-2">
                Download Multimídia Sem Limites
              </h1>
              <p className="text-sm sm:text-base text-zinc-400">
                Baixe vídeos e áudios em Full HD (1080p, 720p, MP3) instantaneamente. Sem login, sem anúncios, 100% gratuito.
              </p>
            </div>

            {/* Input Bar & Controls */}
            <div className="w-full max-w-3xl bg-[#121218] p-3 sm:p-4 rounded-2xl border border-zinc-800/90 shadow-2xl shadow-black/80 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleResolve()}
                    placeholder="Cole o link do vídeo aqui (Pornhub, TikTok, YouTube, X, Instagram...)"
                    className="w-full bg-[#181822] text-white placeholder-zinc-500 px-4 py-3.5 pr-20 rounded-xl border border-zinc-700/60 focus:border-[#ff9900] focus:ring-1 focus:ring-[#ff9900] outline-none transition-all text-sm sm:text-base"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {urlInput && (
                      <button
                        onClick={() => setUrlInput('')}
                        className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-700/50"
                        title="Limpar campo"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={handlePasteClipboard}
                      className="px-2 py-1 text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-amber-400 rounded-lg border border-zinc-700 transition-colors"
                      title="Colar da área de transferência"
                    >
                      Colar
                    </button>
                  </div>
                </div>

                {/* Primary Download Button */}
                <button
                  onClick={() => handleResolve()}
                  disabled={isLoading}
                  className="bg-[#ff9900] hover:bg-[#ffa726] text-black font-extrabold px-6 py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#ff9900]/25 disabled:opacity-50 disabled:cursor-not-allowed hover:scale-[1.02] active:scale-[0.98]"
                >
                  {isLoading ? (
                    <>
                      <RefreshCw className="w-5 h-5 animate-spin" />
                      <span>Processando...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-5 h-5 stroke-[2.5]" />
                      <span>BAIXAR</span>
                    </>
                  )}
                </button>
              </div>

              {/* Format Switcher */}
              <div className="flex items-center justify-between pt-1 border-t border-zinc-800/60 text-xs text-zinc-400">
                <div className="flex items-center gap-3">
                  <span className="font-medium text-zinc-400">Formato:</span>
                  <div className="flex items-center bg-[#181822] p-1 rounded-lg border border-zinc-700/60">
                    <button
                      onClick={() => setDownloadFormat('video')}
                      className={`flex items-center gap-1 px-3 py-1 rounded-md transition-all ${
                        downloadFormat === 'video'
                          ? 'bg-[#ff9900] text-black font-bold shadow'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Film className="w-3.5 h-3.5" />
                      Vídeo (MP4)
                    </button>
                    <button
                      onClick={() => setDownloadFormat('audio')}
                      className={`flex items-center gap-1 px-3 py-1 rounded-md transition-all ${
                        downloadFormat === 'audio'
                          ? 'bg-[#ff9900] text-black font-bold shadow'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Music className="w-3.5 h-3.5" />
                      Áudio (MP3)
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {firebaseActive && (
                    <span className="hidden sm:flex items-center gap-1 text-zinc-400">
                      <Cloud className="w-3.5 h-3.5 text-amber-400" />
                      <span>Firestore Sync Ativo</span>
                    </span>
                  )}
                  <div className="hidden sm:flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Sem login obrigatório</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Error Message */}
            {errorMsg && (
              <div className="w-full max-w-3xl bg-red-950/40 border border-red-800/70 text-red-200 px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                <button onClick={() => setErrorMsg(null)} className="text-red-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Platform Quick-Test Chips */}
            <div className="w-full max-w-3xl flex flex-wrap items-center justify-center gap-2 pt-1">
              <span className="text-xs text-zinc-500 font-medium">Testar com 1 clique:</span>
              {POPULAR_PLATFORMS.map((p) => (
                <button
                  key={p.name}
                  onClick={() => {
                    setUrlInput(p.sample);
                    handleResolve(p.sample);
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs bg-[#14141c] hover:bg-zinc-800 text-zinc-300 hover:text-amber-400 border border-zinc-800/90 transition-all flex items-center gap-1.5"
                >
                  <span className={`w-2 h-2 rounded-full bg-gradient-to-r ${p.color}`} />
                  {p.name}
                </button>
              ))}
            </div>

            {/* RESOLVED MEDIA CARD */}
            {activeMedia && (
              <div className="w-full max-w-3xl bg-[#121218] border border-amber-500/30 rounded-2xl p-4 sm:p-6 shadow-2xl shadow-black space-y-5 animate-in fade-in duration-300">
                {/* Media Header & Tag */}
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-xs font-black bg-[#ff9900] text-black">
                        {activeMedia.platformLabel.toUpperCase()}
                      </span>
                      {activeMedia.duration > 0 && (
                        <span className="text-xs text-zinc-400 font-medium">
                          ⏱ {formatDuration(activeMedia.duration)}
                        </span>
                      )}
                      {activeMedia.views && (
                        <span className="text-xs text-zinc-400 font-medium">
                          👁 {activeMedia.views}
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg sm:text-xl font-bold text-white line-clamp-2 leading-snug">
                      {activeMedia.title}
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Canal / Autor: <span className="text-zinc-200 font-semibold">{activeMedia.author}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => copyToClipboard(activeMedia.sourceUrl)}
                      className="p-2 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors"
                      title="Copiar link original"
                    >
                      {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                    <a
                      href={activeMedia.directVideoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors"
                      title="Abrir URL direta da mídia"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>

                {/* Video Player Preview: Embedded YouTube Player for YouTube, HTML5 video for direct/other platforms */}
                <div className="relative rounded-xl overflow-hidden bg-black aspect-video border border-zinc-800 group shadow-inner">
                  {activeMedia.platform === 'youtube' && activeMedia.youtubeId ? (
                    <iframe
                      src={`https://www.youtube-nocookie.com/embed/${activeMedia.youtubeId}?autoplay=0&rel=0&modestbranding=1`}
                      title={activeMedia.title}
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <video
                      ref={videoRef}
                      src={activeMedia.proxyVideoUrl || activeMedia.directVideoUrl}
                      poster={activeMedia.thumbnail}
                      controls
                      playsInline
                      className="w-full h-full object-contain"
                      onPlay={() => setIsPlaying(true)}
                      onPause={() => setIsPlaying(false)}
                    />
                  )}
                </div>

                {/* Download Progress Bar if downloading */}
                {downloadProgress !== null && (
                  <div className="w-full space-y-2 bg-zinc-900 p-3.5 rounded-xl border border-amber-500/40">
                    <div className="flex justify-between text-xs text-amber-400 font-semibold">
                      <span>{downloadStatusText || 'Transferindo arquivo...'}</span>
                      <span>{downloadProgress}%</span>
                    </div>
                    <div className="w-full h-2.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-500 to-[#ff9900] transition-all duration-200"
                        style={{ width: `${downloadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Quality & Format Download Options */}
                <div className="space-y-3 pt-2 border-t border-zinc-800">
                  <h3 className="text-sm font-semibold text-zinc-300 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Download className="w-4 h-4 text-[#ff9900]" />
                      Opções de Download Disponíveis:
                    </span>
                    <span className="text-xs text-emerald-400 font-normal">
                      ✓ Download Direto Ativo
                    </span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {/* Primary direct video */}
                    <button
                      onClick={() =>
                        triggerDownload(
                          activeMedia.proxyVideoUrl || activeMedia.directVideoUrl,
                          `${activeMedia.title}.mp4`
                        )
                      }
                      className="flex items-center justify-between p-3.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-black font-extrabold transition-all shadow-md shadow-amber-500/20 hover:scale-[1.01]"
                    >
                      <div className="flex items-center gap-2">
                        <Film className="w-4 h-4 stroke-[2.5]" />
                        <span>Download MP4 (Melhor Qualidade)</span>
                      </div>
                      <span className="text-xs bg-black/20 px-2 py-0.5 rounded text-black font-black">
                        HD MP4
                      </span>
                    </button>

                    {/* Audio MP3 download */}
                    <button
                      onClick={() =>
                        triggerDownload(
                          activeMedia.proxyAudioUrl || activeMedia.directVideoUrl,
                          `${activeMedia.title}.mp3`
                        )
                      }
                      className="flex items-center justify-between p-3.5 rounded-xl bg-[#1c1c28] hover:bg-[#252536] text-white font-bold transition-all border border-zinc-700/80 hover:scale-[1.01]"
                    >
                      <div className="flex items-center gap-2">
                        <Music className="w-4 h-4 text-amber-400" />
                        <span>Download Áudio MP3 (320kbps)</span>
                      </div>
                      <span className="text-xs bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded font-bold">
                        MP3
                      </span>
                    </button>

                    {/* Additional available qualities */}
                    {activeMedia.qualities &&
                      activeMedia.qualities.slice(0, 4).map((q, idx) => (
                        <button
                          key={idx}
                          onClick={() =>
                            triggerDownload(
                              q.proxyUrl || q.url,
                              `${activeMedia.title}_${q.quality}.mp4`
                            )
                          }
                          className="flex items-center justify-between p-3 rounded-xl bg-[#161622] hover:bg-zinc-800 text-zinc-200 font-semibold transition-all border border-zinc-700/50 text-sm"
                        >
                          <div className="flex items-center gap-2">
                            <Download className="w-3.5 h-3.5 text-amber-400" />
                            <span>{q.label}</span>
                          </div>
                          {q.size && (
                            <span className="text-xs text-zinc-400 font-mono">
                              {q.size}
                            </span>
                          )}
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* BATCH DOWNLOAD TAB */}
        {activeTab === 'batch' && (
          <div className="w-full max-w-3xl space-y-6">
            <div className="text-center space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center justify-center gap-2">
                <Layers className="w-7 h-7 text-[#ff9900]" />
                Download em Lote (Batch)
              </h2>
              <p className="text-sm text-zinc-400">
                Cole vários links (um por linha). O pornhub3.0 processará todos simultaneamente para download rápido.
              </p>
            </div>

            <div className="bg-[#121218] p-4 sm:p-6 rounded-2xl border border-zinc-800 space-y-4">
              <textarea
                rows={6}
                value={batchInput}
                onChange={(e) => setBatchInput(e.target.value)}
                placeholder="https://www.pornhub.com/view_video.php?viewkey=...&#10;https://www.tiktok.com/@...&#10;https://www.youtube.com/watch?v=...&#10;https://x.com/..."
                className="w-full bg-[#181822] text-white placeholder-zinc-500 p-4 rounded-xl border border-zinc-700/60 focus:border-[#ff9900] outline-none font-mono text-sm leading-relaxed"
              />

              <div className="flex items-center justify-between">
                <span className="text-xs text-zinc-400">
                  {batchInput.split('\n').filter((l) => l.trim()).length} links inseridos (máx. 15 por vez)
                </span>
                <button
                  onClick={handleBatchResolve}
                  disabled={isBatchLoading}
                  className="bg-[#ff9900] hover:bg-[#ffa726] text-black font-extrabold px-6 py-2.5 rounded-xl flex items-center gap-2 transition-all shadow-md shadow-[#ff9900]/20 disabled:opacity-50"
                >
                  {isBatchLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Processando Lote...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4 stroke-[2.5]" />
                      <span>Processar Links</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Batch Results List */}
            {batchResults.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  Resultados do Lote ({batchResults.filter((r) => r.success).length}/{batchResults.length})
                </h3>

                <div className="space-y-2">
                  {batchResults.map((item, index) => (
                    <div
                      key={index}
                      className="bg-[#121218] border border-zinc-800 p-3 rounded-xl flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="flex items-center gap-3 overflow-hidden">
                        {item.media?.thumbnail ? (
                          <img
                            src={item.media.thumbnail}
                            alt=""
                            className="w-16 h-10 object-cover rounded bg-black shrink-0"
                          />
                        ) : (
                          <div className="w-16 h-10 bg-zinc-800 rounded flex items-center justify-center shrink-0">
                            <Film className="w-5 h-5 text-zinc-500" />
                          </div>
                        )}
                        <div className="truncate">
                          <p className="font-bold text-white truncate">
                            {item.media?.title || item.url}
                          </p>
                          <p className="text-xs text-zinc-400">
                            {item.media?.platformLabel || 'Vídeo'}
                          </p>
                        </div>
                      </div>

                      {item.success && item.media ? (
                        <button
                          onClick={() =>
                            triggerDownload(
                              item.media!.proxyVideoUrl || item.media!.directVideoUrl,
                              `${item.media!.title}.mp4`
                            )
                          }
                          className="px-3 py-1.5 bg-[#ff9900] hover:bg-[#ffa726] text-black font-bold text-xs rounded-lg shrink-0 flex items-center gap-1.5 shadow"
                        >
                          <Download className="w-3.5 h-3.5 stroke-[2.5]" />
                          Baixar MP4
                        </button>
                      ) : (
                        <span className="text-xs text-red-400 font-medium px-2 py-1 bg-red-950/40 rounded">
                          Falha
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* HISTORY TAB */}
        {activeTab === 'history' && (
          <div className="w-full max-w-3xl space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
                  <History className="w-6 h-6 text-[#ff9900]" />
                  Histórico de Downloads
                </h2>
                <p className="text-xs text-zinc-400 flex items-center gap-1.5 mt-0.5">
                  <span>Salvo localmente e sincronizado na Nuvem</span>
                  {firebaseActive && (
                    <span className="text-emerald-400 font-medium flex items-center gap-0.5">
                      <Cloud className="w-3 h-3 inline" />
                      (Firestore Ativo)
                    </span>
                  )}
                </p>
              </div>

              {history.length > 0 && (
                <button
                  onClick={() => {
                    setHistory([]);
                    localStorage.removeItem('pornhub3_history');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-950/40 hover:bg-red-900/60 text-red-300 border border-red-800/60 flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Limpar Histórico
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div className="bg-[#121218] border border-zinc-800 rounded-2xl p-12 text-center space-y-3">
                <History className="w-12 h-12 text-zinc-600 mx-auto stroke-1" />
                <h3 className="text-base font-semibold text-zinc-300">
                  Nenhum download recente ainda
                </h3>
                <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                  Os vídeos e áudios que você baixar aparecerão aqui para fácil acesso posterior.
                </p>
                <button
                  onClick={() => setActiveTab('single')}
                  className="px-4 py-2 bg-[#ff9900] text-black font-bold text-xs rounded-xl hover:bg-[#ffa726] transition-colors inline-flex items-center gap-1.5"
                >
                  Ir para o Baixador
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="bg-[#121218] border border-zinc-800/90 hover:border-zinc-700 p-3 rounded-xl flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-3 overflow-hidden">
                      {item.thumbnail ? (
                        <img
                          src={item.thumbnail}
                          alt=""
                          className="w-16 h-12 object-cover rounded-lg bg-black shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-12 bg-zinc-800 rounded-lg flex items-center justify-center shrink-0">
                          <Film className="w-5 h-5 text-zinc-500" />
                        </div>
                      )}
                      <div className="truncate">
                        <h4 className="font-bold text-white text-sm truncate">
                          {item.title}
                        </h4>
                        <div className="flex items-center gap-2 text-xs text-zinc-400">
                          <span className="text-[#ff9900] font-semibold">{item.platformLabel}</span>
                          <span>•</span>
                          <span>{new Date(item.timestamp).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => {
                          setUrlInput(item.url);
                          setActiveTab('single');
                          handleResolve(item.url);
                        }}
                        className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold rounded-lg transition-colors"
                      >
                        Reabrir
                      </button>
                      <button
                        onClick={() => triggerDownload(item.downloadUrl, `${item.title}.mp4`)}
                        className="p-1.5 bg-[#ff9900] hover:bg-[#ffa726] text-black rounded-lg transition-colors"
                        title="Baixar novamente"
                      >
                        <Download className="w-4 h-4 stroke-[2.5]" />
                      </button>
                      <button
                        onClick={() => handleDeleteHistoryItem(item)}
                        className="p-1.5 text-zinc-500 hover:text-red-400 rounded-lg transition-colors"
                        title="Remover do histórico"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Minimal, Clean Dark Footer */}
      <footer className="mt-auto border-t border-zinc-800/80 bg-[#0a0a0e] py-6 px-4">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-zinc-300">pornhub 3.0</span>
            <span>—</span>
            <span>Motor de Download Multimídia de Alta Velocidade</span>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-emerald-400 font-medium">✓ Sem Autenticação Obrigatória</span>
            <span>•</span>
            <span className="text-zinc-400">100% Gratuito & Livre</span>
            <span>•</span>
            <span className="text-amber-400">🔥 Firebase Firestore Conectado</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
