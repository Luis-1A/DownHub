import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Download,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Film,
  Music,
  Check,
  Clipboard,
  X,
  Trash2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Sparkles,
  RefreshCw,
  Clock,
  ArrowRight,
  Star,
  Share2,
  Link2,
  Sun,
  Moon,
  Smartphone,
  ListVideo,
  Menu
} from 'lucide-react';
import {
  testFirebaseConnection,
  saveDownloadToFirestore,
  fetchDownloadsFromFirestore,
  deleteDownloadFromFirestore,
  autoCleanupFirestore,
  clearAllFirestoreDownloads,
  type CloudDownloadRecord
} from './lib/firebase.ts';

// Platform recognition map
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
  'twitch.tv': 'Twitch',
  'whatsapp.com': 'WhatsApp'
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

// ---------------------------------------------------------------------------
// YOUTUBE DESATIVADO NA INTERFACE (decisão do Luis, 11/12/2026).
// O código de extração do YouTube NÃO foi apagado: server/extractors.ts
// (incluindo o retry tv_embedded do PR #5 e o código de PO Token/cookies)
// continua intacto, assim como api/resolve.ts e server.ts — só o fluxo da
// interface bloqueia, com o aviso dado pelo mascote urso. Para reativar o
// YouTube um dia, basta trocar YOUTUBE_DESATIVADO para false e devolver o
// YouTube aos destaques abaixo.
// ---------------------------------------------------------------------------
const YOUTUBE_DESATIVADO = true;

function isYouTubeUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.replace(/^www\./, '');
    return (
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be' ||
      host === 'music.youtube.com'
    );
  } catch {
    return /youtu\.?be|youtube\.com/i.test(raw);
  }
}

const YOUTUBE_AVISO_URSO =
  'Oi, sou eu, o urso do DownHub! 🐻 O YouTube não tá funcionando no momento — ele tá bloqueando os downloads por aqui. Cola um link do TikTok ou do Instagram que eu baixo pra você! 💚';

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
  streamUrl?: string;
  proxyVideoUrl?: string;
  downloadVideoUrl?: string;
  audioUrl?: string;
  proxyAudioUrl?: string;
  downloadAudioUrl?: string;
  qualities: MediaQuality[];
  views?: string;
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

interface HistoryItem {
  id: string;
  title: string;
  platform: string;
  platformLabel: string;
  thumbnail?: string;
  url: string;
  downloadUrl: string;
  timestamp: number;
  format: 'video' | 'audio';
  cloudSynced?: boolean;
}

// ---------------------------------------------------------------------------
// URSO MASCOTE (SVG desenhado em código — mexe e reage)
// Mesmo modelo do primeiro urso do Luis: cabeça larga, olhões brancos com
// pupila escura, focinho claro, bochechas rosadas, cachecol de mel e os dois
// braços acenando. As reações vêm do data-humor do dispararHumor(); as
// pupilas (.pupila) seguem o ponteiro pelo olharPara(). Acessórios do
// desenho original: fones de ouvido no formato mp3 e óculos com o histórico
// aberto. Partes separadas por classe para o CSS animar cada uma.
// ---------------------------------------------------------------------------
function UrsoMascote({
  humor,
  formato,
  historyOpen,
}: {
  humor: string;
  formato: 'mp4' | 'mp3';
  historyOpen: boolean;
}) {
  return (
    <svg
      className={`urso ${formato === 'mp3' ? 'fones' : ''} ${historyOpen ? 'oculos' : ''}`}
      data-humor={humor}
      viewBox="0 0 380 336"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id="urso-pelo" cx="38%" cy="26%" r="86%">
          <stop offset="0%" stopColor="#c99768" />
          <stop offset="56%" stopColor="#b98259" />
          <stop offset="100%" stopColor="#a56f45" />
        </radialGradient>
        <radialGradient id="urso-corpo" cx="42%" cy="12%" r="95%">
          <stop offset="0%" stopColor="#b57a4e" />
          <stop offset="58%" stopColor="#98653f" />
          <stop offset="100%" stopColor="#875633" />
        </radialGradient>
        <radialGradient id="urso-focinho" cx="42%" cy="28%" r="82%">
          <stop offset="0%" stopColor="#fff0d6" />
          <stop offset="62%" stopColor="#f3d9bd" />
          <stop offset="100%" stopColor="#eac79c" />
        </radialGradient>
        <linearGradient id="urso-cachecol" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffd06b" />
          <stop offset="58%" stopColor="#ffbd59" />
          <stop offset="100%" stopColor="#f2a93f" />
        </linearGradient>
        <linearGradient id="urso-cachecol-no" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f2a24a" />
          <stop offset="100%" stopColor="#e8913a" />
        </linearGradient>
        <linearGradient id="urso-fone" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3d4a5e" />
          <stop offset="100%" stopColor="#2f3a4a" />
        </linearGradient>
        <filter id="urso-soft" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <clipPath id="urso-clip-cabeca">
          <path d="M190 48 C268 48 330 96 330 170 C330 238 270 292 190 292 C110 292 50 238 50 170 C50 96 112 48 190 48 Z" />
        </clipPath>
        <clipPath id="urso-clip-corpo">
          <path d="M30 336 L30 316 C30 266 102 236 190 236 C278 236 350 266 350 316 L350 336 Z" />
        </clipPath>
      </defs>

      {/* orelhas redondas com interior claro, como no desenho original */}
      <g className="orelha orelha-e">
        <circle cx="100" cy="68" r="52" fill="url(#urso-pelo)" />
        <circle cx="100" cy="70" r="26" fill="#f3d9bd" />
        <circle cx="100" cy="73" r="17" fill="#e9c69b" opacity="0.55" />
        <path d="M66 42 Q82 28 102 25" stroke="#d8a878" strokeWidth="6" fill="none" strokeLinecap="round" opacity="0.75" />
      </g>
      <g className="orelha orelha-d">
        <circle cx="280" cy="68" r="52" fill="url(#urso-pelo)" />
        <circle cx="280" cy="70" r="26" fill="#f3d9bd" />
        <circle cx="280" cy="73" r="17" fill="#e9c69b" opacity="0.55" />
        <path d="M314 42 Q298 28 278 25" stroke="#d8a878" strokeWidth="6" fill="none" strokeLinecap="round" opacity="0.75" />
      </g>

      {/* corpo: a cúpula marrom mais escura do modelo original */}
      <path
        className="corpo"
        d="M30 336 L30 316 C30 266 102 236 190 236 C278 236 350 266 350 316 L350 336 Z"
        fill="url(#urso-corpo)"
      />
      <g clipPath="url(#urso-clip-corpo)">
        <path d="M350 316 C350 266 278 236 190 236 C262 252 310 288 322 336 L350 336 Z" fill="#6f4525" opacity="0.16" />
        <ellipse cx="126" cy="262" rx="76" ry="24" fill="#d8a878" opacity="0.14" filter="url(#urso-soft)" />
      </g>

      {/* cachecol de mel com nó laranja */}
      <path
        className="cachecol"
        d="M92 282 Q190 312 288 282"
        fill="none"
        stroke="url(#urso-cachecol)"
        strokeWidth="34"
        strokeLinecap="round"
      />
      <path d="M104 282 Q112 292 110 304 M276 282 Q268 292 270 304" stroke="#e8913a" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.55" />
      <g className="cachecol-pontas">
        <rect x="168" y="288" width="44" height="40" rx="13" fill="url(#urso-cachecol-no)" />
        <path d="M177 299 Q190 307 203 299" stroke="#c96f24" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.55" />
      </g>

      {/* braços dos dois lados, com a almofadinha clara na ponta */}
      <g className="braco braco-acena">
        <rect x="16" y="224" width="56" height="120" rx="28" fill="url(#urso-pelo)" />
        <path d="M58 232 C66 268 66 308 56 340 L38 344 C52 308 54 268 46 230 Z" fill="#8a5a34" opacity="0.12" />
        <circle cx="44" cy="316" r="14" fill="#f3d9bd" />
      </g>
      <g className="braco braco-celular">
        <rect x="308" y="224" width="56" height="120" rx="28" fill="url(#urso-pelo)" />
        <path d="M322 232 C314 268 314 308 324 340 L342 344 C328 308 326 268 334 230 Z" fill="#8a5a34" opacity="0.12" />
        <circle cx="336" cy="316" r="14" fill="#f3d9bd" />
      </g>

      {/* arco dos fones atrás da cabeça; as conchas vêm na frente */}
      <path
        className="fone arco"
        d="M52 198 C52 96 112 44 190 44 C268 44 328 96 328 198"
        fill="none"
        stroke="#2f3a4a"
        strokeWidth="16"
        strokeLinecap="round"
      />

      {/* cabeça larga do modelo original */}
      <g className="cabeca">
        <path
          d="M190 48 C268 48 330 96 330 170 C330 238 270 292 190 292 C110 292 50 238 50 170 C50 96 112 48 190 48 Z"
          fill="url(#urso-pelo)"
        />
        <g clipPath="url(#urso-clip-cabeca)">
          <path d="M330 170 C330 238 270 292 190 292 C258 270 302 224 312 150 C318 100 296 62 254 48 C300 62 330 108 330 170 Z" fill="#8a5a34" opacity="0.12" />
          <ellipse cx="132" cy="82" rx="78" ry="30" fill="#e2b07e" opacity="0.16" filter="url(#urso-soft)" />
        </g>

        {/* sobrancelhas: escondidas no normal, aparecem nas reações */}
        <path className="sobr sobr-e" d="M100 114 Q121 104 142 112" stroke="#3a2218" strokeWidth="9" fill="none" strokeLinecap="round" />
        <path className="sobr sobr-d" d="M238 112 Q259 104 280 114" stroke="#3a2218" strokeWidth="9" fill="none" strokeLinecap="round" />

        {/* olhões brancos com pupila escura e brilho */}
        <g className="olho olho-e">
          <circle cx="132" cy="162" r="30" fill="#ffffff" />
          <g className="pupila">
            <circle cx="132" cy="162" r="16" fill="#3a2218" />
            <circle cx="126" cy="155" r="5.5" fill="#ffffff" />
            <circle cx="139" cy="170" r="2.6" fill="#ffffff" opacity="0.9" />
          </g>
          <circle cx="148" cy="146" r="6" fill="#ffffff" opacity="0.9" />
        </g>
        <g className="olho olho-d">
          <circle cx="248" cy="162" r="30" fill="#ffffff" />
          <g className="pupila">
            <circle cx="248" cy="162" r="16" fill="#3a2218" />
            <circle cx="242" cy="155" r="5.5" fill="#ffffff" />
            <circle cx="255" cy="170" r="2.6" fill="#ffffff" opacity="0.9" />
          </g>
          <circle cx="264" cy="146" r="6" fill="#ffffff" opacity="0.9" />
        </g>
        <path className="olho-fechado" d="M104 166 Q132 138 160 166" stroke="#3a2218" strokeWidth="8" fill="none" strokeLinecap="round" />
        <path className="olho-fechado" d="M220 166 Q248 138 276 166" stroke="#3a2218" strokeWidth="8" fill="none" strokeLinecap="round" />
        <path className="olho-sono" d="M106 156 Q132 176 158 156" stroke="#3a2218" strokeWidth="8" fill="none" strokeLinecap="round" />
        <path className="olho-sono" d="M222 156 Q248 176 274 156" stroke="#3a2218" strokeWidth="8" fill="none" strokeLinecap="round" />
        <path className="olho-tonto" d="M116 146 L148 178 M148 146 L116 178" stroke="#3a2218" strokeWidth="8" fill="none" strokeLinecap="round" />
        <path className="olho-tonto" d="M232 146 L264 178 M264 146 L232 178" stroke="#3a2218" strokeWidth="8" fill="none" strokeLinecap="round" />

        {/* bochechas rosadas */}
        <ellipse className="bochecha" cx="90" cy="224" rx="20" ry="12" fill="#ff7d6e" opacity="0.6" />
        <ellipse className="bochecha" cx="290" cy="224" rx="20" ry="12" fill="#ff7d6e" opacity="0.6" />

        {/* focinho claro, nariz oval e boca em ω */}
        <ellipse className="focinho" cx="190" cy="226" rx="64" ry="46" fill="url(#urso-focinho)" />
        <ellipse className="nariz" cx="190" cy="204" rx="24" ry="16" fill="#3a2218" />
        <ellipse cx="181" cy="198" rx="7" ry="3.6" fill="#ffffff" opacity="0.45" transform="rotate(-14 181 198)" />
        <path
          className="boca-sorriso"
          d="M190 216 L190 232 M190 232 Q174 248 158 236 M190 232 Q206 248 222 236"
          stroke="#3a2218"
          strokeWidth="7"
          fill="none"
          strokeLinecap="round"
        />
        <g className="boca-aberta">
          <path d="M162 232 Q190 268 218 232 Q190 246 162 232 Z" fill="#8a2f35" />
          <ellipse cx="190" cy="252" rx="13" ry="6" fill="#ff8fa3" />
        </g>
        <path className="boca-triste" d="M166 252 Q190 234 214 252" stroke="#3a2218" strokeWidth="7" fill="none" strokeLinecap="round" />
        <ellipse className="boca-o" cx="190" cy="244" rx="10" ry="13" fill="#8a2f35" />
        <path className="boca-reta" d="M168 244 Q190 238 212 246" stroke="#3a2218" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path className="lagrima" d="M116 192 C125 205 126 215 116 220 C106 215 107 204 116 192 Z" fill="#8fd3ff" />

        {/* óculos do histórico aberto */}
        <circle className="lente lente-e" cx="132" cy="162" r="38" fill="#ffffff" fillOpacity="0.14" stroke="#3a2218" strokeWidth="8" />
        <circle className="lente lente-d" cx="248" cy="162" r="38" fill="#ffffff" fillOpacity="0.14" stroke="#3a2218" strokeWidth="8" />
        <path className="ponte" d="M170 158 L210 158" stroke="#3a2218" strokeWidth="8" strokeLinecap="round" />
      </g>

      {/* conchas dos fones (formato mp3) */}
      <g className="fone fone-e">
        <rect x="20" y="128" width="44" height="84" rx="22" fill="url(#urso-fone)" />
        <rect x="29" y="137" width="26" height="66" rx="13" fill="none" stroke="#ffbd59" strokeWidth="7" />
        <rect x="38" y="150" width="8" height="40" rx="4" fill="#46536a" />
      </g>
      <g className="fone fone-d">
        <rect x="316" y="128" width="44" height="84" rx="22" fill="url(#urso-fone)" />
        <rect x="325" y="137" width="26" height="66" rx="13" fill="none" stroke="#ffbd59" strokeWidth="7" />
        <rect x="334" y="150" width="8" height="40" rx="4" fill="#46536a" />
      </g>

      {/* efeitos */}
      <g transform="translate(24 72)"><path className="fx" style={{ '--d': '0s' } as React.CSSProperties} d="M0 -14 Q3 -3 14 0 Q3 3 0 14 Q-3 3 -14 0 Q-3 -3 0 -14 Z" fill="#ffbd59" /></g>
      <g transform="translate(340 60) scale(0.85)"><path className="fx" style={{ '--d': '0.35s' } as React.CSSProperties} d="M0 -14 Q3 -3 14 0 Q3 3 0 14 Q-3 3 -14 0 Q-3 -3 0 -14 Z" fill="#a8d98f" /></g>
      <g transform="translate(66 24) scale(0.75)"><path className="fx" style={{ '--d': '0.7s' } as React.CSSProperties} d="M0 -14 Q3 -3 14 0 Q3 3 0 14 Q-3 3 -14 0 Q-3 -3 0 -14 Z" fill="#ff9db0" /></g>
      <g transform="translate(304 24) scale(0.8)"><path className="fx" style={{ '--d': '1.05s' } as React.CSSProperties} d="M0 -14 Q3 -3 14 0 Q3 3 0 14 Q-3 3 -14 0 Q-3 -3 0 -14 Z" fill="#8fd3ff" /></g>
      <text className="sinal sinal-confuso" x="322" y="72" fill="#ffd166" fontSize="36" fontWeight="800">?</text>
      <text className="sinal sinal-surpreso" x="324" y="72" fill="#ff8fa3" fontSize="36" fontWeight="800">!</text>
      <text className="zzz" x="316" y="82" fill="#9fd8ff" fontSize="20" fontWeight="800">z</text>
      <text className="zzz zzz-2" x="334" y="60" fill="#9fd8ff" fontSize="25" fontWeight="800">z</text>
      <text className="zzz zzz-3" x="352" y="36" fill="#9fd8ff" fontSize="31" fontWeight="800">z</text>
    </svg>
  );
}
export function App() {
  const [url, setUrl] = useState('');
  const [formato, setFormato] = useState<'mp4' | 'mp3'>('mp4');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [media, setMedia] = useState<ExtractedMedia | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Tema claro/escuro, favoritos, aviso do urso, lote, copiar/compartilhar, PWA
  const [tema, setTema] = useState<'escuro' | 'claro'>(() => {
    try {
      return localStorage.getItem('downhub:theme') === 'claro' ? 'claro' : 'escuro';
    } catch {
      return 'escuro';
    }
  });
  const [favoritos, setFavoritos] = useState<HistoryItem[]>([]);
  const [abaDrawer, setAbaDrawer] = useState<'historico' | 'favoritos'>('historico');
  const [mostrarAvisoYouTube, setMostrarAvisoYouTube] = useState(false);
  const [loteAberto, setLoteAberto] = useState(false);
  // Menu hambúrguer da home: agrupa tema, formato, plataformas, lote e instalar app
  const [menuAberto, setMenuAberto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const loteSecaoRef = useRef<HTMLDivElement>(null);
  const [loteTexto, setLoteTexto] = useState('');
  const [loteCarregando, setLoteCarregando] = useState(false);
  const [loteResultados, setLoteResultados] = useState<
    Array<{ url: string; ok: boolean; titulo?: string; plataforma?: string; downloadUrl?: string; erro?: string }>
  >([]);
  const [linkCopiado, setLinkCopiado] = useState(false);
  const [compartilhado, setCompartilhado] = useState(false);
  const [promptInstalar, setPromptInstalar] = useState<any>(null);
  const [showAllQualities, setShowAllQualities] = useState(false);
  const [copied, setCopied] = useState(false);

  // Quality, Audio Volume & Photo Mode timing preferences
  const [selectedQuality, setSelectedQuality] = useState<'auto' | 'max' | '1080p' | '720p' | '480p' | '360p'>('auto');
  const [selectedVolume, setSelectedVolume] = useState<'50' | '75' | '100' | '125' | '150'>('100');
  const [selectedPhotoDuration, setSelectedPhotoDuration] = useState<number>(3);

  // Video Player state & adaptive aspect ratio
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [videoDims, setVideoDims] = useState<{ width: number; height: number } | null>(null);
  const [aspectRatio, setAspectRatio] = useState<number | null>(null); // width / height

  // Bear interactive emotional state & speech management
  const [humor, setHumor] = useState<'normal' | 'feliz' | 'festa' | 'cocegas' | 'pensando' | 'atento' | 'surpreso' | 'confuso' | 'triste' | 'sono' | 'tonto'>('feliz');
  const [balaoFala, setBalaoFala] = useState<string | null>('Oi! Cole um link aqui 👇');
  const speechIdRef = useRef(0);
  const tapTimesRef = useRef<number[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playPromiseRef = useRef<Promise<void> | null>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);

  // Controlled speech trigger: generous duration so speeches don't disappear prematurely
  const dispararHumor = useCallback((novoHumor: typeof humor, fala?: string, duracaoMs: number = 8000) => {
    const currentId = ++speechIdRef.current;
    setHumor(novoHumor);
    if (fala) {
      setBalaoFala(fala);
      if (duracaoMs > 0) {
        setTimeout(() => {
          if (currentId === speechIdRef.current) {
            setHumor('normal');
            setBalaoFala(null);
          }
        }, duracaoMs);
      }
    } else {
      setBalaoFala(null);
    }
  }, []);

  // Pupil tracking logic: follow pointer or look at specific target
  const olharPara = useCallback((x: number, y: number) => {
    const pupilas = document.querySelectorAll<HTMLElement>('.pupila');
    pupilas.forEach((p) => {
      const parent = p.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dx = x - (rect.left + rect.width / 2);
      const dy = y - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy) || 1;
      const maxMove = Math.min(7, dist / 12);
      p.style.transform = `translate(${(dx / dist) * maxMove}px, ${(dy / dist) * maxMove}px)`;
    });
  }, []);

  const olharParaInput = useCallback(() => {
    if (inputRef.current) {
      const r = inputRef.current.getBoundingClientRect();
      olharPara(r.left + r.width / 2, r.top + r.height / 2);
    }
  }, [olharPara]);

  // Global pointer tracking: ONLY moves the eyes smoothly, no spontaneous talk
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      olharPara(e.clientX, e.clientY);
    };

    window.addEventListener('pointermove', handlePointerMove);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, [olharPara]);

  // Menu hambúrguer: fecha ao tocar fora dele ou ao apertar Escape
  useEffect(() => {
    if (!menuAberto) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuAberto(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuAberto(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuAberto]);

  // Bear click interaction (tickles and dizziness) — alterna o balão:
  // se já tem fala na tela, o toque fecha; se não tem, abre com uma frase.
  // (Antes só disparava a frase; com o balão inicial já aberto, o clique
  // parecia não fazer nada — e o alvo era só o <img>, que no celular pode
  // ser engolido pelo arrastar da imagem. Agora o clique vai no <button>
  // que envolve o mascote, com draggable desligado.)
  const handleUrsoClick = () => {
    if (balaoFala) {
      tapTimesRef.current = [];
      speechIdRef.current++; // invalida qualquer fechamento automático pendente
      setBalaoFala(null);
      setHumor('normal');
      return;
    }
    const now = Date.now();
    tapTimesRef.current = tapTimesRef.current.filter((t) => now - t < 2500).concat(now);
    // Sem fechamento automático (duracaoMs 0): o balão aberto pelo toque no
    // urso só some ao tocar no urso ou no balão. Com o auto-close de 3s, o
    // segundo toque podia cair depois do fechamento automático e reabrir o
    // balão em vez de fechá-lo — foi o que o reteste viu (abre, não fecha).
    if (tapTimesRef.current.length >= 5) {
      tapTimesRef.current = [];
      dispararHumor('tonto', 'Tô tonto… 😵', 0);
    } else {
      dispararHumor('cocegas', 'Hihi! Cócegas!', 0);
    }
  };

  // Firebase initialization and history loading
  useEffect(() => {
    testFirebaseConnection();

    // Auto cleanup of items older than 48 hours
    autoCleanupFirestore(48, 30).catch(() => {});

    // Load from Firestore with LocalStorage fallback
    const carregarHistorico = async () => {
      try {
        const cloudItems = await fetchDownloadsFromFirestore();
        if (cloudItems && cloudItems.length > 0) {
          const mapped: HistoryItem[] = cloudItems.map((c) => ({
            id: c.id,
            title: c.title,
            platform: c.platform,
            platformLabel: c.platformLabel,
            thumbnail: c.thumbnail,
            url: c.url,
            downloadUrl: c.downloadUrl,
            timestamp: c.timestamp,
            format: c.format,
            cloudSynced: true
          }));
          setHistory(mapped);
          localStorage.setItem('downhub:history', JSON.stringify(mapped));
          return;
        }
      } catch {}

      try {
        // Migração do nome antigo: lê o histórico salvo como pornhub3.0 e passa para a chave DownHub.
        const local = localStorage.getItem('downhub:history') ?? localStorage.getItem('pornhub3.0:history');
        if (local) {
          setHistory(JSON.parse(local));
          localStorage.setItem('downhub:history', local);
          localStorage.removeItem('pornhub3.0:history');
        }
      } catch {}
    };

    carregarHistorico();
  }, []);

  // Tema claro/escuro: aplica no <html> e persiste
  // O CSS (src/index.css) usa [data-theme="light"] para o modo claro, então
  // o valor escrito aqui precisa ser "light"/"dark" — "claro"/"escuro" não
  // casava com nenhum seletor e o modo claro não mudava nada na tela.
  useEffect(() => {
    document.documentElement.dataset.theme = tema === 'claro' ? 'light' : 'dark';
    try {
      localStorage.setItem('downhub:theme', tema);
    } catch {}
  }, [tema]);

  // Favoritos (só no aparelho, sem nuvem)
  useEffect(() => {
    try {
      const salvo = localStorage.getItem('downhub:favorites');
      if (salvo) setFavoritos(JSON.parse(salvo));
    } catch {}
    const onInstalar = (e: Event) => {
      e.preventDefault();
      setPromptInstalar(e);
    };
    window.addEventListener('beforeinstallprompt', onInstalar);
    return () => window.removeEventListener('beforeinstallprompt', onInstalar);
  }, []);

  // Save history item locally and sync with Firestore
  const salvarNoHistorico = (item: HistoryItem) => {
    setHistory((prev) => {
      const filtered = prev.filter((h) => h.url !== item.url);
      const updated = [item, ...filtered].slice(0, 30);
      try {
        localStorage.setItem('downhub:history', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    const cloudRecord: CloudDownloadRecord = {
      id: item.id,
      title: item.title,
      url: item.url,
      downloadUrl: item.downloadUrl,
      platform: item.platform,
      platformLabel: item.platformLabel,
      thumbnail: item.thumbnail,
      format: item.format,
      timestamp: item.timestamp
    };
    saveDownloadToFirestore(cloudRecord).catch(() => {});
  };

  const limparHistoricoTotal = async () => {
    setHistory([]);
    try {
      localStorage.removeItem('downhub:history');
      localStorage.removeItem('pornhub3.0:history');
    } catch {}
    await clearAllFirestoreDownloads();
    dispararHumor('feliz', 'Banco de dados limpo!', 2500);
  };

  // Detect network label for badge
  const redeDetectada = useMemo(() => detectarRede(url.trim()), [url]);

  // Handle URL change - gives clear friendly guidance with generous time
  const handleUrlChange = (val: string) => {
    setUrl(val);
    setError(null);
    olharParaInput();

    const clean = val.trim();
    if (!clean) {
      dispararHumor('feliz', 'Oi! Cole um link aqui 👇', 10000);
      return;
    }
    // O urso avisa na hora: YouTube fora do ar, sem nem tentar baixar.
    if (YOUTUBE_DESATIVADO && isYouTubeUrl(clean)) {
      setMostrarAvisoYouTube(true);
      dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
      return;
    }
    setMostrarAvisoYouTube(false);
    const rede = detectarRede(clean);
    if (rede) {
      dispararHumor('feliz', `Ah, ${rede}! Conheço bem!`, 8000);
    } else if (/^https?:\/\/\S+\.\S+/.test(clean)) {
      dispararHumor('atento', 'Esse site eu posso tentar!', 8000);
    }
  };

  // Clipboard Paste handler
  const handleColar = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        const clean = text.trim();
        setUrl(clean);
        setError(null);
        olharParaInput();
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);

        if (YOUTUBE_DESATIVADO && isYouTubeUrl(clean)) {
          setMostrarAvisoYouTube(true);
          dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
          return;
        }
        setMostrarAvisoYouTube(false);
        const rede = detectarRede(clean);
        if (rede) {
          dispararHumor('feliz', `Ah, ${rede}! Agora é só baixar 👇`, 8000);
        } else {
          dispararHumor('feliz', 'Colou! Agora é só baixar 👇', 8000);
        }
      }
    } catch {
      setError('Não foi possível acessar a área de transferência. Cole o link manualmente no campo.');
      dispararHumor('confuso', 'Toque no campo e cole o link', 6000);
    }
  };

  // Format Switcher handler
  const handleFormatoChange = (novoFormato: 'mp4' | 'mp3') => {
    setFormato(novoFormato);
    if (novoFormato === 'mp3') {
      dispararHumor('feliz', 'Só o som! 🎧', 6000);
    } else {
      dispararHumor('feliz', 'Vídeo, bora! 🎬', 6000);
    }
  };

  // Alternar tema claro/escuro
  const alternarTema = () => {
    setTema((t) => (t === 'escuro' ? 'claro' : 'escuro'));
    dispararHumor('feliz', tema === 'escuro' ? 'Modo claro! ☀️' : 'Modo escuro de volta! 🌙', 2500);
  };

  // Favoritos (localStorage, sem nuvem)
  const salvarFavoritos = (lista: HistoryItem[]) => {
    setFavoritos(lista);
    try {
      localStorage.setItem('downhub:favorites', JSON.stringify(lista));
    } catch {}
  };
  const ehFavorito = (u: string) => favoritos.some((f) => f.url === u);
  const alternarFavorito = (item: HistoryItem) => {
    if (ehFavorito(item.url)) {
      salvarFavoritos(favoritos.filter((f) => f.url !== item.url));
      dispararHumor('normal', 'Tirei dos favoritos!', 2000);
    } else {
      salvarFavoritos([item, ...favoritos].slice(0, 30));
      dispararHumor('feliz', 'Favoritado! ⭐', 2500);
    }
  };
  const favoritoDaMidia = (m: ExtractedMedia): HistoryItem => ({
    id: m.id || Date.now().toString(),
    title: m.title,
    platform: m.platform,
    platformLabel: m.platformLabel,
    thumbnail: m.thumbnail,
    url: m.sourceUrl,
    downloadUrl: m.proxyVideoUrl || m.directVideoUrl,
    timestamp: Date.now(),
    format: formato === 'mp3' ? 'audio' : 'video'
  });

  // Copiar link direto do download (URL absoluta, pronta para colar)
  const copiarLinkDireto = async () => {
    const alvo = bestVideoUrl || bestAudioUrl;
    if (!alvo) return;
    const absoluto = alvo.startsWith('http') ? alvo : `${window.location.origin}${alvo}`;
    try {
      await navigator.clipboard.writeText(absoluto);
      setLinkCopiado(true);
      setTimeout(() => setLinkCopiado(false), 2500);
      dispararHumor('feliz', 'Link direto copiado! 📋', 2500);
    } catch {
      setError('Não foi possível copiar o link. Copie manualmente da barra de endereços do download.');
    }
  };

  // Compartilhar (Web Share API com fallback para copiar o link)
  const compartilharMidia = async () => {
    if (!media) return;
    const alvo = bestVideoUrl || bestAudioUrl;
    const absoluto = alvo ? (alvo.startsWith('http') ? alvo : `${window.location.origin}${alvo}`) : media.sourceUrl;
    const dados = { title: `DownHub — ${media.title}`, text: `${media.title} (${media.platformLabel})`, url: absoluto };
    try {
      if (navigator.share) {
        await navigator.share(dados);
        setCompartilhado(true);
        setTimeout(() => setCompartilhado(false), 2500);
        return;
      }
      throw new Error('sem share');
    } catch {
      try {
        await navigator.clipboard.writeText(absoluto);
        setCompartilhado(true);
        setTimeout(() => setCompartilhado(false), 2500);
        dispararHumor('feliz', 'Sem compartilhar direto aqui — copiei o link pra você! 📋', 3000);
      } catch {}
    }
  };

  // Instalar o app (PWA): abre o prompt do navegador quando disponível
  const instalarApp = async () => {
    if (promptInstalar) {
      try {
        promptInstalar.prompt();
        await promptInstalar.userChoice;
        setPromptInstalar(null);
        return;
      } catch {}
    }
    dispararHumor('atento', 'No iPhone: Compartilhar → "Adicionar à Tela de Início". No Android/PC, procure "Instalar app" no menu do navegador! 🐻', 9000);
  };

  // Download em lote: vários links de uma vez (usa /api/batch, que já existia no servidor)
  const processarLote = async () => {
    const linhas = loteTexto.split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(0, 15);
    if (linhas.length === 0) {
      setError('Cole um ou mais links, um por linha, para baixar em lote.');
      return;
    }
    const doYouTube = linhas.filter((l) => YOUTUBE_DESATIVADO && isYouTubeUrl(l));
    if (doYouTube.length > 0) {
      setMostrarAvisoYouTube(true);
      dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
    }
    setLoteCarregando(true);
    setLoteResultados([]);
    try {
      const res = await fetch('/api/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: linhas })
      });
      const data = await res.json();
      const itens = (data.items || []).map((it: any) => ({
        url: it.url,
        ok: Boolean(it.success && it.media),
        titulo: it.media?.title,
        plataforma: it.media?.platformLabel,
        downloadUrl: it.media?.proxyVideoUrl || it.media?.directVideoUrl,
        erro:
          it.url && YOUTUBE_DESATIVADO && isYouTubeUrl(it.url)
            ? 'YouTube desativado no momento 🐻'
            : it.error || 'Falha ao processar link'
      }));
      setLoteResultados(itens);
      const okCount = itens.filter((i: any) => i.ok).length;
      dispararHumor(okCount > 0 ? 'festa' : 'triste', okCount > 0 ? `Prontinho! ${okCount} de ${itens.length} link(s) resolvido(s)! 🎉` : 'Ops… nenhum link do lote deu certo 😢', 4500);
    } catch {
      setError('Falha ao processar o lote. Tente novamente.');
    } finally {
      setLoteCarregando(false);
    }
  };

  // Automatic & manual resolve execution
  const processarLink = async (targetUrl?: string) => {
    const rawUrl = (targetUrl || url).trim();
    if (!rawUrl) {
      setError('Por favor, cole um link para processar.');
      dispararHumor('confuso', 'Hmm… cadê o link?', 6000);
      return;
    }

    if (!/^https?:\/\//i.test(rawUrl)) {
      setError('Cole um link válido começando com http:// ou https://');
      dispararHumor('confuso', 'Hmm… isso não parece um link', 6000);
      return;
    }

    // YouTube desativado: o urso avisa e o link nem chega ao servidor.
    if (YOUTUBE_DESATIVADO && isYouTubeUrl(rawUrl)) {
      setMostrarAvisoYouTube(true);
      setError(null);
      dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
      return;
    }

    setLoading(true);
    setError(null);
    setMedia(null);
    setVideoDims(null);
    setAspectRatio(null);
    dispararHumor('pensando', 'Procurando… 🔍');

    try {
      const res = await fetch('/api/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: rawUrl, mode: formato === 'mp3' ? 'audio' : 'auto' })
      });

      const text = await res.text();
      let data: any;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error('O servidor respondeu com formato inesperado. Tente novamente.');
      }

      if (!res.ok || !data.success || !data.media) {
        throw new Error(data.error || 'Não foi possível encontrar a mídia para este link. Verifique se a postagem é pública.');
      }

      const item: ExtractedMedia = data.media;

      if (videoRef.current) {
        try {
          if (playPromiseRef.current) {
            playPromiseRef.current
              .then(() => {
                if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
              })
              .catch(() => {});
          } else {
            videoRef.current.pause();
          }
        } catch {}
      }
      setIsPlaying(false);
      setCurrentTime(0);

      setMedia(item);

      // Pre-estimate aspect ratio if platform is known vertical
      if (item.platform === 'tiktok' || rawUrl.includes('/reel/') || rawUrl.includes('/shorts/')) {
        setAspectRatio(9 / 16);
      } else {
        setAspectRatio(16 / 9);
      }

      // Add to history
      salvarNoHistorico({
        id: item.id || Date.now().toString(),
        title: item.title,
        platform: item.platform,
        platformLabel: item.platformLabel,
        thumbnail: item.thumbnail,
        url: rawUrl,
        downloadUrl: item.proxyVideoUrl || item.directVideoUrl,
        timestamp: Date.now(),
        format: formato === 'mp3' ? 'audio' : 'video'
      });

      dispararHumor('festa', 'Prontinho! 🎉', 4500);

      // Scroll smoothly to player
      setTimeout(() => {
        playerContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    } catch (err: any) {
      setError(err?.message || 'Falha ao processar o link. Tente outro endereço.');
      dispararHumor('triste', 'Ops… deu ruim 😢', 4500);
    } finally {
      setLoading(false);
    }
  };

  // Video loaded metadata -> calculate true original aspect ratio
  const handleVideoMetadata = (e: React.SyntheticEvent<HTMLVideoElement, Event>) => {
    const v = e.currentTarget;
    if (v.videoWidth && v.videoHeight) {
      const ratio = v.videoWidth / v.videoHeight;
      setVideoDims({ width: v.videoWidth, height: v.videoHeight });
      setAspectRatio(ratio);
    }
    setDuration(v.duration || 0);
  };

  // Video playback controls with interruption-safe promise handling
  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      const promise = video.play();
      if (promise !== undefined) {
        playPromiseRef.current = promise;
        promise
          .then(() => {
            playPromiseRef.current = null;
          })
          .catch((err: any) => {
            playPromiseRef.current = null;
            // Catch AbortError when play was cleanly interrupted by pause
            if (err?.name !== 'AbortError') {
              console.warn('Playback notice:', err?.message || err);
            }
          });
      }
    } else {
      if (playPromiseRef.current) {
        playPromiseRef.current
          .then(() => {
            if (videoRef.current && !videoRef.current.paused) {
              videoRef.current.pause();
            }
          })
          .catch(() => {});
      } else {
        video.pause();
      }
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    const nextMute = !isMuted;
    videoRef.current.muted = nextMute;
    setIsMuted(nextMute);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    if (videoRef.current) {
      videoRef.current.currentTime = time;
      setCurrentTime(time);
    }
  };

  const toggleFullscreen = () => {
    if (!playerContainerRef.current) return;
    if (!document.fullscreenElement) {
      playerContainerRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  // Best video & audio download targets with custom quality & volume params
  const bestVideoUrl = useMemo(() => {
    if (!media) return '';
    if (media.isPhotoMode) {
      return `/api/slideshow/${media.id}.mp4?duration=${selectedPhotoDuration}&download=true&filename=${encodeURIComponent((media.title || 'tiktok_photos').replace(/["\r\n/\\]/g, '_') + '.mp4')}`;
    }
    const base = media.downloadVideoUrl || media.proxyVideoUrl || media.directVideoUrl || '';
    if (!base) return '';
    const hasQuery = base.includes('?');
    const separator = hasQuery ? '&' : '?';
    return `${base}${separator}quality=${selectedQuality}&volume=${selectedVolume}`;
  }, [media, selectedQuality, selectedVolume, selectedPhotoDuration]);

  const bestAudioUrl = useMemo(() => {
    if (!media) return '';
    const base = media.downloadAudioUrl || media.proxyAudioUrl || media.audioUrl || '';
    if (!base) return '';
    const hasQuery = base.includes('?');
    const separator = hasQuery ? '&' : '?';
    return `${base}${separator}volume=${selectedVolume}`;
  }, [media, selectedVolume]);

  // Max original available resolution
  const maxAvailableHeight = useMemo(() => {
    if (!media) return 1080;
    if (media.height && media.height > 0) return media.height;
    if (videoDims?.height && videoDims.height > 0) return videoDims.height;
    if (media.qualities && media.qualities.length > 0) {
      for (const q of media.qualities) {
        const m = q.quality.match(/(\d{3,4})p?/);
        if (m) return parseInt(m[1], 10);
      }
    }
    return 1080;
  }, [media, videoDims]);

  // Pre-download Info Card computed specs
  const downloadSpecs = useMemo(() => {
    if (!media) return null;

    let resLabel = 'Original';
    let height = maxAvailableHeight;

    if (selectedQuality === 'auto') {
      resLabel = `${height}p (Melhor Automática)`;
    } else if (selectedQuality === 'max') {
      resLabel = `${height}p (Resolução Máxima Original)`;
    } else if (selectedQuality === '1080p') {
      resLabel = '1080p Full HD';
      height = Math.min(height, 1080);
    } else if (selectedQuality === '720p') {
      resLabel = '720p HD';
      height = Math.min(height, 720);
    } else if (selectedQuality === '480p') {
      resLabel = '480p SD';
      height = Math.min(height, 480);
    } else if (selectedQuality === '360p') {
      resLabel = '360p Econômica';
      height = Math.min(height, 360);
    }

    const fps = media.fps ? `${media.fps} FPS` : 'Taxa Original Preservada';
    const codec = media.vcodec ? `${media.vcodec.toUpperCase()} / H.264` : 'H.264 / MP4 Universal';
    const audioInfo = media.hasAudio === false
      ? 'Vídeo Mudo (Sem Áudio)'
      : `Áudio Original (${selectedVolume}% de volume${selectedVolume !== '100' ? ' + Limiter Anti-Clipping' : ''})`;

    const sizeEstimate = media.filesizeText
      ? (selectedQuality === 'auto' || selectedQuality === 'max'
          ? media.filesizeText
          : `~${(parseInt(media.filesizeText, 10) * (height / maxAvailableHeight)).toFixed(1)} MB (Otimizado)`)
      : (height >= 1080 ? '~25 - 60 MB' : (height >= 720 ? '~15 - 35 MB' : '~6 - 15 MB'));

    const modeLabel = (selectedQuality === 'auto' || selectedQuality === 'max') && selectedVolume === '100'
      ? 'Preservação Direta (Zero perda / Sem recodificação)'
      : 'Conversão Otimizada FFmpeg (Lanczos + Preservação de FPS)';

    return {
      resLabel,
      height,
      fps,
      codec,
      audioInfo,
      sizeEstimate,
      modeLabel
    };
  }, [media, selectedQuality, selectedVolume, maxAvailableHeight]);

  const topQualityLabel = useMemo(() => {
    if (!media?.qualities || media.qualities.length === 0) return 'Melhor Qualidade';
    return media.qualities[0].label;
  }, [media]);

  // Format seconds to mm:ss
  const formatTime = (secs: number) => {
    if (!secs || isNaN(secs)) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Determine dynamic container style based on original video aspect ratio
  const playerStyle = useMemo(() => {
    if (!aspectRatio) {
      return { width: '100%', maxHeight: '420px', aspectRatio: '16/9' };
    }
    // Vertical video (e.g. 9:16 Shorts/Reels/TikTok)
    if (aspectRatio < 0.8) {
      return {
        width: '100%',
        maxWidth: '360px',
        maxHeight: 'min(72vh, 600px)',
        aspectRatio: `${videoDims?.width || 9} / ${videoDims?.height || 16}`,
        margin: '0 auto'
      };
    }
    // Square video (1:1)
    if (aspectRatio >= 0.8 && aspectRatio <= 1.2) {
      return {
        width: '100%',
        maxWidth: '440px',
        maxHeight: '440px',
        aspectRatio: '1 / 1',
        margin: '0 auto'
      };
    }
    // Horizontal widescreen (16:9, 21:9)
    return {
      width: '100%',
      maxHeight: '460px',
      aspectRatio: `${videoDims?.width || 16} / ${videoDims?.height || 9}`
    };
  }, [aspectRatio, videoDims]);

  return (
    <div className="min-h-screen text-[var(--ink)] flex flex-col justify-between selection:bg-[var(--lilac)] selection:text-[#10201b]">
      {/* Dynamic Aurora background orbs */}
      <div className="aurora" aria-hidden="true">
        <i />
        <i />
      </div>

      {/* Forest silhouette footer scenery */}
      <svg className="floresta" viewBox="0 0 400 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <path d="M0 120V92C60 74 120 98 200 88S340 72 400 90V120Z" fill="#0d1a16" />
        <g fill="#09130f">
          <path d="M-7 120L10 48L27 120Z" />
          <path d="M-3 97.5L10 30L23 97.5Z" />
          <path d="M27 120L44 60L61 120Z" />
          <path d="M31 102.9L44 42L57 102.9Z" />
          <path d="M69 120L86 42L103 120Z" />
          <path d="M73 94.8L86 24L99 94.8Z" />
          <path d="M113 120L130 58L147 120Z" />
          <path d="M117 102.0L130 40L143 102.0Z" />
          <path d="M159 120L176 68L193 120Z" />
          <path d="M163 106.5L176 50L189 106.5Z" />
          <path d="M219 120L236 64L253 120Z" />
          <path d="M223 104.7L236 46L249 104.7Z" />
          <path d="M265 120L282 46L299 120Z" />
          <path d="M269 96.6L282 28L295 96.6Z" />
          <path d="M309 120L326 60L343 120Z" />
          <path d="M313 102.9L326 42L339 102.9Z" />
          <path d="M349 120L366 42L383 120Z" />
          <path d="M353 94.8L366 24L379 94.8Z" />
          <path d="M379 120L396 56L413 120Z" />
          <path d="M383 101.1L396 38L409 101.1Z" />
        </g>
      </svg>

      {/* Floating fireflies */}
      <i className="vaga" style={{ left: '12%', top: '58%' }} />
      <i className="vaga" style={{ left: '80%', top: '44%', animationDelay: '2s' }} />
      <i className="vaga" style={{ left: '62%', top: '72%', animationDelay: '4s' }} />
      <i className="vaga" style={{ left: '30%', top: '80%', animationDelay: '1s' }} />

      {/* TOP HEADER */}
      <header className="w-full max-w-[620px] mx-auto pt-6 px-5 flex justify-between items-center z-10">
        <div className="font-extrabold text-[1.2rem] tracking-tight flex items-center gap-2">
          <span>DownHub</span>
          <span className="text-[var(--peach)]">.</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--glass)] border border-[var(--line)] text-[var(--muted)] font-medium">
            Fast Multimedia
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* MENU HAMBÚRGUER — agrupa tema, formato, plataformas, lote e instalar app.
              A home fica só com logo, Histórico, hambúrguer, urso, título e campo de baixar. */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuAberto((v) => !v)}
              className="flex items-center gap-1.5 bg-[var(--glass)] border border-[var(--line)] text-[var(--ink)] text-sm px-3 py-1.5 rounded-full cursor-pointer backdrop-blur-md hover:bg-white/10 transition-colors"
              aria-label={menuAberto ? 'Fechar menu' : 'Abrir menu'}
              aria-expanded={menuAberto}
              title="Menu"
            >
              {menuAberto ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            {menuAberto && (
              <div className="menu-painel" role="menu" aria-label="Menu do DownHub">
                <div className="flex items-center justify-between px-1 pb-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Menu</span>
                  <button
                    type="button"
                    onClick={() => setMenuAberto(false)}
                    className="mini-btn"
                    aria-label="Fechar menu"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* TEMA CLARO/ESCURO */}
                <button
                  type="button"
                  onClick={() => {
                    alternarTema();
                    setMenuAberto(false);
                  }}
                  className="menu-linha"
                >
                  {tema === 'escuro' ? <Sun className="w-4 h-4 text-[var(--peach)]" /> : <Moon className="w-4 h-4 text-[var(--peach)]" />}
                  <span className="flex-1 text-left">{tema === 'escuro' ? 'Modo claro' : 'Modo escuro'}</span>
                  <span className="text-xs text-[var(--muted)]">{tema === 'escuro' ? 'Escuro agora' : 'Claro agora'}</span>
                </button>

                {/* FORMATO: VÍDEO / ÁUDIO */}
                <div className="menu-secao">
                  <span className="menu-rotulo">Baixar como</span>
                  <div className="seg-box w-full" role="group" aria-label="Formato de saída">
                    <button
                      type="button"
                      data-fmt="mp4"
                      aria-pressed={formato === 'mp4'}
                      onClick={() => {
                        handleFormatoChange('mp4');
                        setMenuAberto(false);
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5"
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>Vídeo</span>
                    </button>
                    <button
                      type="button"
                      data-fmt="mp3"
                      aria-pressed={formato === 'mp3'}
                      onClick={() => {
                        handleFormatoChange('mp3');
                        setMenuAberto(false);
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5"
                    >
                      <Music className="w-3.5 h-3.5" />
                      <span>Áudio</span>
                    </button>
                  </div>
                  <div className="text-xs text-[var(--muted)] mt-2 flex items-center gap-1.5">
                    {redeDetectada ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-[var(--ok)] animate-pulse" />
                        <span><b className="text-[var(--ok)] font-semibold">{redeDetectada}</b> reconhecido</span>
                      </>
                    ) : (
                      <span>Compatível com TikTok e Instagram</span>
                    )}
                  </div>
                </div>

                {/* PLATAFORMAS */}
                <div className="menu-secao">
                  <span className="menu-rotulo">Plataformas</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-[var(--lilac)] text-[#14301f]">TikTok ✓</span>
                    <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-[var(--lilac)] text-[#14301f]">Instagram ✓</span>
                    <button
                      type="button"
                      onClick={() => {
                        setMostrarAvisoYouTube(true);
                        dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
                        setMenuAberto(false);
                      }}
                      className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white/5 border border-[var(--line)] text-[var(--muted)] cursor-pointer"
                      title="O YouTube não está funcionando no momento — toque para ver o aviso do urso"
                    >
                      YouTube — pausado 🐻
                    </button>
                  </div>
                </div>

                {/* DOWNLOAD EM LOTE */}
                <button
                  type="button"
                  onClick={() => {
                    setLoteAberto(true);
                    setMenuAberto(false);
                    setTimeout(() => loteSecaoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
                  }}
                  className="menu-linha"
                >
                  <ListVideo className="w-4 h-4 text-[var(--lilac)]" />
                  <span className="flex-1 text-left">Baixar vários links de uma vez</span>
                  <ChevronDown className="w-4 h-4 text-[var(--muted)]" />
                </button>

                {/* INSTALAR O APP */}
                <div className="menu-secao">
                  <div className="flex items-center gap-3">
                    <img src="/icons/bear.svg" alt="Urso mascote do DownHub" className="w-12 h-12 flex-none rounded-2xl" />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm text-[var(--ink)] leading-snug">Leve o DownHub com você 🐻</p>
                      <p className="text-xs text-[var(--muted)] leading-relaxed mt-0.5">
                        Instale como aplicativo — abre direto, sem barra do navegador.
                        O APK Android está a caminho: veja o passo a passo em{' '}
                        <a
                          href="https://github.com/Luis-1A/DownHub/blob/main/docs/apk-android.md"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline text-[var(--lilac)]"
                        >
                          docs/apk-android.md
                        </a>
                        .
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      instalarApp();
                      setMenuAberto(false);
                    }}
                    className="mt-3 w-full py-2.5 rounded-2xl bg-[var(--lilac)] text-[#14301f] text-sm font-bold cursor-pointer hover:bg-[#c3e8ae] flex items-center justify-center gap-1.5"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Instalar app</span>
                  </button>
                </div>
              </div>
            )}
          </div>
          <button
            onClick={() => {
              setMenuAberto(false);
              setHistoryOpen(true);
            dispararHumor('atento', 'Vamos ver o que você já baixou…', 3000);
          }}
          className="flex items-center gap-2 bg-[var(--glass)] border border-[var(--line)] text-[var(--ink)] text-sm px-3.5 py-1.5 rounded-full cursor-pointer backdrop-blur-md hover:bg-white/10 transition-colors"
          aria-label="Abrir histórico"
        >
          <span>Histórico</span>
          <b className="bg-[var(--lilac)] text-[#14301f] rounded-full min-w-[20px] h-5 grid place-items-center text-xs px-1.5 font-bold">
            {history.length}
          </b>
          </button>
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className="w-full max-w-[620px] mx-auto px-5 pt-8 pb-16 flex-1 flex flex-col justify-start">
        {/* MASCOTE URSO + BALÃO DE FALA */}
        <div className="palco">
          <button
            type="button"
            onClick={handleUrsoClick}
            className="urso-botao"
            aria-label="Falar com o urso"
            title="Toque no urso para fazer carinho!"
          >
            <UrsoMascote humor={humor} formato={formato} historyOpen={historyOpen} />
          </button>

          {/* Speech bubble - dismissible on click */}
          <div
            className={`balao ${balaoFala ? 'on' : ''}`}
            onClick={() => {
              setBalaoFala(null);
              setHumor('normal');
            }}
            style={{
              cursor: balaoFala ? 'pointer' : 'default',
              pointerEvents: balaoFala ? 'auto' : 'none'
            }}
            title={balaoFala ? 'Toque para fechar a fala' : undefined}
            role="status"
            aria-live="polite"
          >
            {balaoFala}
          </div>
        </div>

        {/* HERO TITLE */}
        <h1 className="text-[clamp(2.3rem,8.5vw,3.6rem)] leading-none font-extrabold tracking-tight mb-7 text-balance">
          Cole o link.<br />Leve o vídeo.
        </h1>

        {/* CAPSULE INPUT (Link, Colar, Limpar, Baixar) */}
        <div className="pilula">
          <input
            ref={inputRef}
            id="link"
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => handleUrlChange(e.target.value)}
            onFocus={() => {
              olharParaInput();
              if (!url.trim()) {
                dispararHumor('atento', 'Pode colar aqui!', 8000);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') processarLink();
            }}
            placeholder="https://..."
            autoComplete="off"
            aria-label="Link do vídeo ou áudio"
          />

          {url.trim() && (
            <button
              type="button"
              onClick={() => {
                setUrl('');
                setError(null);
                dispararHumor('normal');
              }}
              className="mini-btn text-xs text-[var(--muted)] hover:text-white"
              title="Limpar campo"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={handleColar}
            className="mini-btn flex items-center gap-1.5"
            title="Colar da área de transferência"
          >
            {copied ? <Check className="w-4 h-4 text-[var(--ok)]" /> : <Clipboard className="w-4 h-4" />}
            <span>Colar</span>
          </button>

          <button
            type="button"
            onClick={() => processarLink()}
            disabled={loading}
            className="go-btn"
          >
            {loading ? (
              <>
                <span className="spin-loader" />
                <span>Buscando</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Baixar</span>
              </>
            )}
          </button>
        </div>

        {/* O seletor Vídeo/Áudio e os chips de plataforma agora vivem no menu
            hambúrguer do header — a home fica só com urso, título e campo. */}

        {/* AVISO DO URSO: YOUTUBE DESATIVADO */}
        {mostrarAvisoYouTube && (
          <div className="yt-aviso mt-5 animate-entrance" role="status" aria-live="polite">
            <img src="/icons/bear.svg" alt="Urso mascote do DownHub" className="yt-aviso-urso" />
            <div className="flex-1">
              <p className="font-bold text-[var(--ink)] text-sm leading-snug">
                Oi, sou eu, o urso do DownHub! 🐻
              </p>
              <p className="text-sm text-[var(--muted)] leading-relaxed mt-1">
                O <b className="text-[var(--ink)]">YouTube (e o YouTube Music) não tá funcionando no momento</b> —
                o YouTube tá bloqueando os downloads por aqui. Não é culpa do seu link!
                Cola um link do <b className="text-[var(--ink)]">TikTok</b> ou do <b className="text-[var(--ink)]">Instagram</b> que
                eu baixo pra você. 💚
              </p>
              <div className="flex gap-2 mt-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setMostrarAvisoYouTube(false);
                    inputRef.current?.focus();
                  }}
                  className="text-xs font-bold px-3 py-2 rounded-xl bg-[var(--lilac)] text-[#14301f] cursor-pointer"
                >
                  Entendi, vou colar outro link
                </button>
                <button
                  type="button"
                  onClick={() => setMostrarAvisoYouTube(false)}
                  className="text-xs px-3 py-2 rounded-xl bg-white/10 text-[var(--ink)] cursor-pointer"
                >
                  Fechar aviso
                </button>
              </div>
            </div>
          </div>
        )}

        {/* DOWNLOAD EM LOTE — só aparece quando aberto pelo menu hambúrguer */}
        {loteAberto && (
          <div className="mt-5" ref={loteSecaoRef} id="secao-lote">
            <div className="p-4 rounded-2xl bg-[var(--glass)] border border-[var(--line)] animate-entrance">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="lote" className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Cole até 15 links, um por linha (TikTok e Instagram)
                </label>
                <button
                  type="button"
                  onClick={() => setLoteAberto(false)}
                  className="mini-btn flex-none"
                  aria-label="Fechar download em lote"
                  title="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <textarea
                id="lote"
                value={loteTexto}
                onChange={(e) => setLoteTexto(e.target.value)}
                placeholder={'https://www.tiktok.com/@alguem/video/123...\nhttps://www.instagram.com/reel/abc...'}
                rows={4}
                className="w-full mt-2 p-3 rounded-xl bg-black/20 border border-[var(--line)] text-sm text-[var(--ink)] placeholder:text-[var(--muted)] outline-none focus:border-[var(--lilac)] resize-y"
              />
              <button
                type="button"
                onClick={processarLote}
                disabled={loteCarregando}
                className="mt-3 w-full py-3 rounded-2xl bg-[var(--peach)] text-[#3a1a0a] font-bold text-sm cursor-pointer disabled:opacity-70"
              >
                {loteCarregando ? 'Resolvendo links…' : `Resolver ${loteTexto.split(/\n+/).filter((l) => l.trim()).length || ''} link(s) em lote`.trim()}
              </button>
              {loteResultados.length > 0 && (
                <div className="grid gap-2 mt-3">
                  {loteResultados.map((r, i) => (
                    <div key={`${r.url}-${i}`} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white/5 border border-[var(--line)] text-xs">
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold truncate text-[var(--ink)]">{r.titulo || r.url}</div>
                        <div className="text-[var(--muted)] truncate">{r.ok ? `${r.plataforma || 'Vídeo'} • pronto para baixar` : r.erro}</div>
                      </div>
                      {r.ok && r.downloadUrl ? (
                        <a href={r.downloadUrl} download className="flex-none px-3 py-2 rounded-xl bg-[var(--lilac)] text-[#14301f] font-bold flex items-center gap-1">
                          <Download className="w-3.5 h-3.5" /> Baixar
                        </a>
                      ) : (
                        <span className="flex-none text-[var(--bad)] font-semibold">Falhou</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ERROR MESSAGE DISPLAY */}
        {error && (
          <div className="mt-5 p-4 rounded-2xl border border-[rgba(255,143,163,0.4)] bg-[rgba(255,143,163,0.1)] text-[var(--bad)] text-sm leading-relaxed flex items-start gap-3 animate-entrance">
            <div className="mt-0.5">⚠️</div>
            <div className="flex-1">{error}</div>
          </div>
        )}

        {/* ============================================================
           RESULT CARD & ADAPTIVE VIDEO PLAYER
           ============================================================ */}
        {media && (
          <section
            ref={playerContainerRef}
            className="mt-7 bg-[var(--glass)] border border-[var(--line)] rounded-3xl overflow-hidden backdrop-blur-xl animate-entrance"
          >
            {/* ADAPTIVE IN-SITE VIDEO PLAYER */}
            <div className="relative bg-black flex items-center justify-center overflow-hidden p-2">
              <div
                className="player-adaptive relative w-full"
                style={playerStyle}
              >
                {media.botChallenge || media.embedUrl ? (
                  // Embedded player iframe with responsive proportions
                  <iframe
                    src={media.embedUrl || media.directVideoUrl}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    title={media.title}
                  />
                ) : media.directVideoUrl ? (
                  // HTML5 video player with dynamic aspect ratio and custom controls
                  <div className="relative w-full h-full group flex items-center justify-center bg-black">
                    <video
                      ref={videoRef}
                      src={media.streamUrl || media.proxyVideoUrl || media.directVideoUrl}
                      poster={media.thumbnail}
                      onLoadedMetadata={handleVideoMetadata}
                      onPlay={() => setIsPlaying(true)}
                      onPause={() => setIsPlaying(false)}
                      onTimeUpdate={() => {
                        if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
                      }}
                      onEnded={() => setIsPlaying(false)}
                      playsInline
                      className="w-full h-full object-contain cursor-pointer"
                      onClick={togglePlay}
                    />

                    {/* Quick overlay play/pause button when paused */}
                    {!isPlaying && (
                      <button
                        onClick={togglePlay}
                        className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white grid place-items-center cursor-pointer hover:scale-105 active:scale-95 transition-transform"
                        aria-label="Reproduzir vídeo"
                      >
                        <Play className="w-8 h-8 fill-current ml-1" />
                      </button>
                    )}

                    {/* Sleek bottom controls bar */}
                    <div className="absolute bottom-0 inset-x-0 p-3 bg-gradient-to-t from-black/90 via-black/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col gap-1.5 z-10">
                      {/* Seek slider */}
                      <input
                        type="range"
                        min={0}
                        max={duration || 100}
                        value={currentTime}
                        onChange={handleSeek}
                        className="w-full h-1 bg-white/20 accent-[var(--lilac)] rounded-lg cursor-pointer"
                      />

                      <div className="flex items-center justify-between text-xs text-white/90">
                        <div className="flex items-center gap-3">
                          <button onClick={togglePlay} className="hover:text-[var(--lilac)]">
                            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                          </button>
                          <button onClick={toggleMute} className="hover:text-[var(--lilac)]">
                            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                          </button>
                          <span>{formatTime(currentTime)} / {formatTime(duration)}</span>
                        </div>

                        <div className="flex items-center gap-2">
                          {videoDims && (
                            <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] uppercase font-mono">
                              {videoDims.width}x{videoDims.height}
                            </span>
                          )}
                          <button onClick={toggleFullscreen} className="hover:text-[var(--lilac)]">
                            <Maximize2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  // Fallback poster image
                  <img
                    src={media.thumbnail || 'https://images.unsplash.com/photo-1536240478700-b869070f9279?w=800&auto=format&fit=crop&q=80'}
                    alt={media.title}
                    className="w-full h-full object-contain"
                  />
                )}
              </div>
            </div>

            {/* MEDIA INFORMATION */}
            <div className="p-5 pb-3">
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[var(--lilac)] text-[#14301f]">
                  {media.platformLabel}
                </span>

                {media.isPhotoMode && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--peach)] text-[#1c1815] flex items-center gap-1">
                    <span>✨</span>
                    <span>Photo Mode ({media.photoCount} fotos em vídeo)</span>
                  </span>
                )}

                {aspectRatio && (
                  <span className="px-2 py-0.5 rounded-full text-xs bg-white/10 text-[var(--muted)] font-mono">
                    {aspectRatio < 0.8 ? 'Vertical (9:16)' : (aspectRatio <= 1.2 ? 'Quadrado (1:1)' : 'Horizontal (16:9)')}
                  </span>
                )}

                {media.duration > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-xs bg-white/10 text-[var(--muted)] flex items-center gap-1 font-mono">
                    <Clock className="w-3 h-3" />
                    {formatTime(media.duration)}
                  </span>
                )}
              </div>

              <h2 className="text-lg font-bold leading-snug tracking-tight text-balance">
                {media.title}
              </h2>

              <p className="text-sm text-[var(--muted)] mt-1">
                {[media.platformLabel, media.author].filter(Boolean).join(' • ')}
              </p>

              {media.note && (
                <div className="mt-3 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-[var(--muted)] leading-relaxed flex items-start gap-2">
                  <span className="text-[var(--lilac)] text-sm">ℹ️</span>
                  <span>{media.note}</span>
                </div>
              )}
            </div>

            {/* ============================================================
               QUALITY & VOLUME & PHOTO DURATION SELECTORS
               ============================================================ */}
            {!media.botChallenge && (
              <div className="px-5 pt-1 pb-3 grid gap-4 border-t border-[var(--line)]">
                {/* 1. SELETOR DE QUALIDADE DO VÍDEO — só as que existem, nada de "Não disp." */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[var(--lilac)]" />
                      <span>Qualidade do Vídeo</span>
                    </label>
                    <span className="text-[11px] text-[var(--muted)]">
                      Original: <b className="text-[var(--ink)]">{maxAvailableHeight}p</b>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { key: 'auto', label: 'Automática', desc: 'Melhor real', minH: 0 },
                      { key: 'max', label: 'Máxima', desc: `${maxAvailableHeight}p Nativa`, minH: 0 },
                      { key: '1080p', label: '1080p', desc: 'Full HD', minH: 1080 },
                      { key: '720p', label: '720p', desc: 'Boa HD', minH: 720 },
                      { key: '480p', label: '480p', desc: 'Média SD', minH: 480 },
                      { key: '360p', label: '360p', desc: 'Econômica', minH: 360 }
                    ]
                      .filter((opt) => opt.minH === 0 || maxAvailableHeight >= opt.minH)
                      .map((opt) => {
                      const isSelected = selectedQuality === opt.key;

                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setSelectedQuality(opt.key as any);
                            dispararHumor(
                              'normal',
                              opt.key === 'auto'
                                ? 'Qualidade Automática: melhor versão original garantida!'
                                : `Qualidade selecionada: ${opt.label} (${opt.desc})`,
                              3000
                            );
                          }}
                          className={`flex flex-col items-center justify-center py-2 px-3 rounded-xl text-center border transition-all ${
                            isSelected
                              ? 'bg-[var(--lilac)] border-[var(--lilac)] text-[#14301f] font-bold shadow-sm'
                              : 'bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10'
                          }`}
                          title={opt.desc}
                        >
                          <span className="text-xs font-semibold leading-tight">{opt.label}</span>
                          <span className={`text-[10px] mt-0.5 ${isSelected ? 'text-[#14301f]/80' : 'text-[var(--muted)]'}`}>
                            {opt.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. CONTROLE DE VOLUME DO ÁUDIO (compacto — uma linha só) */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-[var(--peach)]" />
                      <span>Volume do Áudio</span>
                    </label>
                    <span className="text-[11px] text-[var(--muted)]">
                      {selectedVolume === '100' ? 'Original' : `${selectedVolume}% ${parseInt(selectedVolume, 10) > 100 ? '(Limiter Anti-Clipping)' : ''}`}
                    </span>
                  </div>

                  <div className="flex gap-1 p-1 rounded-xl bg-white/5 border border-[var(--line)]">
                    {(['50', '75', '100', '125', '150'] as const).map((val) => {
                      const isSelected = selectedVolume === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            setSelectedVolume(val);
                            dispararHumor(
                              'normal',
                              val === '100'
                                ? 'Volume original preservado sem alterações.'
                                : `Volume ajustado para ${val}% com equalização balanceada.`,
                              2500
                            );
                          }}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                            isSelected
                              ? 'bg-[var(--peach)] text-[#1c1815] font-bold shadow-sm'
                              : 'text-[var(--ink)] hover:bg-white/10'
                          }`}
                        >
                          {val}%
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. SELETOR DE TEMPO POR FOTO (QUANDO FOR PHOTO MODE / CARROSSEL) */}
                {media.isPhotoMode && (
                  <div className="p-3 rounded-2xl bg-[rgba(255,194,142,0.08)] border border-[rgba(255,194,142,0.25)]">
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-bold text-[var(--peach)] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Tempo de Exibição por Foto (Vídeo MP4)</span>
                      </label>
                      <span className="text-xs font-mono text-[var(--peach)] font-bold">
                        {selectedPhotoDuration}s / foto
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                      {[
                        { sec: 1, label: '1s', tip: 'Rápido' },
                        { sec: 2, label: '2s', tip: 'Dinâmico' },
                        { sec: 3, label: '3s', tip: 'Padrão' },
                        { sec: 4, label: '4s', tip: 'Suave' },
                        { sec: 5, label: '5s', tip: 'Lento' }
                      ].map((t) => {
                        const isSelected = selectedPhotoDuration === t.sec;
                        return (
                          <button
                            key={t.sec}
                            type="button"
                            onClick={() => {
                              setSelectedPhotoDuration(t.sec);
                              dispararHumor('feliz', `Cada foto terá ${t.sec} segundo(s) no vídeo final!`, 2500);
                            }}
                            className={`py-1.5 px-1 rounded-xl text-center border transition-all ${
                              isSelected
                                ? 'bg-[var(--peach)] border-[var(--peach)] text-[#1c1815] font-bold'
                                : 'bg-black/30 border-white/10 text-[var(--ink)] hover:bg-white/10'
                            }`}
                          >
                            <div className="text-xs font-semibold">{t.label}</div>
                            <div className={`text-[10px] ${isSelected ? 'text-[#1c1815]/80' : 'text-[var(--muted)]'}`}>{t.tip}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

              </div>
            )}

            {/* DOWNLOAD BUTTONS (BEST VIDEO & BEST AUDIO) */}
            <div className="p-5 pt-2 grid gap-2.5">
              {/* Primary Video Action */}
              {(!bestVideoUrl || media.botChallenge) ? (
                <a
                  href={media.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => dispararHumor('festa', `Abrindo em ${media.platformLabel}! 🚀`, 3500)}
                  className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#e6683c] to-[#bc1888] text-white p-4 rounded-2xl font-bold transition-all shadow-md active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-white/20 grid place-items-center">
                      <ExternalLink className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="leading-tight">Abrir na Plataforma ({media.platformLabel})</div>
                      <div className="text-xs opacity-90 font-medium">Assista em alta definição no app ou navegador</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-xs uppercase tracking-wider bg-black/20 px-2.5 py-1 rounded-full">
                    <span>Abrir</span>
                  </div>
                </a>
              ) : (
                <a
                  href={bestVideoUrl}
                  download={`${(media.title || 'video').replace(/["\r\n/\\]/g, '_')}.mp4`}
                  onClick={() => dispararHumor('festa', media.isPhotoMode ? 'Baixando carrossel em vídeo MP4! 🎬' : 'Baixando seu vídeo MP4! 🎉', 3500)}
                  className="flex items-center justify-between gap-3 bg-[var(--lilac)] hover:bg-[#c3e8ae] text-[#14301f] p-4 rounded-2xl font-bold transition-all shadow-md active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#14301f]/10 grid place-items-center">
                      <Film className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="leading-tight">
                        {media.isPhotoMode ? 'Baixar Vídeo MP4 (Fotos + Música)' : 'Baixar Vídeo MP4'}
                      </div>
                      <div className="text-xs opacity-75 font-medium">
                        {media.isPhotoMode
                          ? `${media.photoCount} fotos sincronizadas • ${selectedPhotoDuration}s/foto • MP4 único`
                          : `${selectedQuality === 'auto' ? 'Automática (Melhor)' : selectedQuality.toUpperCase()} • ${downloadSpecs?.resLabel || topQualityLabel} • Vol: ${selectedVolume}%`}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-xs uppercase tracking-wider bg-[#14301f]/15 px-2.5 py-1 rounded-full">
                    <Download className="w-3.5 h-3.5" />
                    <span>{media.isPhotoMode ? `${selectedPhotoDuration}s` : (selectedQuality === 'auto' ? 'AUTO' : selectedQuality.toUpperCase())}</span>
                  </div>
                </a>
              )}

              {/* Primary Audio Download */}
              {bestAudioUrl && !media.botChallenge && (
                <a
                  href={bestAudioUrl}
                  download={`${(media.title || 'audio').replace(/["\r\n/\\]/g, '_')}.mp3`}
                  onClick={() => dispararHumor('festa', 'Baixando seu áudio MP3! 🎧', 3500)}
                  className="flex items-center justify-between gap-3 bg-white/10 hover:bg-white/15 border border-[var(--line)] text-[var(--ink)] p-4 rounded-2xl font-bold transition-all active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-white/10 grid place-items-center text-[var(--peach)]">
                      <Music className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="leading-tight">Baixar Áudio MP3</div>
                      <div className="text-xs text-[var(--muted)] font-normal">
                        Melhor taxa de amostragem • Volume {selectedVolume}% {parseInt(selectedVolume, 10) > 100 ? '(Limiter Anti-Clipping)' : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-xs uppercase tracking-wider bg-white/10 px-2.5 py-1 rounded-full text-[var(--muted)]">
                    <Download className="w-3.5 h-3.5" />
                    <span>MP3</span>
                  </div>
                </a>
              )}

              {/* Secondary Available Qualities Toggle */}
              {media.qualities && media.qualities.length > 2 && !media.botChallenge && (
                <div className="mt-1">
                  <button
                    type="button"
                    onClick={() => setShowAllQualities(!showAllQualities)}
                    className="w-full flex items-center justify-center gap-1.5 text-xs text-[var(--muted)] hover:text-white py-2"
                  >
                    <span>{showAllQualities ? 'Ocultar outras qualidades' : `Ver todas as ${media.qualities.length} resoluções disponíveis`}</span>
                    {showAllQualities ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {showAllQualities && (
                    <div className="grid gap-1.5 mt-2 pt-2 border-t border-[var(--line)]">
                      {media.qualities.map((q, idx) => (
                        <a
                          key={`${q.quality}-${idx}`}
                          href={q.proxyUrl || q.url}
                          download={`${(media.title || 'video').replace(/["\r\n/\\]/g, '_')}_${q.quality}.mp4`}
                          className="flex items-center justify-between p-3 rounded-xl bg-white/5 hover:bg-white/10 text-xs border border-[var(--line)] text-[var(--ink)] transition-colors"
                        >
                          <span className="font-semibold">{q.label}</span>
                          <span className="text-[var(--muted)] flex items-center gap-1">
                            <Download className="w-3 h-3" /> Baixar
                          </span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* AÇÕES: COPIAR LINK, COMPARTILHAR, FAVORITAR (linha fina) */}
              {!media.botChallenge && (bestVideoUrl || bestAudioUrl) && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={copiarLinkDireto}
                    className="flex flex-1 min-w-0 items-center justify-center gap-1.5 py-2 rounded-xl bg-white/5 border border-[var(--line)] text-xs font-semibold text-[var(--ink)] hover:bg-white/10 cursor-pointer"
                  >
                    {linkCopiado ? <Check className="w-4 h-4 flex-none text-[var(--ok)]" /> : <Link2 className="w-4 h-4 flex-none" />}
                    <span className="truncate">{linkCopiado ? 'Link copiado!' : 'Copiar link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={compartilharMidia}
                    className="flex flex-1 min-w-0 items-center justify-center gap-1.5 py-2 rounded-xl bg-white/5 border border-[var(--line)] text-xs font-semibold text-[var(--ink)] hover:bg-white/10 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4 flex-none" />
                    <span className="truncate">{compartilhado ? 'Compartilhado!' : 'Compartilhar'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => alternarFavorito(favoritoDaMidia(media))}
                    className="flex flex-1 min-w-0 items-center justify-center gap-1.5 py-2 rounded-xl bg-white/5 border border-[var(--line)] text-xs font-semibold text-[var(--ink)] hover:bg-white/10 cursor-pointer"
                    aria-pressed={ehFavorito(media.sourceUrl)}
                  >
                    <Star className={`w-4 h-4 flex-none ${ehFavorito(media.sourceUrl) ? 'fill-[var(--peach)] text-[var(--peach)]' : ''}`} />
                    <span className="truncate">{ehFavorito(media.sourceUrl) ? 'Favoritado ⭐' : 'Favoritar'}</span>
                  </button>
                </div>
              )}
            </div>
          </section>
        )}

        {/* O card "Leve o DownHub com você" agora vive no menu hambúrguer
            do header — a home fica só com urso, título e campo de baixar. */}
      </main>

      {/* ============================================================
         HISTORY DRAWER (Sliding panel with Firestore & LocalStorage)
         ============================================================ */}
      <aside className={`painel-drawer ${historyOpen ? 'aberto' : ''}`} aria-label="Histórico de downloads">
        <header className="flex justify-between items-center mb-4 pb-2 border-b border-[var(--line)]">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-lg">{abaDrawer === 'favoritos' ? 'Favoritos' : 'Histórico de Downloads'}</h3>
            <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--lilac)] text-[#14301f] font-bold">
              {abaDrawer === 'favoritos' ? favoritos.length : history.length}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setHistoryOpen(false);
              dispararHumor('normal');
            }}
            className="mini-btn text-xs text-[var(--muted)] hover:text-white"
          >
            Fechar
          </button>
        </header>

        {/* Abas Histórico / Favoritos */}
        <div className="flex gap-2 mb-4" role="tablist" aria-label="Abas do painel">
          <button
            type="button"
            role="tab"
            aria-selected={abaDrawer === 'historico'}
            onClick={() => setAbaDrawer('historico')}
            className={`flex-1 py-2 rounded-xl text-sm font-bold cursor-pointer ${abaDrawer === 'historico' ? 'bg-[var(--lilac)] text-[#14301f]' : 'bg-white/5 text-[var(--ink)] border border-[var(--line)]'}`}
          >
            Histórico
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={abaDrawer === 'favoritos'}
            onClick={() => setAbaDrawer('favoritos')}
            className={`flex-1 py-2 rounded-xl text-sm font-bold cursor-pointer ${abaDrawer === 'favoritos' ? 'bg-[var(--lilac)] text-[#14301f]' : 'bg-white/5 text-[var(--ink)] border border-[var(--line)]'}`}
          >
            Favoritos ⭐
          </button>
        </div>

        {/* Database cleanup button */}
        <div className="flex items-center justify-between mb-4 px-1">
          <span className="text-xs text-[var(--muted)]">
            Itens sincronizados com Firestore (expurgo automático de 48h ativo).
          </span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={limparHistoricoTotal}
              className="text-xs text-[var(--bad)] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar Banco de Dados</span>
            </button>
          )}
        </div>

        {/* List of items */}
        <div className="space-y-2">
          {(abaDrawer === 'favoritos' ? favoritos.length : history.length) === 0 ? (
            <p className="text-sm text-[var(--muted)] py-8 text-center">
              {abaDrawer === 'favoritos'
                ? 'Nada favoritado ainda. Toque na estrela ⭐ de um vídeo para guardá-lo aqui.'
                : 'Seus downloads e links analisados aparecerão aqui.'}
            </p>
          ) : (
            (abaDrawer === 'favoritos' ? favoritos : history).map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/5 border border-[var(--line)]"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--muted)] mb-0.5">
                    <span className="font-semibold text-[var(--lilac)]">{item.platformLabel}</span>
                    <span>•</span>
                    <span>{new Date(item.timestamp).toLocaleDateString('pt-BR')}</span>
                  </div>
                  <div className="text-sm font-medium truncate text-[var(--ink)]">
                    {item.title}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-none">
                  <button
                    type="button"
                    onClick={() => alternarFavorito(item)}
                    className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[var(--ink)]"
                    title={ehFavorito(item.url) ? 'Remover dos favoritos' : 'Favoritar'}
                    aria-label="Favoritar"
                  >
                    <Star className={`w-4 h-4 ${ehFavorito(item.url) ? 'fill-[var(--peach)] text-[var(--peach)]' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUrl(item.url);
                      setHistoryOpen(false);
                      handleUrlChange(item.url);
                      processarLink(item.url);
                    }}
                    className="text-xs px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[var(--ink)]"
                  >
                    Usar de novo
                  </button>

                  <a
                    href={item.downloadUrl}
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-xl bg-[var(--lilac)] text-[#14301f] hover:bg-[#c3e8ae]"
                    title="Baixar novamente"
                  >
                    <Download className="w-4 h-4" />
                  </a>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
export default App;
