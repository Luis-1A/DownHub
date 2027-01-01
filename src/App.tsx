import React, { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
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
  ChevronRight,
  ChevronUp,
  Sparkles,
  RefreshCw,
  Clock,
  ArrowRight,
  Star,
  Link2,
  Sun,
  Moon,
  Smartphone,
  ListVideo,
  Menu,
  Settings2
} from 'lucide-react';
import {
  proximaFala, humorDoContexto, sugestaoDoUrso, lerMemoriaUrso,
  salvarMemoriaUrso, registrarDownload, registrarErro, registrarFavorito,
  type ContextoFala, type Plataforma as PlataformaUrso
} from './lib/ursoCerebro';
import {
  fotosDaPublicacao, fotosAoLadoDoVideo, itensDoCarrossel, ehFotoPrincipal, ehSlideshowFotos, ehPhotoModeTikTok,
  musicaDaPublicacao, mostrarAvisoMusicaFoto, mostrarSomDoVideo,
  mesclarHistorico, limparDuplicadosHistorico
} from './lib/midiaTela';
import { registrarDownloadGlobal, falaFechamentoCiclo } from './motores/download-pega-tudo/contadorDownloads';
// Teddy (código do repo do Luis, components/teddy-screen): só a cena da
// madrugada entra, lazy — fora das 23h-05h57 nem carrega.
const MadrugadaScene = lazy(() => import('./motores/teddy-urso-fofoqueiro/teddy-screen/MadrugadaScene'));
// Mesversário (dia 27): chapéu + cenário de festa + frase. Só visual.
import { mesversarioDe } from './lib/mesversario';
import {
  carregarBiblioteca, salvarRegistro, removerRegistro, limparBiblioteca,
  type RegistroBiblioteca
} from './lib/biblioteca';
import { ModoAssistir } from './components/ModoAssistir';
import { CenarioFesta, ChapeuAniversario } from './components/MesversarioFesta';

// O urso mascote do DownHub se chama Teddy.
import { REDES, detectarRede, YOUTUBE_DESATIVADO, isYouTubeUrl } from './motores/download-pega-tudo/detectarRede';

import { periodoDoDia, FALA_PERIODO, minutosTeddy, acessorioTeddy, ehMadrugadaTeddy, UrsoMascote } from './motores/teddy-urso-fofoqueiro/UrsoMascote';

const NOME_URSO = 'Teddy';


const YOUTUBE_AVISO_URSO =
  'Oi, sou eu, o urso do DownHub! 🐻 O YouTube tá indisponível no momento — o antibot dele barra nossos downloads de forma intermitente. Se tentar, pode cair só no player e na capa. TikTok e Instagram eu baixo pra você! 💚';

interface MediaQuality {
  quality: string;
  label: string;
  url: string;
  proxyUrl?: string;
  format?: string;
  size?: string;
  audioBitrateKbps?: number;
  videoBitrateKbps?: number;
  hasWatermark?: boolean;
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
  // Post só de foto (Instagram): mostra a foto e oferece baixar só ela
  // ou construir um vídeo dela (canvas + MediaRecorder) com a música
  // da publicação quando audioUrl vier preenchido.
  mediaType?: 'video' | 'image' | 'audio';
  imageUrl?: string;
  proxyImageUrl?: string;
  images?: string[];
  proxyImages?: string[];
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
  audioBitrateKbps?: number;
  videoBitrateKbps?: number;
  audioMelhorBitrateKbps?: number;
  precisaMuxAudio?: boolean;
  availableResolutions?: string[];
  somenteCapa?: boolean;
  musica?: string;
  musicaTrechoPublico?: boolean;
}

type HistoryItem = RegistroBiblioteca;

// ---------------------------------------------------------------------------
// Download com o melhor áudio (regra do Luis: áudio melhor possível).
// Quando o servidor sinaliza precisaMuxAudio, NENHUM caminho de download
// pode cair no proxy/direto (áudio embutido ruim, ex.: 50 kbps): o arquivo
// sai sempre pelo remux do servidor (melhor vídeo + faixa separada).
// Não dependemos de downloadVideoUrl já vir como /api/remux — se vier
// proxy (deploy parcial/cache), montamos a URL do remux aqui mesmo a
// partir de directVideoUrl + audioUrl.
// Marca d'água nunca é escolhida se existir variante sem marca
// (wmplay vem com bitrate maior e vencia na ordenação por altura/
// bitrate). Só resta se for a única opção, rotulada na tela.
const qualidadesSemMarca = (qs?: MediaQuality[]): MediaQuality[] => {
  const lista = (qs || []).filter((q) => q.proxyUrl || q.url);
  const limpas = lista.filter((q) => !q.hasWatermark && !/com marca|watermark/i.test(q.label || ''));
  return limpas.length > 0 ? limpas : lista;
};

const nomeArquivoVideo = (title?: string) =>
  `${(title || 'video').replace(/["\r\n/\\]/g, '_')}.mp4`;

const urlRemuxServidor = (videoUrl?: string, audioUrl?: string, title?: string): string =>
  videoUrl && audioUrl
    ? `/api/remux?video=${encodeURIComponent(videoUrl)}&audio=${encodeURIComponent(audioUrl)}`
      + `&filename=${encodeURIComponent(nomeArquivoVideo(title))}&download=true`
    : '';

// URL de download padrão da mídia: remux quando precisaMuxAudio.
const urlDownloadPadrao = (m: ExtractedMedia): string => {
  if (m.precisaMuxAudio && !ehSlideshowFotos(m)) {
    if (m.downloadVideoUrl?.includes('/api/remux')) return m.downloadVideoUrl;
    const montada = urlRemuxServidor(m.directVideoUrl, m.audioUrl, m.title);
    if (montada) return montada;
    if (m.proxyVideoUrl?.includes('/api/remux')) return m.proxyVideoUrl;
    // Sem audioUrl não há o que remontar: cai no fluxo normal abaixo
    // (nunca impedir de baixar).
  }
  return m.downloadVideoUrl || m.proxyVideoUrl || m.directVideoUrl || '';
};

// URL de download de uma qualidade específica: idem, remux quando
// precisaMuxAudio (vídeo daquela qualidade + faixa de áudio melhor).
const urlDownloadQualidade = (m: ExtractedMedia, q: MediaQuality): string => {
  if (m.precisaMuxAudio && !ehSlideshowFotos(m)) {
    const montada = urlRemuxServidor(q.url, m.audioUrl, m.title);
    if (montada) return montada;
  }
  return q.proxyUrl || q.url || '';
};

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
  // Biblioteca de links (IndexedDB, sem teto de registros)
  const [buscaBiblioteca, setBuscaBiblioteca] = useState('');
  const [filtroPlataforma, setFiltroPlataforma] = useState('');
  const [filtroData, setFiltroData] = useState('');
  const [limiteLista, setLimiteLista] = useState(60);
  const [assistindo, setAssistindo] = useState<{ itens: HistoryItem[]; indice: number } | null>(null);
  const [erroBiblioteca, setErroBiblioteca] = useState<string | null>(null);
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
  const [promptInstalar, setPromptInstalar] = useState<any>(null);
  const [showAllQualities, setShowAllQualities] = useState(false);
  const [copied, setCopied] = useState(false);

  // Quality & Audio Volume preferences
  const [selectedQuality, setSelectedQuality] = useState<'auto' | 'max' | '1080p' | '720p' | '480p' | '360p'>('auto');
  const [selectedVolume, setSelectedVolume] = useState<'50' | '75' | '100' | '125' | '150'>('100');
  // Tela limpa (proposta Gemini): qualidade e volume recolhidos
  const [avancadoAberto, setAvancadoAberto] = useState(false);

  // Foto (Instagram/TikTok photo mode): foto escolhida, duração do vídeo
  // construído no navegador e resultado da montagem
  const [fotoIndice, setFotoIndice] = useState(0);
  const [duracaoVideoFoto, setDuracaoVideoFoto] = useState<number>(10);
  const [construindoVideo, setConstruindoVideo] = useState(false);
  const [remontandoAudio, setRemontandoAudio] = useState(false);
  const [melhorando, setMelhorando] = useState(0); // 0 parado, 1-100 progresso
  // Melhoria é automática (29/12/2026): sem botão/chips de escolha,
  // o sistema diagnostica e aplica sozinho no baixar.
  const [modoMelhoria] = useState<'auto' | 'desborrado' | 'nitido' | 'restaurar'>('auto');
  // Interruptor no menu (3 barrinhas): a pessoa pode desligar a
  // melhoria automática de vídeo. Desligado baixa o original, mas o
  // áudio continua sendo sempre o melhor disponível. Preferência
  // salva no aparelho; padrão ligado.
  const [melhoriaAutomatica, setMelhoriaAutomatica] = useState<boolean>(() => {
    try {
      return localStorage.getItem('downhub:melhoria-automatica') !== '0';
    } catch {
      return true;
    }
  });
  const alternarMelhoriaAutomatica = () => {
    setMelhoriaAutomatica((v) => {
      const novo = !v;
      try { localStorage.setItem('downhub:melhoria-automatica', novo ? '1' : '0'); } catch {}
      return novo;
    });
  };
  const [relatorioMelhoria, setRelatorioMelhoria] = useState<{
    motor: 'servidor' | 'navegador';
    modo: string;
    resumoAntes?: string;
    nitidezAntes?: number;
    nitidezDepois?: number;
    ganhoNitidezPct?: number;
    larguraAntes?: number;
    alturaAntes?: number;
    larguraSaida?: number;
    alturaSaida?: number;
    etapas?: string[];
  } | null>(null);
  const [planoAparelho, setPlanoAparelho] = useState<{ rotulo: string; estimativa: string } | null>(null);
  const [fotoMaximaPct, setFotoMaximaPct] = useState(0);
  const cancelarMelhoriaRef = useRef<AbortController | null>(null);
  const cancelarFotoRef = useRef<AbortController | null>(null);
  const arquivoLocalMelhorarRef = useRef<HTMLInputElement | null>(null);
  const [progressoVideoFoto, setProgressoVideoFoto] = useState(0);
  const [videoFotoUrl, setVideoFotoUrl] = useState<string | null>(null);
  const [videoFotoExt, setVideoFotoExt] = useState<'mp4' | 'webm'>('webm');
  const [erroVideoFoto, setErroVideoFoto] = useState<string | null>(null);
  // Som enviado pela pessoa do aparelho (mp3/m4a/wav/ogg) pro vídeo da foto
  const [audioEnviado, setAudioEnviado] = useState<{ nome: string; url: string } | null>(null);
  const [fonteSom, setFonteSom] = useState<'publicacao' | 'enviado' | 'nenhum' | null>(null); // null = automático

  // Video Player state & adaptive aspect ratio
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [videoDims, setVideoDims] = useState<{ width: number; height: number } | null>(null);
  const [aspectRatio, setAspectRatio] = useState<number | null>(null); // width / height
  // Barras pretas embutidas no arquivo (ex.: edit horizontal dentro de
  // 1080x1920): fração útil do quadro pra prévia mostrar só o conteúdo.
  // O download continua o arquivo original, sem corte.
  const [recorteConteudo, setRecorteConteudo] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const amostrasBarrasRef = useRef<Array<{ x: number; y: number; w: number; h: number } | null>>([]);
  const ultimaAmostraRef = useRef(0);

  // Bear interactive emotional state & speech management
  const [periodo, setPeriodo] = useState(periodoDoDia);
  useEffect(() => {
    const t = setInterval(() => setPeriodo(periodoDoDia()), 60000);
    return () => clearInterval(t);
  }, []);
  // Humor parado por período: 22h-09h dorme (zzz); 09h-13h óculos e
  // 13h-22h fone, humor normal (acessório conta a história). Reações do
  // dispararHumor têm prioridade, acordam o urso e depois voltam pra cá.
  const humorBase = periodo === 'madrugada' ? 'sono' : 'normal';
  const humorBaseRef = useRef(humorBase);
  humorBaseRef.current = humorBase;
  const [humor, setHumor] = useState<'normal' | 'feliz' | 'festa' | 'cocegas' | 'pensando' | 'atento' | 'surpreso' | 'confuso' | 'triste' | 'sono' | 'tonto'>(() => {
    const p = periodoDoDia();
    return p === 'madrugada' ? 'sono' : 'normal';
  });
  useEffect(() => {
    // Virada de período com o urso parado: assume o humor novo
    setHumor((atual) => (atual === 'normal' || atual === 'feliz' || atual === 'sono' ? humorBase : atual) as typeof atual);
  }, [humorBase]);
  const [mesversario, setMesversario] = useState(() => mesversarioDe());
  useEffect(() => {
    const t = setInterval(() => setMesversario(mesversarioDe()), 60000);
    return () => clearInterval(t);
  }, []);
  const [balaoFala, setBalaoFala] = useState<string | null>(() => {
    if (ehMadrugadaTeddy()) return null;
    const mv = mesversarioDe();
    return mv ? mv.frase : FALA_PERIODO[periodoDoDia()];
  });
  const [teddy, setTeddy] = useState<'dormindo' | 'acordando' | 'acordado'>(() => (ehMadrugadaTeddy() ? 'dormindo' : 'acordado'));
  const [teddyWakeId, setTeddyWakeId] = useState(0);
  // Cenário de noite do site inteiro enquanto é madrugada (23h-05h57),
  // mesmo depois que o Teddy acorda; volta ao normal às 05h58.
  // Fim da animação de acordar: o vídeo só é entregue depois que ela acaba
  // (a busca roda em paralelo; a entrega espera a timeline terminar).
  const teddyWakeWaitRef = useRef<{ promise: Promise<void>; resolve: () => void } | null>(null);
  const resolverEsperaTeddy = useCallback(() => {
    teddyWakeWaitRef.current?.resolve();
    teddyWakeWaitRef.current = null;
  }, []);

  const [noiteMadrugada, setNoiteMadrugada] = useState(ehMadrugadaTeddy);
  useEffect(() => {
    const atualizar = () => setNoiteMadrugada(ehMadrugadaTeddy());
    const t = setInterval(atualizar, 15000);
    atualizar();
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    // Página aberta na virada: 23h ele dorme, 05h58 volta ao normal.
    // Depois que acorda na madrugada, noiteMadrugada não muda, então
    // ele não volta a dormir sozinho.
    setTeddy((atual) => (noiteMadrugada ? (atual === 'acordando' ? atual : 'dormindo') : 'acordado'));
    if (!noiteMadrugada) resolverEsperaTeddy();
    if (noiteMadrugada) setBalaoFala(null);
  }, [noiteMadrugada, resolverEsperaTeddy]);
  useEffect(() => {
    document.body.classList.toggle('madrugada-noite', noiteMadrugada);
    return () => document.body.classList.remove('madrugada-noite');
  }, [noiteMadrugada]);
  // Festa só fora da madrugada: dia 27 de madrugada a cama fica normal.
  const festaMesversario = !!mesversario && !noiteMadrugada && teddy === 'acordado';
  useEffect(() => {
    if (festaMesversario && mesversario) setBalaoFala(mesversario.frase);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [festaMesversario]);
  const teddyRef = useRef(teddy);
  teddyRef.current = teddy;
  const speechIdRef = useRef(0);
  const tapTimesRef = useRef<number[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playPromiseRef = useRef<Promise<void> | null>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const processarLinkRef = useRef<((u: string) => void) | null>(null);

  // Controlled speech trigger: generous duration so speeches don't disappear prematurely
  const dispararHumor = useCallback((novoHumor: typeof humor, fala?: string, duracaoMs: number = 8000) => {
    const currentId = ++speechIdRef.current;
    setHumor(novoHumor);
    // Teddy dormindo/acordando de madrugada: nada de balão falando por ele
    // antes de acordar (nem timer que apague a fala dele ao acordar).
    if (teddyRef.current !== 'acordado') return;
    if (fala) {
      setBalaoFala(fala);
      if (duracaoMs > 0) {
        setTimeout(() => {
          if (currentId === speechIdRef.current) {
            setHumor(humorBaseRef.current as typeof humor);
            setBalaoFala(null);
          }
        }, duracaoMs);
      }
    } else {
      setBalaoFala(null);
    }
  }, []);

  // Acorda o Teddy uma vez por sessão: lençol sai, ele senta/levanta no
  // mesmo palco e fala a frase da madrugada. Segundo link não repete.
  const acordarTeddy = useCallback(() => {
    if (teddyRef.current !== 'dormindo') return false;
    teddyRef.current = 'acordando';
    setTeddy('acordando');
    speechIdRef.current++;
    setBalaoFala(null);
    if (!teddyWakeWaitRef.current) {
      let resolve!: () => void;
      const promise = new Promise<void>((r) => { resolve = r; });
      teddyWakeWaitRef.current = { promise, resolve };
      // Trava de segurança: se a cena não concluir (falha de carga), a
      // entrega nunca fica presa — libera depois da duração da timeline.
      setTimeout(resolverEsperaTeddy, 30000);
    }
    setTeddyWakeId((id) => id + 1); // dispara a timeline dele (11 etapas)
    return true;
  }, [resolverEsperaTeddy]);

  // Espera o Teddy terminar de acordar (acorda ele se ainda estiver dormindo).
  // Fora da madrugada / já acordado: resolve na hora, sem atrasar a entrega.
  const aguardarTeddyAcordar = useCallback((): Promise<void> => {
    if (teddyRef.current === 'acordado') return Promise.resolve();
    acordarTeddy();
    return teddyWakeWaitRef.current?.promise ?? Promise.resolve();
  }, [acordarTeddy]);

  const teddyAcordou = useCallback(() => {
    resolverEsperaTeddy();
    setTeddy('acordado');
    teddyRef.current = 'acordado';
    const currentId = ++speechIdRef.current;
    setHumor('feliz');
    setBalaoFala('Tá tarde... mas eu faço isso por você. 🥱❤️');
    setTimeout(() => {
      if (currentId === speechIdRef.current) {
        setHumor('normal');
        setBalaoFala(null);
      }
    }, 6500);
  }, [resolverEsperaTeddy]);

  // Urso inteligente: fala variada por contexto, sem repetir a última,
  // com memória local do uso (só neste aparelho) e sugestão quando cabe.
  const falarContexto = useCallback((contexto: ContextoFala, duracaoMs: number = 8000) => {
    try {
      const { fala, memoria: nova } = proximaFala(lerMemoriaUrso(), contexto);
      salvarMemoriaUrso(nova);
      dispararHumor(humorDoContexto(contexto) as typeof humor, fala, duracaoMs);
    } catch {
      dispararHumor(humorDoContexto(contexto) as typeof humor, undefined, duracaoMs);
    }
  }, [dispararHumor]);
  const plataformaUrso = (rede: string): PlataformaUrso => {
    const mapa: Record<string, PlataformaUrso> = {
      'TikTok': 'tiktok', 'Instagram': 'instagram', 'Kwai': 'kwai',
      'Telegram': 'telegram', 'Pinterest': 'pinterest', 'Facebook': 'facebook',
      'SoundCloud': 'soundcloud', 'Threads': 'threads', 'Bluesky': 'bluesky',
      'Streamable': 'streamable', 'Internet Archive': 'archive',
      'Wikimedia Commons': 'wikimedia',
      'X (Twitter)': 'x', 'YouTube': 'youtube-pausado'
    };
    return mapa[rede] || 'desconhecida';
  };

  // Contador global agregado: clique em qualquer link de download
  // direto conta 1 (sem link/IP/usuário). Downloads montados no
  // aparelho (blob) contam nas funções que disparam o arquivo.
  // Fire-and-forget: nunca espera nem bloqueia o download.
  useEffect(() => {
    const aoClicar = (e: MouseEvent) => {
      const alvo = (e.target as HTMLElement | null)?.closest?.('a[download]') as HTMLAnchorElement | null;
      if (!alvo || alvo.href.startsWith('blob:')) return;
      registrarDownloadGlobal();
    };
    document.addEventListener('click', aoClicar, true);
    return () => document.removeEventListener('click', aoClicar, true);
  }, []);

  // A cada virada do ciclo global de 15 dias, o urso anuncia quantos
  // downloads o DownHub fez no período que fechou.
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => {
      void falaFechamentoCiclo().then((fala) => {
        if (vivo && fala) dispararHumor('festa', fala, 12000);
      });
    }, 2500);
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Link compartilhado pro app instalado (share_target do manifest):
  // ?url= ou ?text= com link dentro já entra no campo e processa.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const bruto = params.get('url') || params.get('text') || '';
      const achado = bruto.match(/https?:\/\/\S+/);
      if (achado) {
        setUrl(achado[0]);
        window.history.replaceState(null, '', window.location.pathname);
        setTimeout(() => processarLinkRef.current?.(achado[0]), 350);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    if (teddyRef.current === 'dormindo') { acordarTeddy(); return; }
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

  // Biblioteca só no aparelho (IndexedDB, sem nuvem, sem teto de 30).
  // Na primeira vez migra histórico/favoritos antigos do localStorage.
  useEffect(() => {
    let vivo = true;
    carregarBiblioteca()
      .then(({ registros, somenteLeitura }) => {
        if (!vivo) return;
        const limpos = limparDuplicadosHistorico(registros);
        setHistory(limpos);
        setFavoritos(limpos.filter((r) => r.favorito));
        if (somenteLeitura) {
          setErroBiblioteca('Não consegui abrir o armazenamento da biblioteca neste navegador. Seus links antigos continuam aqui, mas novos podem não ficar salvos.');
        }
      })
      .catch(() => {
        if (vivo) setErroBiblioteca('Não consegui abrir a biblioteca neste navegador.');
      });
    return () => { vivo = false; };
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

  useEffect(() => {
    const onInstalar = (e: Event) => {
      e.preventDefault();
      setPromptInstalar(e);
    };
    window.addEventListener('beforeinstallprompt', onInstalar);
    return () => window.removeEventListener('beforeinstallprompt', onInstalar);
  }, []);

  // Salva o link na biblioteca local (IndexedDB, sem limite de registros).
  // Só link e metadados — o arquivo nunca é guardado de novo.
  const salvarNoHistorico = (item: HistoryItem) => {
    setHistory((prev) => {
      const anterior = prev.find((h) => h.url === item.url || (item.id && h.platform === item.platform && h.id === item.id));
      const completo = anterior ? { ...anterior, title: item.title || anterior.title, downloadUrl: item.downloadUrl || anterior.downloadUrl, thumbnail: item.thumbnail || anterior.thumbnail, format: item.format === 'album' ? 'album' : anterior.format, fotos: item.fotos?.length ? item.fotos : anterior.fotos, musicaUrl: item.musicaUrl || anterior.musicaUrl } : item; if (anterior) setTimeout(() => dispararHumor('atento', 'Esse já está no seu histórico 🐻', 3500), 600);
      const updated = anterior ? prev.map((h) => (h.id === anterior.id ? completo : h)) : mesclarHistorico(prev, completo, Number.MAX_SAFE_INTEGER);
      salvarRegistro(completo).catch(() => {
        setErroBiblioteca('Não consegui salvar este link na biblioteca (armazenamento cheio ou indisponível). O download não foi afetado.');
      });
      return updated;
    });
  };

  const limparHistoricoTotal = () => {
    if (!window.confirm('Apagar todos os registros do histórico e dos favoritos deste aparelho?')) return;
    setHistory([]);
    setFavoritos([]);
    limparBiblioteca().catch(() => {
      setErroBiblioteca('Não consegui limpar a biblioteca neste navegador.');
    });
    dispararHumor('feliz', 'Histórico limpo!', 2500);
  };

  const removerDoHistorico = (item: HistoryItem) => {
    setHistory((prev) => prev.filter((h) => h.id !== item.id));
    setFavoritos((prev) => prev.filter((f) => f.id !== item.id));
    removerRegistro(item.id).catch(() => {
      setErroBiblioteca('Não consegui remover este registro do armazenamento.');
    });
  };

  // Detect network label for badge
  const redeDetectada = useMemo(() => detectarRede(url.trim()), [url]);

  // Biblioteca: lista da aba atual com busca/filtros, do mais novo pro antigo.
  const plataformasBiblioteca = useMemo(
    () => [...new Set(history.map((h) => h.platformLabel).filter(Boolean))].sort(),
    [history]
  );
  const itensBiblioteca = useMemo(() => {
    const base = abaDrawer === 'favoritos' ? favoritos : history;
    const busca = buscaBiblioteca.trim().toLowerCase();
    return base.filter((item) => {
      if (busca && !`${item.title} ${item.platformLabel} ${item.url}`.toLowerCase().includes(busca)) return false;
      if (filtroPlataforma && item.platformLabel !== filtroPlataforma) return false;
      if (filtroData) {
        const dia = new Date(item.timestamp);
        const iso = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, '0')}-${String(dia.getDate()).padStart(2, '0')}`;
        if (iso !== filtroData) return false;
      }
      return true;
    });
  }, [abaDrawer, favoritos, history, buscaBiblioteca, filtroPlataforma, filtroData]);

  // Handle URL change - gives clear friendly guidance with generous time
  const handleUrlChange = (val: string) => {
    setUrl(val);
    setError(null);
    olharParaInput();

    const clean = val.trim();
    if (!clean) {
      if (teddyRef.current === 'acordado') dispararHumor('feliz', 'Oi! Cole um link aqui 👇', 10000);
      return;
    }
    if (/^https?:\/\//i.test(clean)) acordarTeddy(); // acorda e baixa junto, sem travar
    // O urso avisa na hora: YouTube fora do ar, sem nem tentar baixar.
    if (isYouTubeUrl(clean)) {
      setMostrarAvisoYouTube(true);
      dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
    } else setMostrarAvisoYouTube(false);
    const rede = detectarRede(clean);
    if (rede) {
      falarContexto(`plataformaDetectada:${plataformaUrso(rede)}` as ContextoFala, 8000);
    } else if (/^https?:\/\/[^\s/]+\.[^\s/]+\/\S+/.test(clean)) {
      // Só com link completo (com caminho): durante a digitação a URL
      // parcial não faz o urso falar genérico antes da plataforma casar.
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
        if (/^https?:\/\//i.test(clean)) acordarTeddy();
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);

        if (isYouTubeUrl(clean)) {
          setMostrarAvisoYouTube(true);
          dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
        } else setMostrarAvisoYouTube(false);
        const rede = detectarRede(clean);
        if (rede) {
          falarContexto(`plataformaDetectada:${plataformaUrso(rede)}` as ContextoFala, 8000);
        } else {
          falarContexto('colouLink', 8000);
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

  // Favoritos são um estado do registro na biblioteca: tirar dos
  // favoritos nunca apaga o registro do histórico.
  const ehFavorito = (u: string) => favoritos.some((f) => f.url === u);
  const alternarFavorito = (item: HistoryItem) => {
    const vaiFavoritar = !ehFavorito(item.url);
    const atualizado = { ...item, favorito: vaiFavoritar };
    setFavoritos((prev) =>
      vaiFavoritar
        ? [atualizado, ...prev.filter((f) => f.url !== item.url)]
        : prev.filter((f) => f.url !== item.url)
    );
    setHistory((prev) => {
      const existe = prev.some((h) => h.url === item.url);
      const lista = existe
        ? prev.map((h) => (h.url === item.url ? { ...h, favorito: vaiFavoritar } : h))
        : [atualizado, ...prev];
      const gravado = lista.find((h) => h.url === item.url) || atualizado;
      salvarRegistro(gravado).catch(() => {
        setErroBiblioteca('Não consegui salvar o favorito (armazenamento cheio ou indisponível).');
      });
      return lista;
    });
    if (vaiFavoritar) {
      try { salvarMemoriaUrso(registrarFavorito(lerMemoriaUrso())); } catch {}
      falarContexto('favorito', 3500);
    } else {
      dispararHumor('normal', 'Tirei dos favoritos!', 2000);
    }
  };
  const favoritoDaMidia = (m: ExtractedMedia): HistoryItem => ({
    id: m.id || Date.now().toString(),
    title: m.title,
    platform: m.platform,
    platformLabel: m.platformLabel,
    thumbnail: m.thumbnail,
    url: m.sourceUrl,
    downloadUrl: urlDownloadPadrao(m),
    timestamp: Date.now(),
    format: m.isPhotoMode ? 'album' : formato === 'mp3' ? 'audio' : 'video', fotos: m.isPhotoMode ? (m.proxyImages?.length ? m.proxyImages : m.images) : undefined, musicaUrl: m.isPhotoMode ? (m.audioUrl || undefined) : undefined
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
    const esperaTeddyLote = aguardarTeddyAcordar();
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
        downloadUrl: it.media ? urlDownloadPadrao(it.media) : undefined,
        erro:
          it.url && YOUTUBE_DESATIVADO && isYouTubeUrl(it.url)
            ? 'YouTube desativado no momento 🐻'
            : it.error || 'Falha ao processar link'
      }));
      await esperaTeddyLote; // entrega só depois que o Teddy acorda
      setLoteResultados(itens);
      const okCount = itens.filter((i: any) => i.ok).length;
      dispararHumor(okCount > 0 ? 'festa' : 'triste', okCount > 0 ? `Prontinho! ${okCount} de ${itens.length} link(s) resolvido(s)! 🎉` : 'Ops… nenhum link do lote deu certo 😢', 4500);
    } catch {
      await esperaTeddyLote;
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

    const aguardouTeddy = teddyRef.current !== 'acordado';
    const esperaTeddy = aguardarTeddyAcordar();
    setLoading(true);
    setError(null);
    setMedia(null);
    setVideoDims(null);
    setAspectRatio(null);
    setRecorteConteudo(null);
    amostrasBarrasRef.current = [];
    setFotoIndice(0);
    setVideoFotoUrl(null);
    setErroVideoFoto(null);
    setFonteSom(null); // volta pro automático; áudio enviado continua disponível
    setProgressoVideoFoto(0);
    falarContexto('procurando', 0);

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

      // Vídeo só é entregue depois que a animação de acordar termina.
      await esperaTeddy;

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

      // Proporção real quando a fonte informa; senão estima pela
      // plataforma e o metadata do vídeo corrige ao carregar.
      if (item.width && item.height) {
        setVideoDims({ width: item.width, height: item.height });
        setAspectRatio(item.width / item.height);
      } else if (item.platform === 'tiktok' || rawUrl.includes('/reel/') || rawUrl.includes('/shorts/')) {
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
        downloadUrl: urlDownloadPadrao(item) || item.proxyImageUrl || item.imageUrl || '',
        timestamp: Date.now(),
        format: item.isPhotoMode ? 'album' : formato === 'mp3' ? 'audio' : 'video', fotos: item.isPhotoMode ? (item.proxyImages?.length ? item.proxyImages : item.images) : undefined, musicaUrl: item.isPhotoMode ? (item.audioUrl || undefined) : undefined
      });

      try {
        // Se esperou o Teddy acordar, a frase dele fica na tela (sem a
        // fala de sucesso atropelar o fim da animação).
        if (aguardouTeddy) throw new Error('teddy-frase');
        const plat = plataformaUrso(item.platformLabel || '');
        let memoria = registrarDownload(lerMemoriaUrso(), plat, formato === 'mp3' ? 'mp3' : 'mp4');
        salvarMemoriaUrso(memoria);
        const sugestao = sugestaoDoUrso(memoria);
        if (sugestao) dispararHumor('feliz', sugestao, 7000);
        else falarContexto((item.images && item.images.length > 1 ? 'sucesso:carrossel' : item.mediaType === 'image' ? 'sucesso:foto' : item.mediaType === 'audio' ? 'sucesso:audio' : 'sucesso:video') as ContextoFala, 4500);
      } catch (e: any) {
        if (e?.message !== 'teddy-frase') dispararHumor('festa', 'Prontinho! 🎉', 4500);
      }

      // Scroll smoothly to player
      setTimeout(() => {
        playerContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    } catch (err: any) {
      await esperaTeddy; // erro também só aparece depois da animação
      setError(err?.message || 'Falha ao processar o link. Tente outro endereço.');
      try { salvarMemoriaUrso(registrarErro(lerMemoriaUrso())); } catch {}
      falarContexto('erro:naoEntregou', 6000);
    } finally {
      setLoading(false);
    }
  };

  processarLinkRef.current = processarLink;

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

  // Detecta letterbox/pillarbox embutido amostrando quadros reais.
  // Só aceita barras pretas simétricas e grandes, confirmadas em
  // amostras repetidas — cena escura isolada não vira recorte.
  const detectarBarras = (v: HTMLVideoElement) => {
    if (!v.videoWidth || !v.videoHeight || v.readyState < 2) return;
    if (amostrasBarrasRef.current.length >= 6) return;
    const agora = performance.now();
    if (agora - ultimaAmostraRef.current < 700) return;
    ultimaAmostraRef.current = agora;
    try {
      const W = 72;
      const H = Math.max(24, Math.round(W * v.videoHeight / v.videoWidth));
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(v, 0, 0, W, H);
      const px = ctx.getImageData(0, 0, W, H).data;
      const escuro = (i: number) => px[i] < 20 && px[i + 1] < 20 && px[i + 2] < 20;
      const linhaPreta = (y: number) => {
        let n = 0;
        for (let x = 0; x < W; x++) if (escuro((y * W + x) * 4)) n++;
        return n / W >= 0.98;
      };
      const colunaPreta = (x: number) => {
        let n = 0;
        for (let y = 0; y < H; y++) if (escuro((y * W + x) * 4)) n++;
        return n / H >= 0.98;
      };
      let topo = 0; while (topo < H && linhaPreta(topo)) topo++;
      let base = 0; while (base < H - topo && linhaPreta(H - 1 - base)) base++;
      let esq = 0; while (esq < W && colunaPreta(esq)) esq++;
      let dir = 0; while (dir < W - esq && colunaPreta(W - 1 - dir)) dir++;
      let recorte: { x: number; y: number; w: number; h: number } | null = null;
      const simetrico = (a: number, b: number, total: number) => Math.abs(a - b) / total <= 0.06;
      if (topo / H >= 0.08 && base / H >= 0.08 && simetrico(topo, base, H) && (H - topo - base) / H >= 0.3) {
        recorte = { x: 0, y: topo / H, w: 1, h: (H - topo - base) / H };
      } else if (esq / W >= 0.08 && dir / W >= 0.08 && simetrico(esq, dir, W) && (W - esq - dir) / W >= 0.3) {
        recorte = { x: esq / W, y: 0, w: (W - esq - dir) / W, h: 1 };
      }
      amostrasBarrasRef.current.push(recorte);
      // Sem play só há o quadro parado: confirma com uma segunda
      // amostra dele pra prévia já abrir sem as barras.
      if (amostrasBarrasRef.current.length <= 2 && amostrasBarrasRef.current.filter(Boolean).length < 2) {
        const fonte = v.currentSrc;
        setTimeout(() => {
          if (v.isConnected && v.currentSrc === fonte) {
            ultimaAmostraRef.current = 0;
            detectarBarras(v);
          }
        }, 900);
      }
      const validas = amostrasBarrasRef.current.filter(Boolean) as Array<{ x: number; y: number; w: number; h: number }>;
      // 2 amostras concordando já bastam; sem barras, nada muda.
      if (validas.length >= 2) {
        const a = validas[validas.length - 2], b = validas[validas.length - 1];
        if (Math.abs(a.y - b.y) < 0.04 && Math.abs(a.h - b.h) < 0.04 && Math.abs(a.x - b.x) < 0.04 && Math.abs(a.w - b.w) < 0.04) {
          setRecorteConteudo(b);
          amostrasBarrasRef.current = new Array(6).fill(b);
        }
      }
    } catch { /* quadro de outra origem sem CORS: mantém proporção do arquivo */ }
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
    videoRef.current.muted = nextMute; if (!nextMute) { videoRef.current.volume = 1; videoRef.current.play().catch(() => {}); }
    setIsMuted(nextMute);
  };

  const handleVideoTap = () => { if (isMuted) { toggleMute(); } else { togglePlay(); } }; const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  // Fotos da publicação (Instagram foto / TikTok photo mode), via proxy
  const fotosPublicacao = useMemo(() => fotosDaPublicacao(media), [media]);
  const ehFoto = Boolean(media && ehFotoPrincipal(media) && fotosPublicacao.length > 0);
  // Carrossel misto (vídeo + fotos): as fotos ganham botão próprio ao
  // lado do vídeo — antes sumiam porque a seção de foto só abria
  // para foto principal (ressalva da tela, Threads @mosseri).
  const fotosDoCarrossel = useMemo(() => fotosAoLadoDoVideo(media), [media]); const itensCarrosselTela = useMemo(() => itensDoCarrossel(media), [media]); const videosDoCarrossel = itensCarrosselTela.filter((item) => item.type === 'video');
  const ehPhotoMode = ehPhotoModeTikTok(media);
  // Luis pediu pra tirar a opção de criar vídeo da frente (15/dez/2026),
  // sem apagar do código: basta voltar pra true pra ela reaparecer.
  const MOSTRAR_CRIAR_VIDEO = true; // Luis pediu de volta 22/dez/2026: baixar vídeo da foto
  const fotoAtual = fotosPublicacao[Math.min(fotoIndice, Math.max(fotosPublicacao.length - 1, 0))] || '';
  const rotuloVideoFoto = fotosPublicacao.length > 1
    ? `Baixar vídeo das ${fotosPublicacao.length} fotos` : 'Baixar vídeo da foto';
  // Sequência do vídeo: TODAS as fotos, tempo dividido igualmente,
  // crossfade curto entre uma e outra (Luis, 22/dez/2026).
  const quadroSequencia = (tempoSeg: number, duracaoSeg: number, totalFotos: number) => {
    const porFoto = duracaoSeg / Math.max(1, totalFotos);
    const idx = Math.min(totalFotos - 1, Math.floor(tempoSeg / porFoto));
    const fade = Math.min(0.4, porFoto * 0.25);
    const resto = tempoSeg - idx * porFoto;
    const alpha = idx < totalFotos - 1 && resto > porFoto - fade
      ? (resto - (porFoto - fade)) / fade : 0;
    return { idx, alpha: Math.max(0, Math.min(1, alpha)) };
  };
  const desenharFoto9x16 = (ctx: CanvasRenderingContext2D, img: any, largura: number, altura: number) => {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const escalaFundo = Math.max(largura / iw, altura / ih) * 1.1;
    ctx.filter = 'blur(40px) brightness(0.7)';
    ctx.drawImage(img, (largura - iw * escalaFundo) / 2, (altura - ih * escalaFundo) / 2, iw * escalaFundo, ih * escalaFundo);
    ctx.filter = 'none';
    const escalaFoto = Math.min(largura / iw, altura / ih);
    ctx.drawImage(img, (largura - iw * escalaFoto) / 2, (altura - ih * escalaFoto) / 2, iw * escalaFoto, ih * escalaFoto);
  };
  const musicaPublicacao = musicaDaPublicacao(media);
  // Som do vídeo construído: padrão é o áudio enviado pela pessoa; sem ele,
  // a música da publicação; sem nenhum, constrói sem som (nunca bloqueia).
  const somVideoFoto = fonteSom === 'nenhum' ? ''
    : fonteSom === 'enviado' ? (audioEnviado?.url || '')
    : fonteSom === 'publicacao' ? musicaPublicacao
    : (audioEnviado?.url || musicaPublicacao);
  const rotuloSomVideoFoto = !somVideoFoto ? 'sem som'
    : somVideoFoto === audioEnviado?.url ? `seu áudio (${audioEnviado.nome})`
    : 'música da publicação';
  // Sistema pra todos: tier pelo aparelho (memoria/nucleos/WebCodecs),
  // nao por um modelo especifico. Fraco monta menor e com menos fps;
  // sem WebCodecs/AAC cai pro MediaRecorder; foto sempre baixavel.
  const tierAparelho = (() => {
    const nav = typeof navigator !== 'undefined' ? navigator as any : {};
    const mem = Number(nav.deviceMemory || 0);
    const nucleos = Number(nav.hardwareConcurrency || 0);
    const temWebCodecs = typeof window !== 'undefined' && Boolean((window as any).VideoEncoder);
    if (!temWebCodecs || (mem && mem <= 2) || (nucleos && nucleos <= 4)) return 'fraco' as const;
    if ((mem && mem <= 4) || (nucleos && nucleos <= 6)) return 'medio' as const;
    return 'forte' as const;
  })();
  const estimativaVideoFoto = (() => {
    const dur = Math.max(1, Math.min(60, duracaoVideoFoto));
    if (tierAparelho === 'fraco' && !(window as any).VideoEncoder) return `monta no aparelho em tempo real (~${dur}s)`;
    const fator = tierAparelho === 'fraco' ? 0.8 : tierAparelho === 'medio' ? 0.45 : 0.25;
    return `monta no aparelho • leva ~${Math.max(2, Math.round(dur * fator))}s`;
  })();

  // Último recurso: canvas + MediaRecorder em tempo real (Safari é
  // inconsistente e pode sair WebM). Caminho principal é WebCodecs abaixo.
  // Um clique em "Baixar vídeo da foto" baixa direto ao terminar
  // (a prévia continua na tela pra baixar de novo se quiser).
  const baixarVideoFotoPronto = (blob: Blob, ext: string) => {
    const url = URL.createObjectURL(blob);
    setVideoFotoUrl(url);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(media?.title || 'foto').replace(/["\r\n/\\]/g, '_')}-video.${ext}`;
    document.body.appendChild(a); a.click(); a.remove();
    registrarDownloadGlobal();
  };

  const construirVideoFotoMediaRecorder = async () => {
    if (!media || !fotoAtual || construindoVideo) return;
    setConstruindoVideo(true);
    setErroVideoFoto(null);
    setVideoFotoUrl(null);
    setProgressoVideoFoto(0);
    dispararHumor('pensando', 'Montando seu vídeo das fotos… 🎬');
    try {
      const imgs = await Promise.all(fotosPublicacao.map((src) => new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Não consegui carregar uma foto pra montar o vídeo.'));
        img.src = src;
      })));
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 1280;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Seu navegador não deixou montar o vídeo.');
      const durSegTotal = Math.min(60, Math.max(1, duracaoVideoFoto));
      const desenhar = (tempoSeg = 0) => {
        const { idx, alpha } = quadroSequencia(tempoSeg, durSegTotal, imgs.length);
        desenharFoto9x16(ctx, imgs[idx], canvas.width, canvas.height);
        if (alpha > 0 && imgs[idx + 1]) {
          ctx.globalAlpha = alpha;
          desenharFoto9x16(ctx, imgs[idx + 1], canvas.width, canvas.height);
          ctx.globalAlpha = 1;
        }
      };
      desenhar(0);

      const stream = (canvas as any).captureStream(30) as MediaStream;
      let audioCtx: AudioContext | null = null;
      let fonteAudio: AudioBufferSourceNode | null = null;
      if (somVideoFoto) {
        try {
          const resp = await fetch(somVideoFoto);
          if (!resp.ok) throw new Error('audio fetch');
          const buf = await resp.arrayBuffer();
          audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
          const audioBuf = await audioCtx.decodeAudioData(buf);
          const destino = audioCtx.createMediaStreamDestination();
          const ganho = audioCtx.createGain();
          fonteAudio = audioCtx.createBufferSource();
          fonteAudio.buffer = audioBuf;
          fonteAudio.loop = true; // som curto repete até o tempo escolhido
          fonteAudio.connect(ganho);
          ganho.connect(destino);
          // fade-out de 1s no fim
          const durSeg = Math.min(60, Math.max(1, duracaoVideoFoto));
          ganho.gain.setValueAtTime(1, audioCtx.currentTime + Math.max(0, durSeg - 1));
          ganho.gain.linearRampToValueAtTime(0, audioCtx.currentTime + durSeg);
          destino.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
        } catch {
          audioCtx = null;
          fonteAudio = null;
        }
      }

      const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
        .find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || '';
      const ext = mime.includes('mp4') ? 'mp4' : 'webm';
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 5_000_000 } : undefined);
      const pedacos: Blob[] = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) pedacos.push(e.data); };
      const terminado = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });

      const duracaoMs = Math.min(60, Math.max(1, duracaoVideoFoto)) * 1000;
      recorder.start(250);
      fonteAudio?.start();
      const inicio = performance.now();
      await new Promise<void>((resolve) => {
        const tick = () => {
          const decorrido = performance.now() - inicio;
          desenhar(decorrido / 1000);
          setProgressoVideoFoto(Math.min(100, Math.round((decorrido / duracaoMs) * 100)));
          if (decorrido >= duracaoMs) resolve();
          else requestAnimationFrame(tick);
        };
        tick();
      });
      try { fonteAudio?.stop(); } catch {}
      recorder.stop();
      await terminado;
      if (audioCtx) audioCtx.close().catch(() => {});

      const blob = new Blob(pedacos, { type: mime || 'video/webm' });
      setVideoFotoExt(ext as 'mp4' | 'webm');
      baixarVideoFotoPronto(blob, ext);
      setProgressoVideoFoto(100);
      dispararHumor('festa', somVideoFoto && fonteAudio ? 'Vídeo montado com som! 🎬🎵' : 'Vídeo montado! 🎬', 4000);
    } catch (err: any) {
      setErroVideoFoto(err?.message || 'Não consegui montar o vídeo neste navegador.');
      dispararHumor('triste', 'Ops… não consegui montar o vídeo 😢', 4000);
    } finally {
      setConstruindoVideo(false);
    }
  };

  // Caminho principal: WebCodecs + Mediabunny (sucessora do mp4-muxer),
  // MP4 H.264+AAC nativo e rápido (não é tempo real). mp4-muxer entra por
  // import dinâmico só no clique (~156 KB), não incha a home. Formato
  // 9:16 com fundo desfocado da própria foto, dimensões pares, teto 60s,
  // áudio cortado na duração com fade-out de 1s e limitado à música.
  // Sem WebCodecs/suporte, cai pro MediaRecorder acima.
  // Camada 2: ffmpeg.wasm single-thread, motor so baixa neste clique
  // (depois fica em cache). MP4 H.264+AAC garantido pra aparelho sem
  // WebCodecs/AAC. Retorna false se falhar, pra cair no MediaRecorder.
  const construirVideoFotoFfmpeg = async (): Promise<boolean> => {
    if (!media || !fotoAtual) return false;
    setConstruindoVideo(true);
    setErroVideoFoto(null);
    setVideoFotoUrl(null);
    setProgressoVideoFoto(0);
    dispararHumor('pensando', 'Montando seu vídeo das fotos… 🎬');
    try {
      const fotos = await Promise.all(fotosPublicacao.map(async (src) => {
        const r = await fetch(src);
        if (!r.ok) throw new Error('foto');
        return r.blob();
      }));
      let audio: Blob | null = null;
      if (somVideoFoto) {
        const r = await fetch(somVideoFoto);
        if (!r.ok) throw new Error('audio'); // nunca mudo fingindo musica
        audio = await r.blob();
      }
      const { montarFotoFfmpeg } = await import('./motores/download-pega-tudo/montarFotoFfmpeg');
      const blob = await montarFotoFfmpeg({
        fotos,
        audio,
        duracaoSeg: Math.max(1, Math.min(60, duracaoVideoFoto)),
        largura: tierAparelho === 'fraco' ? 540 : 720,
        altura: tierAparelho === 'fraco' ? 960 : 1280,
        fps: tierAparelho === 'fraco' ? 15 : tierAparelho === 'medio' ? 24 : 30,
        aoProgresso: (pct, etapa) => {
          if (etapa === 'baixando-motor') dispararHumor('pensando', 'Baixando o motor de montagem (só na primeira vez)… 🎬');
          else setProgressoVideoFoto(pct);
        },
      });
      setVideoFotoExt('mp4');
      baixarVideoFotoPronto(blob, 'mp4');
      setProgressoVideoFoto(100);
      dispararHumor('festa', audio ? 'Vídeo montado com som! 🎬🎵' : 'Vídeo montado! 🎬', 4000);
      return true;
    } catch {
      return false;
    } finally {
      setConstruindoVideo(false);
    }
  };

  const construirVideoFoto = async () => {
    if (!media || !fotoAtual || construindoVideo) return;
    const W = window as any;
    if (!W.VideoEncoder || !W.VideoFrame) {
      if (!(await construirVideoFotoFfmpeg())) await construirVideoFotoMediaRecorder();
      return;
    }
    setConstruindoVideo(true);
    setErroVideoFoto(null);
    setVideoFotoUrl(null);
    setProgressoVideoFoto(0);
    dispararHumor('pensando', 'Montando seu vídeo das fotos… 🎬');
    try {
      // Todas as fotos via proxy do site (sem CORS), como ImageBitmap
      const bitmaps = await Promise.all(fotosPublicacao.map(async (src) => {
        const r = await fetch(src);
        if (!r.ok) throw new Error('Não consegui carregar uma foto pra montar o vídeo.');
        return createImageBitmap(await r.blob());
      }));

      // Som escolhido (enviado pela pessoa ou música da publicação),
      // decodificado pra cortar/repetir/fade
      let audioBuf: AudioBuffer | null = null;
      if (somVideoFoto) {
        try {
          const resp = await fetch(somVideoFoto);
          if (resp.ok) {
            const actx = new (window.AudioContext || (window as any).webkitAudioContext)();
            audioBuf = await actx.decodeAudioData(await resp.arrayBuffer());
            actx.close().catch(() => {});
          }
        } catch { audioBuf = null; }
      }

      const duracaoSeg = Math.max(1, Math.min(60, duracaoVideoFoto)); // som curto repete em loop

      // 9:16, fundo desfocado + foto inteira no meio; cai pra 540x960 se preciso
      const desenharQuadro = (largura: number, altura: number, bitmap: ImageBitmap) => {
        const canvas = document.createElement('canvas');
        canvas.width = largura;
        canvas.height = altura;
        desenharFoto9x16(canvas.getContext('2d')!, bitmap, largura, altura);
        return canvas;
      };

      const fpsTier = tierAparelho === 'fraco' ? 15 : tierAparelho === 'medio' ? 24 : 30;
      const tamanhos = tierAparelho === 'fraco' ? [[540, 960], [360, 640]] as const : [[720, 1280], [540, 960]] as const;
      let largura: number = tamanhos[0][0];
      let altura: number = tamanhos[0][1];
      let configVideo: any = null;
      for (const [w, h] of tamanhos) {
        for (const codec of ['avc1.640028', 'avc1.4D4028', 'avc1.42001f']) {
          const cfg = { codec, width: w, height: h, bitrate: w >= 720 ? 4_000_000 : 2_000_000, framerate: fpsTier };
          try {
            const suporte = await W.VideoEncoder.isConfigSupported(cfg);
            if (suporte?.supported) { largura = w; altura = h; configVideo = cfg; break; }
          } catch {}
        }
        if (configVideo) break;
      }
      if (!configVideo) throw new Error('sem-webcodecs');

      // AAC nativo falta em alguns navegadores (Firefox): registra o
      // encoder AAC extra (WASM pequeno, so no clique) antes de desistir.
      const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, canEncodeAudio } = await import('mediabunny');
      if (audioBuf && !(await canEncodeAudio('aac').catch(() => false))) {
        const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
        registerAacEncoder();
        if (!(await canEncodeAudio('aac').catch(() => false))) audioBuf = null;
      }
      // Som escolhido mas nao decodificou/AAC indisponivel: nunca
      // entregar mudo fingindo que tem musica. Proxima camada tenta.
      if (somVideoFoto && !audioBuf) throw new Error('audio-sem-suporte');
      const output = new Output({
        format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
        target: new BufferTarget(),
      });
      const canvas = document.createElement('canvas');
      canvas.width = largura;
      canvas.height = altura;
      const ctxQuadro = canvas.getContext('2d')!;
      const videoSource = new CanvasSource(canvas, {
        codec: 'avc',
        bitrate: largura >= 720 ? 4_000_000 : 2_000_000,
        keyFrameInterval: 2,
      });
      output.addVideoTrack(videoSource, { frameRate: fpsTier });
      let audioSource: any = null;
      if (audioBuf) {
        audioSource = new AudioBufferSource({ codec: 'aac', bitrate: 128_000 });
        output.addAudioTrack(audioSource);
      }
      await output.start();
      const quadros = bitmaps.map((b) => desenharQuadro(largura, altura, b));
      const fps = fpsTier;
      const totalFrames = Math.round(duracaoSeg * fps);
      for (let i = 0; i < totalFrames; i++) {
        const { idx, alpha } = quadroSequencia(i / fps, duracaoSeg, quadros.length);
        ctxQuadro.globalAlpha = 1;
        ctxQuadro.drawImage(quadros[idx], 0, 0);
        if (alpha > 0 && quadros[idx + 1]) {
          ctxQuadro.globalAlpha = alpha;
          ctxQuadro.drawImage(quadros[idx + 1], 0, 0);
          ctxQuadro.globalAlpha = 1;
        }
        await videoSource.add(i / fps, 1 / fps);
        if (i % 15 === 0) setProgressoVideoFoto(Math.round((i / totalFrames) * (audioBuf ? 80 : 95)));
      }
      if (audioBuf && audioSource) {
        // Audio cortado/loop/fade na duracao exata do video
        const canais = Math.min(2, audioBuf.numberOfChannels);
        const totalAmostras = Math.floor(duracaoSeg * audioBuf.sampleRate);
        const fadeAmostras = Math.min(audioBuf.sampleRate, totalAmostras);
        const actx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const cortado = actx.createBuffer(canais, totalAmostras, audioBuf.sampleRate);
        for (let c = 0; c < canais; c++) {
          const origem = audioBuf.getChannelData(c);
          const destino = cortado.getChannelData(c);
          for (let i = 0; i < totalAmostras; i++) {
            const ganho = i > totalAmostras - fadeAmostras ? (totalAmostras - i) / fadeAmostras : 1;
            destino[i] = origem[i % audioBuf.length] * ganho;
          }
        }
        actx.close().catch(() => {});
        await audioSource.add(cortado);
      }
      await output.finalize();
      const blob = new Blob([(output.target as any).buffer], { type: 'video/mp4' });
      setVideoFotoExt('mp4');
      baixarVideoFotoPronto(blob, 'mp4');
      setProgressoVideoFoto(100);
      dispararHumor('festa', audioBuf ? 'Vídeo montado com som! 🎬🎵' : 'Vídeo montado! 🎬', 4000);
    } catch (err: any) {
      // Fallback honesto em camadas: ffmpeg.wasm, depois MediaRecorder
      setConstruindoVideo(false);
      if (!(await construirVideoFotoFfmpeg())) await construirVideoFotoMediaRecorder();
      return;
    } finally {
      setConstruindoVideo(false);
    }
  };

  // Best video & audio download targets with custom quality & volume params
  const bestVideoUrl = useMemo(() => {
    if (!media) return '';
    // Photo Mode do TikTok é fotos + música: não existe vídeo pra
    // baixar (a rota de slideshow não existe em produção).
    if (ehPhotoModeTikTok(media)) return '';
    // Melhor par vídeo+áudio: na qualidade automática/máxima, o download
    // vai pelo remux do servidor (melhor vídeo + faixa de áudio separada),
    // SEM depender de downloadVideoUrl já vir como /api/remux: se vier
    // proxy, urlDownloadPadrao monta o remux de directVideoUrl+audioUrl.
    // (Bug ao vivo 15/12/2026: o gate includes('/api/remux') falhava e o
    // fluxo caía nas qualities via /api/proxy, áudio de 50 kbps.)
    if (media.precisaMuxAudio && (selectedQuality === 'auto' || selectedQuality === 'max')) {
      const remux = urlDownloadPadrao(media);
      if (remux.includes('/api/remux')) return remux;
    }
    // Escolhe de verdade entre as qualities retornadas (antes o seletor só
    // anexava ?quality= que o proxy ignorava e baixava sempre a mesma URL).
    // auto/max = maior qualidade disponível (com áudio, garantido no servidor).
    const qs = qualidadesSemMarca(media.qualities);
    if (qs.length > 0) {
      const heightOf = (q: MediaQuality) => {
        const m = String(q.quality).match(/(\d{3,4})/);
        return m ? parseInt(m[1], 10) : 0;
      };
      const sorted = [...qs].sort((a, b) => heightOf(b) - heightOf(a) || (b.videoBitrateKbps || 0) - (a.videoBitrateKbps || 0));
      let chosen = sorted[0];
      if (selectedQuality !== 'auto' && selectedQuality !== 'max') {
        const target = parseInt(selectedQuality, 10);
        chosen = sorted.find((q) => heightOf(q) > 0 && heightOf(q) <= target) || sorted[sorted.length - 1];
      }
      // Com precisaMuxAudio, até a qualidade manual sai pelo remux do
      // servidor (vídeo escolhido + áudio melhor) — nunca proxy/direto.
      if (chosen) return urlDownloadQualidade(media, chosen);
    }
    return urlDownloadPadrao(media);
  }, [media, selectedQuality, selectedVolume]);

  // Estimativa antes do clique: ninguém entra num processo de
  // minutos sem saber. Recalcula quando a mídia muda.
  useEffect(() => {
    setRelatorioMelhoria(null);
    if (!media || media.mediaType === 'image' || media.mediaType === 'audio') return;
    let vivo = true;
    import('./motores/download-pega-tudo/capacidade').then(async ({ planejarDispositivo, formatarEstimativa }) => {
      const planoDisp = await planejarDispositivo(
        { largura: media.width, altura: media.height, duracaoSeg: media.duration, fps: media.fps }).catch(() => null);
      if (vivo && planoDisp) {
        setPlanoAparelho({ rotulo: planoDisp.rotulo, estimativa: formatarEstimativa(planoDisp.estimativaVideoSeg) });
      }
    }).catch(() => {});
    return () => { vivo = false; };
  }, [media?.id]);

  const lerRelatorioHeader = (resp: Response) => {
    const raw = resp.headers.get('X-DownHub-Enhance-Stats');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(decodeURIComponent(raw));
      return {
        motor: 'servidor' as const,
        modo: String(parsed.modo || modoMelhoria),
        resumoAntes: typeof parsed.resumoAntes === 'string' ? parsed.resumoAntes : undefined,
        nitidezAntes: typeof parsed.nitidezAntes === 'number' ? parsed.nitidezAntes : undefined,
        nitidezDepois: typeof parsed.nitidezDepois === 'number' ? parsed.nitidezDepois : undefined,
        ganhoNitidezPct: typeof parsed.ganhoNitidezPct === 'number' ? parsed.ganhoNitidezPct : undefined,
        larguraAntes: typeof parsed.larguraAntes === 'number' ? parsed.larguraAntes : undefined,
        alturaAntes: typeof parsed.alturaAntes === 'number' ? parsed.alturaAntes : undefined,
        larguraSaida: typeof parsed.larguraSaida === 'number' ? parsed.larguraSaida : undefined,
        alturaSaida: typeof parsed.alturaSaida === 'number' ? parsed.alturaSaida : undefined,
        etapas: Array.isArray(parsed.etapas) ? parsed.etapas : undefined,
      };
    } catch {
      return null;
    }
  };

  const dispararDownloadBlob = (blob: Blob, nomeBase: string, ext: string, sufixo = 'melhorado') => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(nomeBase || 'video').replace(/["\r\n/\\]/g, '_')}-${sufixo}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    registrarDownloadGlobal();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  // Saída menor que a fonte nunca é "melhorada": sem dimensão sondável
  // ou abaixo de 90% da largura/altura da fonte, a saída é rejeitada e
  // o fluxo cai pro próximo caminho/original rotulado.
  const sondarDimensoes = (blob: Blob) => new Promise<{ dur: number; w: number; h: number }>((resolve) => {
    const v = document.createElement('video');
    const u = URL.createObjectURL(blob);
    let feito = false;
    const fim = (r: { dur: number; w: number; h: number }) => {
      if (!feito) { feito = true; URL.revokeObjectURL(u); resolve(r); }
    };
    setTimeout(() => fim({ dur: 0, w: 0, h: 0 }), 5000);
    v.onloadedmetadata = () => fim({ dur: v.duration || 0, w: v.videoWidth || 0, h: v.videoHeight || 0 });
    v.onerror = () => fim({ dur: 0, w: 0, h: 0 });
    v.src = u;
  });
  const dimensoesOk = (sonda: { w: number; h: number }, largFonte: number, altFonte: number) =>
    sonda.w > 0 && sonda.h > 0
    && (!largFonte || sonda.w >= largFonte * 0.9)
    && (!altFonte || sonda.h >= altFonte * 0.9);
  const duracaoOk = (durSaida: number, durFonte: number) =>
    !durFonte || (durSaida > 0 && isFinite(durSaida)
      && Math.abs(durSaida - durFonte) <= Math.max(1, durFonte * 0.05));
  const melhorarArquivoLocal = async (file: File) => {
    if (melhorando) return;
    const controle = new AbortController();
    cancelarMelhoriaRef.current = controle;
    setMelhorando(8);
    setRelatorioMelhoria(null);
    setError(null);
    dispararHumor('pensando', `Analisando e melhorando "${file.name}"… ✨`);
    const baseNome = file.name.replace(/\.[^.]+$/, '') || 'video';
    try {
      const resp = await fetch(`/api/enhance?mode=${encodeURIComponent(modoMelhoria)}&upscale=auto&filename=${encodeURIComponent(baseNome + '-melhorado.mp4')}`, {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'video/mp4' },
        body: file,
        signal: controle.signal,
      });
      if (!resp.ok) {
        let msg = 'Não foi possível melhorar este vídeo no servidor.';
        try {
          const j = await resp.json();
          if (j?.error) msg = j.error;
        } catch {}
        throw new Error(msg);
      }
      setMelhorando(85);
      const stats = lerRelatorioHeader(resp);
      const blob = await resp.blob();
      if (blob.size < 1024) throw new Error('Vídeo melhorado saiu vazio.');
      const sondaArquivo = await sondarDimensoes(file);
      const sondaSaidaLocal = await sondarDimensoes(blob);
      if (!dimensoesOk(sondaSaidaLocal, sondaArquivo.w, sondaArquivo.h)
        || !duracaoOk(sondaSaidaLocal.dur, sondaArquivo.dur)) {
        throw new Error('O vídeo melhorado saiu menor que o original, então não baixei como melhorado. Seu arquivo original continua no aparelho.');
      }
      if (stats) setRelatorioMelhoria(stats);
      dispararDownloadBlob(blob, baseNome, 'mp4', modoMelhoria === 'desborrado' ? 'desborrado' : 'melhorado');
      const ganhoTxt = stats && typeof stats.ganhoNitidezPct === 'number' && stats.ganhoNitidezPct > 0
        ? ` (nitidez +${stats.ganhoNitidezPct}%)`
        : '';
      dispararHumor('festa', `Vídeo melhorado baixando${ganhoTxt}! ✨`, 5000);
    } catch (err: any) {
      if (controle.signal.aborted) {
        dispararHumor('triste', 'Melhoria cancelada.', 3000);
      } else {
        setError(String(err?.message || 'Erro ao melhorar o vídeo local.'));
        dispararHumor('triste', 'Não consegui melhorar esse arquivo 😢', 4000);
      }
    } finally {
      setMelhorando(0);
      cancelarMelhoriaRef.current = null;
    }
  };

  const baixarMelhorado = async () => {
    if (!media || !bestVideoUrl || melhorando) return;
    const controle = new AbortController();
    cancelarMelhoriaRef.current = controle;
    setMelhorando(2);
    setRelatorioMelhoria(null);
    import('./motores/download-pega-tudo/capacidade').then(async ({ planejarDispositivo, formatarEstimativa }) => {
      const planoDisp = await planejarDispositivo(
        { largura: media.width, altura: media.height, duracaoSeg: media.duration, fps: media.fps },
        controle.signal).catch(() => null);
      if (planoDisp && !controle.signal.aborted) {
        setPlanoAparelho({ rotulo: planoDisp.rotulo, estimativa: formatarEstimativa(planoDisp.estimativaVideoSeg) });
      }
    }).catch(() => {});
    dispararHumor('pensando', modoMelhoria === 'desborrado'
      ? 'Analisando desfoque e recuperando foco do vídeo… ✨'
      : 'Melhorando a qualidade do vídeo… ✨');
    const baixarBlob = (blob: Blob, ext: string, sufixo = 'melhorado') =>
      dispararDownloadBlob(blob, media.title || 'video', ext, sufixo);
    try {
      const qs = qualidadesSemMarca(media.qualities)
        .sort((a, b) => (parseInt(String(b.quality).match(/(\d{3,4})/)?.[1] || '0', 10))
          - (parseInt(String(a.quality).match(/(\d{3,4})/)?.[1] || '0', 10))
          || (b.videoBitrateKbps || 0) - (a.videoBitrateKbps || 0));
      const fontePrincipal = qs[0]?.proxyUrl || qs[0]?.url || bestVideoUrl;

      // 0) Núcleo FFmpeg no servidor (diagnostica desfoque real, aplica deblock +
      //    denoise + Lanczos + desborrado multi-escala + CAS e verifica antes/depois).
      const urlDiretaServidor = (qs[0]?.url && /^https?:\/\//i.test(qs[0].url))
        ? qs[0].url
        : (media.directVideoUrl && /^https?:\/\//i.test(media.directVideoUrl) ? media.directVideoUrl : '');
      if (urlDiretaServidor && !controle.signal.aborted) {
        try {
          setMelhorando(15);
          const respSrv = await fetch('/api/enhance', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: urlDiretaServidor,
              mode: modoMelhoria,
              upscale: 'auto',
              filename: `${(media.title || 'video').replace(/["\r\n/\\]/g, '_')}-melhorado.mp4`,
            }),
            signal: controle.signal,
          });
          if (respSrv.ok) {
            setMelhorando(90);
            const stats = lerRelatorioHeader(respSrv);
            const blobSrv = await respSrv.blob();
            const sondaSrv = await sondarDimensoes(blobSrv);
          if (blobSrv.size > 10_000
            && dimensoesOk(sondaSrv, media.width || stats?.larguraAntes || 0, media.height || stats?.alturaAntes || 0)
            && duracaoOk(sondaSrv.dur, media.duration || 0)) {
              if (stats) setRelatorioMelhoria(stats);
              baixarBlob(blobSrv, 'mp4', modoMelhoria === 'desborrado' ? 'desborrado' : 'melhorado');
              const ganhoTxt = stats && typeof stats.ganhoNitidezPct === 'number' && stats.ganhoNitidezPct > 0
                ? ` (nitidez +${stats.ganhoNitidezPct}%)`
                : '';
              dispararHumor('festa', `Vídeo melhorado baixando${ganhoTxt}! ✨`, 5000);
              return;
            }
          }
        } catch {
          if (controle.signal.aborted) {
            // Cancelou a melhoria: entrega o original, sem perda.
            registrarDownloadGlobal();
            dispararHumor('triste', 'Cancelado — baixando o original, sem perda 😢', 5000);
            window.location.href = bestVideoUrl;
            return;
          }
          // Cai pro pipeline local do navegador (WebCodecs / WebGL2)
        }
      }

      const [{ enhanceVideoQuality }, { planejarMelhoria }] = await Promise.all([
        import('./motores/download-pega-tudo/enhanceVideoQuality'), import('./motores/download-pega-tudo/melhorarQualidade')]);
      const planoBase = planejarMelhoria({
        width: media.width,
        height: media.height,
        fps: media.fps,
        videoKbps: media.videoBitrateKbps,
        codec: media.vcodec,
        modo: modoMelhoria,
      });
      const durVideo = media.duration || 0;
      const maiorLadoFonte = Math.max(media.width || 0, media.height || 0);
      const tetoEscala = durVideo > 45
        ? (maiorLadoFonte <= 1024 ? 1.25 : 1)
        : durVideo > 25 ? 1.25 : 1.5;
      const plano = { ...planoBase, escala: Math.min(planoBase.escala, tetoEscala) };
      const opcoes = {
        denoiseStrength: plano.denoise,
        deblockStrength: plano.deblock,
        sharpenStrength: plano.sharpen,
        deblurStrength: plano.deblur,
        debandStrength: plano.deband,
        microContrast: plano.micro,
        upscaleFactor: plano.escala,
        clarityStrength: plano.clarity,
        onProgress: (p: any) => setMelhorando(Math.min(99, Math.max(1, Math.round((p.progress || 0) * 100)))),
        signal: controle.signal,
      };
      const resp = await fetch(fontePrincipal);
      if (!resp.ok) throw new Error('download falhou');
      const original = await resp.blob();

      const alturaSaida = Math.round((media.height || 720) * plano.escala);
      const pisoKbps = Math.max(
        (media.videoBitrateKbps || 0) * 1.15,
        alturaSaida >= 1080 ? 2200 : alturaSaida >= 720 ? 1400 : 900);
      const sondarBlob = (blob: Blob) => new Promise<{dur:number;w:number;h:number}>((resolve) => {
        const v = document.createElement('video');
        const u = URL.createObjectURL(blob);
        let feito = false;
        const fim = (r:{dur:number;w:number;h:number}) => { if (!feito) { feito = true; URL.revokeObjectURL(u); resolve(r); } };
        setTimeout(() => fim({dur:0,w:0,h:0}), 5000);
        v.onloadedmetadata = () => fim({dur:v.duration||0, w:v.videoWidth||0, h:v.videoHeight||0});
        v.onerror = () => fim({dur:0,w:0,h:0});
        v.src = u;
      });
      const sondaFonte = await sondarBlob(original);
      const durFonteReal = sondaFonte.dur > 0 && isFinite(sondaFonte.dur) ? sondaFonte.dur : (media.duration || 0);
      const validarBitrate = async (blob: Blob): Promise<boolean> => {
        const sonda = await sondarBlob(blob);
        if (!sonda.dur || !isFinite(sonda.dur) || sonda.dur <= 0) return false;
        if (!dimensoesOk(sonda, sondaFonte.w || media.width || 0, sondaFonte.h || media.height || 0)) return false;
        if (durFonteReal > 0 && Math.abs(sonda.dur - durFonteReal) > Math.max(1, durFonteReal * 0.05)) return false;
        const kbpsReal = (blob.size * 8) / sonda.dur / 1000;
        return kbpsReal >= pisoKbps;
      };

      // Correção de bug: server.ts sempre cria proxyAudioUrl mesmo em vídeo mudo;
      // só exige trilha de áudio quando hasAudio não for explicitamente false.
      const temAudioReal = media.hasAudio === true
        || (media.hasAudio === undefined && Boolean(media.precisaMuxAudio || media.audioUrl));

      let blobFinal: Blob | null = null;
      let extFinal = 'mp4';

      // 1) WebCodecs frame a frame com desborrado multi-escala
      const hevcLongo = /hvc|hev/i.test(media.vcodec || '') && durVideo > 30;
      if (!hevcLongo) {
        const r1 = await enhanceVideoQuality(original, opcoes).catch(() => null);
        if (r1?.enhanced && await validarBitrate(r1.blob)) {
          blobFinal = r1.blob;
          setRelatorioMelhoria({
            motor: 'navegador',
            modo: modoMelhoria,
            larguraAntes: r1.stats.inputWidth,
            alturaAntes: r1.stats.inputHeight,
            larguraSaida: r1.stats.outputWidth,
            alturaSaida: r1.stats.outputHeight,
            etapas: ['WebCodecs', 'Deblock', 'Lanczos-2', 'Deblur + CAS'],
          });
        }
      }

      // 2) Fallback: player do aparelho + WebGL2 com desborrado
      if (!blobFinal && !controle.signal.aborted) {
        try {
          const { melhorarViaElementoVideo } = await import('./motores/download-pega-tudo/melhorarViaVideo');
          const r2 = await melhorarViaElementoVideo(original, {
            denoise: plano.denoise,
            deblock: plano.deblock,
            sharpen: plano.sharpen,
            deblur: plano.deblur,
            deband: plano.deband,
            micro: plano.micro,
            escala: plano.escala,
            temporal: plano.temporal,
            clarity: plano.clarity,
            fps: media.fps,
            temAudio: temAudioReal,
            audioSeparado: Boolean(media.precisaMuxAudio && (media.proxyAudioUrl || media.audioUrl)),
            onProgress: (pct) => setMelhorando(Math.min(99, Math.max(1, pct))),
            signal: controle.signal,
          });
          if (await validarBitrate(r2.blob)) {
            blobFinal = r2.blob;
            extFinal = r2.ext;
            setRelatorioMelhoria({
              motor: 'navegador',
              modo: modoMelhoria,
              etapas: ['WebGL2', 'Deblock', 'Deblur + CAS'],
            });
          }
        } catch { /* próximo caminho */ }
      }

      // 3) Candidato menor em H.264 ampliado + desborrado
      if (!blobFinal && qs.length > 1 && !controle.signal.aborted) {
        try {
          const menor = qs[qs.length - 1];
          const alturaMenor = parseInt(String(menor.quality).match(/(\d{3,4})/)?.[1] || '0', 10);
          const respMenor = await fetch(menor.proxyUrl || menor.url || '');
          if (respMenor.ok) {
            const fator = media.height && alturaMenor
              ? Math.min(2, Math.max(1, media.height / alturaMenor)) : 1.5;
            const r3 = await enhanceVideoQuality(await respMenor.blob(), { ...opcoes, upscaleFactor: fator });
            if (r3.enhanced && await validarBitrate(r3.blob)) blobFinal = r3.blob;
          }
        } catch { /* original abaixo */ }
      }

      if (!blobFinal) {
        baixarBlob(original, 'mp4', 'original');
        dispararHumor('triste', controle.signal.aborted
          ? 'Cancelado — baixando o original, sem perda 😢'
          : 'Não deu pra melhorar neste navegador — baixando o original, sem melhoria 😢', 5000);
        return;
      }

      if (media.precisaMuxAudio && extFinal === 'mp4') {
        try {
          const audioFonte = media.proxyAudioUrl || media.audioUrl || '';
          if (audioFonte) {
            const { remuxarComAudioMelhor } = await import('./motores/download-pega-tudo/remuxAudio');
            const urlTmp = URL.createObjectURL(blobFinal);
            try {
              const remontado = await Promise.race([
                remuxarComAudioMelhor(urlTmp, audioFonte),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error('remux timeout')), 20000)),
              ]);
              const sondaRemux = await sondarBlob(remontado);
              if (sondaRemux.dur > 0 && durFonteReal > 0
                  && Math.abs(sondaRemux.dur - durFonteReal) <= Math.max(1, durFonteReal * 0.05)
              && dimensoesOk(sondaRemux, sondaFonte.w || media.width || 0, sondaFonte.h || media.height || 0)) {
                blobFinal = remontado;
              }
            }
            finally { URL.revokeObjectURL(urlTmp); }
          }
        } catch { /* fica o áudio embutido do melhorado */ }
      }
      baixarBlob(blobFinal, extFinal);
      dispararHumor('festa', 'Vídeo melhorado baixando! ✨', 4000);
    } catch {
      registrarDownloadGlobal();
      window.location.href = bestVideoUrl;
    } finally { setMelhorando(0); cancelarMelhoriaRef.current = null; }
  };

  // Foto/capa em qualidade máxima: roda no aparelho, sob demanda,
  // com progresso e cancelamento. Falhou = filtro forte, sempre baixa.
  const baixarFotoMaxima = async () => {
    if (!media || !fotoAtual || fotoMaximaPct) return;
    const controle = new AbortController();
    cancelarFotoRef.current = controle;
    setFotoMaximaPct(1);
    dispararHumor('pensando', 'Melhorando a foto em qualidade máxima… ✨');
    try {
      const resp = await fetch(fotoAtual, { signal: controle.signal });
      if (!resp.ok) throw new Error('foto não baixou');
      const original = await resp.blob();
      const { melhorarFotoMaxima } = await import('./motores/download-pega-tudo/melhorarFotoMaxima');
      const r = await melhorarFotoMaxima(original, {
        signal: controle.signal,
        onProgress: (pct) => setFotoMaximaPct(Math.min(99, Math.max(1, pct))),
      });
      const url = URL.createObjectURL(r.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(media.title || 'foto').replace(/["\r\n/\\]/g, '_')}-qualidade-maxima.jpg`;
      document.body.appendChild(a); a.click(); a.remove();
      registrarDownloadGlobal();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      dispararHumor('festa', r.modo === 'maxima' ? 'Foto em qualidade máxima baixando! ✨' : 'Foto melhorada baixando! ✨', 4000);
    } catch {
      if (!controle.signal.aborted) { registrarDownloadGlobal(); window.location.href = fotoAtual; } // nunca impedir de baixar
      else dispararHumor('triste', 'Cancelado — a foto original continua aí 😢', 4000);
    } finally { setFotoMaximaPct(0); cancelarFotoRef.current = null; }
  };

  const bestAudioUrl = useMemo(() => {
    if (!media) return '';
    const base = media.downloadAudioUrl || media.proxyAudioUrl || media.audioUrl || '';
    if (!base) return '';
    const hasQuery = base.includes('?');
    const separator = hasQuery ? '&' : '?';
    return `${base}${separator}volume=${selectedVolume}`;
  }, [media, selectedVolume]);

  // Melhor par vídeo+áudio: quando o servidor sinaliza que a faixa
  // separada é bem melhor que o AAC embutido (ex.: 128 vs 50 kbps),
  // remontamos o MP4 no navegador no clique de baixar. Sem UI nova e
  // com fallback pro download direto se qualquer etapa falhar.
  const baixarVideo = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    // Melhoria automática: em Automática/Máxima o clique de baixar já
    // melhora sozinho (sem botão separado). Se a melhoria falhar ou a
    // pessoa cancelar, cai pro original rotulado — nunca bloqueia.
    // Qualidade específica escolhida (720p etc.) baixa o original
    // daquela qualidade, sem espera de processamento.
    // Melhoria desligada no menu: pula a melhoria de vídeo e cai no
    // caminho do original abaixo — que, com precisaMuxAudio, remonta
    // com a melhor faixa de áudio. Áudio é sempre o melhor.
    if (melhoriaAutomatica && media && bestVideoUrl && !ehSlideshowFotos(media)
      && (selectedQuality === 'auto' || selectedQuality === 'max')) {
      e.preventDefault();
      if (melhorando) { cancelarMelhoriaRef.current?.abort(); return; }
      void baixarMelhorado();
      return;
    }
    if (!media?.precisaMuxAudio || ehSlideshowFotos(media) || remontandoAudio) {
      dispararHumor('festa', 'Baixando seu vídeo MP4! 🎉', 3500);
      return;
    }
    // Remonta no navegador (vídeo copiado + áudio AAC 128 kbps) em vez
    // de baixar o remux do servidor: lá a faixa separada entra como MP3
    // dentro do MP4, e MP3-em-MP4 trava na galeria do Android (medido
    // 28/12/2026, vt.tiktok.com/ZSt6RfnL5: HEVC 1080x1920 + MP3 128k
    // travando no Galaxy A17, que decodifica HEVC 4K por hardware).
    // Se a remontagem falhar, o fallback abaixo é o remux do servidor.
    e.preventDefault();
    const audioFonte = media.proxyAudioUrl || media.audioUrl || '';
    if (!bestVideoUrl || !audioFonte) return;
    setRemontandoAudio(true);
    dispararHumor('pensando', 'Preparando seu vídeo com o melhor som… 🎧');
    try {
      const { remuxarComAudioMelhor } = await import('./motores/download-pega-tudo/remuxAudio');
      const blob = await remuxarComAudioMelhor(bestVideoUrl, audioFonte);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(media.title || 'video').replace(/["\r\n/\\]/g, '_')}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      dispararHumor('festa', 'Baixando seu vídeo MP4! 🎉', 3500);
    } catch {
      // Fallback honesto: baixa o arquivo direto, nunca bloqueia.
      const a = document.createElement('a');
      a.href = bestVideoUrl;
      a.download = `${(media.title || 'video').replace(/["\r\n/\\]/g, '_')}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      dispararHumor('festa', 'Baixando seu vídeo MP4! 🎉', 3500);
    } finally {
      setRemontandoAudio(false);
    }
  };

  // Max original available resolution
  const maxAvailableHeight = useMemo(() => {
    if (!media) return 0;
    if (media.height && media.height > 0) return media.height;
    if (videoDims?.height && videoDims.height > 0) return videoDims.height;
    if (media.qualities && media.qualities.length > 0) {
      for (const q of media.qualities) {
        const m = q.quality.match(/(\d{3,4})p?/);
        if (m) return parseInt(m[1], 10);
      }
    }
    return 0; // desconhecida: nunca inventar 1080p
  }, [media, videoDims]);

  // Pre-download Info Card computed specs
  const downloadSpecs = useMemo(() => {
    if (!media) return null;

    let resLabel = 'Original';
    let height = maxAvailableHeight;

    if (selectedQuality === 'auto') {
      resLabel = height ? `${height}p (Melhor Automática)` : 'Original (resolução do arquivo)';
    } else if (selectedQuality === 'max') {
      resLabel = height ? `${height}p (Resolução Máxima Original)` : 'Original (resolução do arquivo)';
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

    const sizeEstimate = media.filesizeText || 'tamanho medido no download';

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

  // Player sempre na proporção real do vídeo: vertical fica alto e
  // estreito no centro, horizontal ocupa a largura, quadrado fica
  // quadrado — nunca quadro largo com faixas pretas dos lados.
  // A largura é limitada pela altura máxima pra caber na tela.
  const ratioConteudo = aspectRatio && recorteConteudo
    ? aspectRatio * recorteConteudo.w / recorteConteudo.h
    : aspectRatio;
  const playerStyle = useMemo(() => {
    const ratio = ratioConteudo && ratioConteudo > 0 ? ratioConteudo : 16 / 9;
    const alturaMax = 'min(68dvh, 640px)';
    return {
      width: `min(100%, calc(${alturaMax} * ${ratio}))`,
      aspectRatio: `${ratio}`,
      margin: '0 auto',
    };
  }, [ratioConteudo]);

  return (
    <div className={`min-h-screen text-[var(--ink)] flex flex-col justify-between selection:bg-[var(--lilac)] selection:text-[#10201b] ${noiteMadrugada ? 'madrugada-noite' : ''}`}>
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

                {/* MELHORIA AUTOMÁTICA: liga/desliga a melhoria de vídeo.
                    O áudio é sempre o melhor, ligado ou desligado. */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={melhoriaAutomatica}
                  onClick={alternarMelhoriaAutomatica}
                  className="menu-linha"
                >
                  <Sparkles className="w-4 h-4 text-[var(--peach)]" />
                  <span className="flex-1 text-left">
                    Melhoria automática
                    <span className="block text-xs font-normal text-[var(--muted)]">
                      {melhoriaAutomatica ? 'Melhora o vídeo ao baixar' : 'Baixa o original, sem melhorar'}
                      {' • áudio sempre o melhor'}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`relative flex-none w-11 h-6 rounded-full transition-colors ${melhoriaAutomatica ? 'bg-[var(--lilac)]' : 'bg-white/15'}`}
                  >
                    <span
                      className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${melhoriaAutomatica ? 'left-[22px]' : 'left-0.5'}`}
                    />
                  </span>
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
                      title={`YouTube indisponível no momento — toque para ver o aviso do ${NOME_URSO}`}
                    >
                      YouTube — indisponível 🐻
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

                {/* MELHORAR VÍDEO DO APARELHO (NÚCLEO DE RESTAURAÇÃO) */}
                <button
                  type="button"
                  onClick={() => {
                    setMenuAberto(false);
                    arquivoLocalMelhorarRef.current?.click();
                  }}
                  className="menu-linha"
                >
                  <Sparkles className="w-4 h-4 text-[var(--peach)]" />
                  <span className="flex-1 text-left">Melhorar / desborrar vídeo do aparelho</span>
                  <ArrowRight className="w-4 h-4 text-[var(--muted)]" />
                </button>
                <input
                  ref={arquivoLocalMelhorarRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) melhorarArquivoLocal(f);
                  }}
                />

                {/* INSTALAR O APP */}
                <div className="menu-secao">
                  <div className="flex items-center gap-3">
                    <img src="/icons/bear.svg" alt={`${NOME_URSO}, urso mascote do DownHub`} className="w-12 h-12 flex-none rounded-2xl" />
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
        <div className={`palco ${festaMesversario ? 'palco-festa' : ''}`}>
          {festaMesversario && <CenarioFesta />}
          <button
            type="button"
            onClick={handleUrsoClick}
            className="urso-botao"
            aria-label={`Falar com o ${NOME_URSO}`}
            title={`Toque no ${NOME_URSO} para fazer carinho!`}
          >
            {teddy === 'acordado' ? (
              <UrsoMascote humor={festaMesversario && humor === 'sono' ? 'normal' : humor} formato={formato} historyOpen={historyOpen} periodo={periodo} mesversario={festaMesversario} />
            ) : (
              <span className="teddy-palco">
                <Suspense fallback={<UrsoMascote humor="sono" formato="mp4" historyOpen={false} periodo="madrugada" />}>
                  <MadrugadaScene
                    mood="normal"
                    hasHeadphones={false}
                    hasGlasses={false}
                    speech={null}
                    soundEnabled={false}
                    wakeTriggerId={teddyWakeId}
                    sleepTriggerId={0}
                    onWakeComplete={teddyAcordou}
                    onWakeNow={acordarTeddy}
                    onSleepNow={() => {}}
                    onHeadClick={acordarTeddy}
                    onBellyClick={acordarTeddy}
                    showControls={false}
                  />
                </Suspense>
              </span>
            )}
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
            <img src="/icons/bear.svg" alt={`${NOME_URSO}, urso mascote do DownHub`} className="yt-aviso-urso" />
            <div className="flex-1">
              <p className="font-bold text-[var(--ink)] text-sm leading-snug">
                Oi, sou eu, o urso do DownHub! 🐻
              </p>
              <p className="text-sm text-[var(--muted)] leading-relaxed mt-1">
                O <b className="text-[var(--ink)]">YouTube tá indisponível no momento</b> —
                o antibot dele barra nossos downloads de forma intermitente, sem culpa do seu link.
                Se tentar mesmo assim, pode cair só no <b className="text-[var(--ink)]">player e na capa</b>.
                <b className="text-[var(--ink)]"> TikTok</b> e <b className="text-[var(--ink)]">Instagram</b> eu baixo pra você. 💚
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
                  Entendi 🐻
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
            className="resultado-card mt-7 border rounded-[26px] overflow-hidden animate-entrance"
          >
            {/* ADAPTIVE IN-SITE VIDEO PLAYER */}
            <div className="resultado-player relative flex items-center justify-center overflow-hidden">
              <div
                className="player-adaptive relative w-full"
                style={playerStyle}
              >
                {ehFoto && fotoAtual ? (
                  // Post de foto: foto grande no site (+ música se veio)
                  <div className="relative w-full h-full flex items-center justify-center bg-black">
                    <img
                      src={fotoAtual}
                      alt={media.title}
                      className="w-full h-full object-contain"
                      onLoad={(e) => {
                        const el = e.currentTarget;
                        if (el.naturalWidth && el.naturalHeight) {
                          setVideoDims({ width: el.naturalWidth, height: el.naturalHeight });
                          setAspectRatio(el.naturalWidth / el.naturalHeight);
                        }
                      }}
                    />
                    {fotosPublicacao.length > 1 && (
                      <>
                        <button
                          type="button"
                          aria-label="Foto anterior"
                          onClick={() => { setFotoIndice((i) => (i - 1 + fotosPublicacao.length) % fotosPublicacao.length); setVideoFotoUrl(null); }}
                          className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 text-white grid place-items-center cursor-pointer"
                        >‹</button>
                        <button
                          type="button"
                          aria-label="Próxima foto"
                          onClick={() => { setFotoIndice((i) => (i + 1) % fotosPublicacao.length); setVideoFotoUrl(null); }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 text-white grid place-items-center cursor-pointer"
                        >›</button>
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/60 text-white text-[11px] font-mono">
                          {Math.min(fotoIndice, fotosPublicacao.length - 1) + 1}/{fotosPublicacao.length}
                        </span>
                      </>
                    )}
                  </div>
                ) : media.botChallenge || (media.embedUrl && !media.directVideoUrl) ? (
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
                      onLoadedData={(e) => detectarBarras(e.currentTarget)}
                      onCanPlay={(e) => detectarBarras(e.currentTarget)}
                      onSeeked={(e) => detectarBarras(e.currentTarget)}
                      onPlay={() => setIsPlaying(true)}
                      onPause={() => setIsPlaying(false)}
                      onTimeUpdate={() => {
                        if (videoRef.current) {
                          setCurrentTime(videoRef.current.currentTime);
                          detectarBarras(videoRef.current);
                        }
                      }}
                      onEnded={() => setIsPlaying(false)}
                      playsInline
                      preload="metadata" muted={isMuted} className="object-contain cursor-pointer"
                      style={recorteConteudo ? {
                        position: 'absolute',
                        width: `${100 / recorteConteudo.w}%`,
                        height: `${100 / recorteConteudo.h}%`,
                        left: `${-100 * recorteConteudo.x / recorteConteudo.w}%`,
                        top: `${-100 * recorteConteudo.y / recorteConteudo.h}%`,
                        maxWidth: 'none',
                      } : { width: '100%', height: '100%' }}
                      onClick={handleVideoTap} onVolumeChange={(e) => setIsMuted(e.currentTarget.muted)}
                    />

                    {/* Quick overlay play/pause button when paused */}
                    {!isPlaying && (
                      <button
                        onClick={handleVideoTap}
                        className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white grid place-items-center cursor-pointer hover:scale-105 active:scale-95 transition-transform"
                        aria-label="Reproduzir vídeo"
                      >
                        <Play className="w-8 h-8 fill-current ml-1" />
                      </button>
                    )}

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
            {ehFoto ? (
              <div className="px-5 pt-4 pb-1">
                <p className="text-sm font-semibold truncate">
                  {media.somenteCapa ? 'Só a capa disponível' : `Foto${musicaPublicacao ? ' com música' : ''} do ${media.platformLabel}`}
                  {media.author ? <span className="text-[var(--muted)] font-normal"> • {media.author}</span> : null}
                </p>
                {media.somenteCapa && media.title && !/só capa/i.test(media.title) && <p className="text-xs text-[var(--muted)] mt-0.5 truncate">{media.title}</p>}
                {media.musica && <p className="text-xs text-[var(--muted)] mt-0.5 truncate">🎵 {media.musica}</p>}
                {media.somenteCapa && media.note && <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">{media.note}</p>}
              </div>
            ) : (
            <div className="px-5 pt-4 pb-4">
              {(
              <div className="flex items-center gap-2 flex-wrap mb-2.5">
                <span className="res-badge px-3 py-1 rounded-full text-xs font-bold">
                  {media.platformLabel}
                </span>

                {media.mediaType === 'image' && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--peach)] text-[#1c1815] flex items-center gap-1">
                    <span>🖼️</span>
                    <span>Foto{musicaPublicacao ? ' com música' : ''}</span>
                  </span>
                )}
                {media.mediaType === 'audio' && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--peach)] text-[#1c1815] flex items-center gap-1">
                    <Music className="w-3 h-3" />
                    <span>Áudio{media.audioBitrateKbps ? ` • ${media.audioBitrateKbps} kbps` : ''}</span>
                  </span>
                )}

                {ehPhotoMode && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--peach)] text-[#1c1815] flex items-center gap-1">
                    <span>✨</span>
                    <span>Photo Mode ({media.photoCount} fotos{media.audioUrl ? ' + música' : ''})</span>
                  </span>
                )}
                {(videosDoCarrossel.length > 0 || fotosDoCarrossel.length > 0) && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--peach)] text-[#1c1815] flex items-center gap-1">
                    <span>🖼️</span>
                    <span>{videosDoCarrossel.length} vídeo{videosDoCarrossel.length !== 1 ? 's' : ''} + {fotosDoCarrossel.length} foto{fotosDoCarrossel.length !== 1 ? 's' : ''}</span>
                  </span>
                )}

                {ratioConteudo && (
                  <span className="px-2 py-0.5 res-badge-suave px-3 py-1 rounded-full text-xs font-mono">
                    {ratioConteudo < 0.8 ? 'Vertical' : (ratioConteudo <= 1.2 ? 'Quadrado' : 'Horizontal')}
                  </span>
                )}

                {media.duration > 0 && (
                  <span className="px-2 py-0.5 res-badge-suave px-3 py-1 rounded-full text-xs flex items-center gap-1.5 font-mono">
                    <Clock className="w-3 h-3" />
                    {formatTime(media.duration)}
                  </span>
                )}
              </div>
              )}

              <h2 className="text-lg font-bold leading-snug tracking-tight text-balance">
                {media.title}
              </h2>

              <p className="text-sm text-[var(--muted)] mt-1">
                {[media.platformLabel, media.author].filter(Boolean).join(' • ')}
              </p>
              {media.musica && <p className="text-xs text-[var(--muted)] mt-0.5 truncate">🎵 {media.musica}</p>}

              {media.note && (
                <div className="mt-3 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-[var(--muted)] leading-relaxed flex items-start gap-2">
                  <span className="text-[var(--lilac)] text-sm">ℹ️</span>
                  <span>{media.note}</span>
                </div>
              )}
            </div>
            )}

            {/* ============================================================
               QUALITY & VOLUME & PHOTO DURATION SELECTORS
               ============================================================ */}
            {!media.botChallenge && media.mediaType !== 'image' && media.mediaType !== 'audio' && (
              <div className="res-qualidade">
                <div className="flex items-center justify-between gap-3 pr-5 mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> Qualidade do vídeo
                  </span>
                  {maxAvailableHeight > 0 && (
                    <span className="text-xs text-[var(--muted)]">Original: <b className="text-[var(--ink)]">{maxAvailableHeight}p</b></span>
                  )}
                </div>
                <div className="res-qualidade-fileira">
                  {[
                    { key: 'auto', label: 'Automática', desc: 'Melhor real', minH: 0 },
                    { key: 'max', label: 'Máxima', desc: maxAvailableHeight ? `${maxAvailableHeight}p Nativa` : 'Original', minH: 0 },
                    { key: '1080p', label: '1080p', desc: 'Full HD', minH: 1080 },
                    { key: '720p', label: '720p', desc: 'Boa HD', minH: 720 },
                    { key: '480p', label: '480p', desc: 'Média SD', minH: 480 },
                    { key: '360p', label: '360p', desc: 'Econômica', minH: 360 }
                  ]
                    .filter((opt) => opt.minH === 0 || maxAvailableHeight >= opt.minH)
                    .map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setSelectedQuality(opt.key as any)}
                        className={`res-chip ${selectedQuality === opt.key ? 'sel' : ''}`}
                        aria-pressed={selectedQuality === opt.key}
                      >
                        <b>{opt.label}</b>
                        <small>{opt.desc}</small>
                      </button>
                    ))}
                </div>
              </div>
            )}


            {/* DOWNLOAD BUTTONS (BEST VIDEO & BEST AUDIO) */}
            <div className="p-5 pt-5 grid gap-3.5">
              {/* FOTO: baixar só a foto ou construir vídeo com a música */}
              {ehFoto && fotoAtual && (
                <div className="flex flex-col gap-2.5">
                  {!media.somenteCapa && (<details className="order-3 rounded-2xl border border-[var(--line)] bg-white/5 px-4 py-3">
                    <summary className="text-sm font-semibold cursor-pointer text-[var(--muted)]">Mais opções</summary>
                    <div className="grid gap-2.5 pt-3">
                  {musicaPublicacao ? (
                    <div className="grid gap-1.5">
                      <span className="text-xs font-bold text-[var(--peach)] flex items-center gap-1.5">
                        <Music className="w-3.5 h-3.5" /> {media.musicaTrechoPublico ? 'Música achada pelo nome — trecho pode não ser o exato do post' : 'Música da publicação'}{media.audioBitrateKbps && !media.musicaTrechoPublico ? ` • ${media.audioBitrateKbps} kbps` : ''}
                      </span>
                      <audio src={musicaPublicacao} controls loop className="w-full h-9" />
                      {/* A música baixa separada também (Photo Mode é
                          fotos + música; nenhum dos dois fica preso). */}
                      <a
                        href={musicaPublicacao}
                        download={`${(media.title || 'musica').replace(/["\r\n/\\]/g, '_')}.mp3`}
                        onClick={() => dispararHumor('festa', 'Baixando a música da publicação! 🎵', 3500)}
                        className="flex items-center justify-center gap-2 bg-white/10 hover:bg-white/15 border border-[var(--line)] text-[var(--ink)] p-3 rounded-2xl font-bold active:scale-[0.99]"
                      >
                        <Download className="w-4 h-4" />
                        Baixar a música{media.audioBitrateKbps ? ` (${media.audioBitrateKbps} kbps)` : ''}
                      </a>
                    </div>
                  ) : mostrarAvisoMusicaFoto(media) ? (
                    <p className="text-xs text-[var(--muted)] leading-relaxed">
                      A música da publicação não veio junto (a plataforma não entrega o áudio da foto sem login). As fotos baixam normalmente aqui embaixo.
                    </p>
                  ) : null}

                  {/* Som do aparelho: seletor de som do vídeo construído.
                      Só com criar-vídeo visível E vídeo de verdade —
                      em Photo Mode/post de fotos ele prometia um vídeo
                      que não existe pra baixar (ressalva de 20/12/2026). */}
                  {MOSTRAR_CRIAR_VIDEO && mostrarSomDoVideo(media) && (
                  <div className="grid gap-1.5">
                    <span className="text-xs font-bold text-[var(--peach)] flex items-center gap-1.5">
                      <Music className="w-3.5 h-3.5" /> Som do vídeo
                    </span>
                    {audioEnviado ? (
                      <div className="grid gap-1.5">
                        <span className="text-xs text-[var(--muted)] truncate">🎵 {audioEnviado.nome}</span>
                        <audio src={audioEnviado.url} controls loop className="w-full h-9" />
                        <div className="flex gap-1.5">
                          <label className="flex-1 text-center py-2 px-3 rounded-xl text-xs font-semibold border bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10 cursor-pointer">
                            Trocar áudio
                            <input
                              type="file"
                              accept="audio/*,.mp3,.m4a,.wav,.ogg"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                setAudioEnviado((ant) => { if (ant) URL.revokeObjectURL(ant.url); return { nome: f.name, url: URL.createObjectURL(f) }; });
                                setFonteSom('enviado');
                                setVideoFotoUrl(null);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => { URL.revokeObjectURL(audioEnviado.url); setAudioEnviado(null); setFonteSom(null); setVideoFotoUrl(null); }}
                            className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold border bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10"
                          >
                            Remover
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="text-center py-2.5 px-3 rounded-xl text-xs font-semibold border border-dashed bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10 cursor-pointer">
                        🎵 Enviar áudio do aparelho (mp3, m4a, wav, ogg)
                        <input
                          type="file"
                          accept="audio/*,.mp3,.m4a,.wav,.ogg"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            setAudioEnviado({ nome: f.name, url: URL.createObjectURL(f) });
                            setFonteSom('enviado');
                            setVideoFotoUrl(null);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    )}
                    {(musicaPublicacao || audioEnviado) && (
                      <div className="flex flex-wrap gap-1.5">
                        {musicaPublicacao && (
                          <button type="button" onClick={() => setFonteSom('publicacao')}
                            className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${somVideoFoto === musicaPublicacao ? 'bg-[var(--peach)] border-[var(--peach)] text-[#1c1815] font-bold' : 'bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10'}`}>
                            Música da publicação
                          </button>
                        )}
                        {audioEnviado && (
                          <button type="button" onClick={() => setFonteSom('enviado')}
                            className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${somVideoFoto === audioEnviado.url ? 'bg-[var(--peach)] border-[var(--peach)] text-[#1c1815] font-bold' : 'bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10'}`}>
                            Meu áudio
                          </button>
                        )}
                        <button type="button" onClick={() => setFonteSom('nenhum')}
                          className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${!somVideoFoto ? 'bg-[var(--peach)] border-[var(--peach)] text-[#1c1815] font-bold' : 'bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10'}`}>
                          Sem som
                        </button>
                      </div>
                    )}
                    <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                      O som é cortado no tempo do vídeo, com fade no fim. Se for mais curto que o vídeo, repete em loop.
                    </p>
                  </div>
                  )}

                    </div>
                  </details>)}


                  <a
                    href={fotoAtual}
                    download={`${(media.title || 'foto').replace(/["\r\n/\\]/g, '_')}.jpg`}
                    onClick={() => dispararHumor('festa', media.somenteCapa ? 'Baixando a capa JPG! 🖼️' : 'Baixando só a foto! 🖼️', 3500)}
                    className="order-2 flex items-center justify-between gap-3 bg-[#29243D] hover:bg-[#332C4D] border border-[var(--line)] text-[var(--ink)] p-4 rounded-2xl font-bold transition-all active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-white/10 grid place-items-center">🖼️</div>
                      <div>
                        <div className="leading-tight">{media.somenteCapa ? 'Baixar capa JPG' : 'Baixar só a foto'}</div>
                        <div className="text-xs text-[var(--muted)] font-normal">
                          {media.somenteCapa ? 'Capa do reel • JPG' : fotosPublicacao.length > 1 ? `Foto ${Math.min(fotoIndice, fotosPublicacao.length - 1) + 1} de ${fotosPublicacao.length} • JPG` : 'Imagem original • JPG'}
                        </div>
                      </div>
                    </div>
                    <Download className="w-4 h-4" />
                  </a>


                  {!media.somenteCapa && (<button
                    type="button"
                    onClick={fotoMaximaPct ? () => cancelarFotoRef.current?.abort() : baixarFotoMaxima}
                    className="order-2 flex items-center justify-between gap-3 bg-white/10 hover:bg-white/15 border border-[var(--line)] text-[var(--ink)] p-4 rounded-2xl font-bold transition-all active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-white/10 grid place-items-center">✨</div>
                      <div className="text-left">
                        <div className="leading-tight">{fotoMaximaPct ? `Qualidade máxima… ${fotoMaximaPct}% (tocar pra cancelar)` : 'Baixar foto em qualidade máxima'}</div>
                        <div className="text-xs text-[var(--muted)] font-normal">Limpa e amplia no seu aparelho • pode demorar um pouco</div>
                      </div>
                    </div>
                    <Download className="w-4 h-4" />
                  </button>)}

                  {MOSTRAR_CRIAR_VIDEO && !media.somenteCapa && (<div className="order-1 grid gap-2.5">
                  <div>
                    <label className="text-xs font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5 mb-2">
                      <Clock className="w-3.5 h-3.5 text-[var(--peach)]" />
                      <span>Quanto tempo o vídeo vai ter?</span>
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {[5, 10, 15, 30].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setDuracaoVideoFoto(sec)}
                          className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${
                            duracaoVideoFoto === sec
                              ? 'bg-[var(--peach)] border-[var(--peach)] text-[#1c1815] font-bold'
                              : 'bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={duracaoVideoFoto}
                        onChange={(e) => setDuracaoVideoFoto(Math.min(60, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                        className="w-20 py-2 px-2 rounded-xl bg-black/20 border border-[var(--line)] text-xs text-[var(--ink)] outline-none"
                        aria-label="Duração do vídeo em segundos"
                      />
                      <span className="self-center text-xs text-[var(--muted)]">segundos</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={construirVideoFoto}
                    disabled={construindoVideo}
                    className="flex items-center justify-between gap-3 bg-[#39C978] hover:bg-[#45D986] text-[#0D120F] min-h-[58px] px-4 py-3 rounded-2xl font-bold text-base transition-all shadow-md active:scale-[0.99] cursor-pointer disabled:opacity-70"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-[#14301f]/10 grid place-items-center">
                        <Film className="w-4 h-4" />
                      </div>
                      <div className="text-left">
                        <div className="leading-tight">{construindoVideo ? `Montando vídeo das fotos… ${progressoVideoFoto}%` : rotuloVideoFoto}</div>
                        <div className="text-xs opacity-75 font-medium">
                          {duracaoVideoFoto}s{fotosPublicacao.length > 1 ? ` • ${fotosPublicacao.length} fotos em sequência` : ''}{musicaPublicacao ? (media.musicaTrechoPublico ? ' com a música achada pelo nome (trecho pode não ser o exato)' : ' com a música da publicação') : ' • sem som'} • {estimativaVideoFoto}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs uppercase tracking-wider bg-[#14301f]/15 px-2.5 py-1 rounded-full">{duracaoVideoFoto}s</span>
                  </button>

                  {construindoVideo && (
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-[var(--peach)] transition-all" style={{ width: `${progressoVideoFoto}%` }} />
                    </div>
                  )}
                  {erroVideoFoto && <p className="text-xs text-[var(--bad)]">⚠️ {erroVideoFoto}</p>}
                  {videoFotoUrl && (
                    <div className="grid gap-2">
                      <video src={videoFotoUrl} controls playsInline className="w-full max-h-72 rounded-xl bg-black object-contain" />
                      <a
                        href={videoFotoUrl}
                        download={`${(media.title || 'foto').replace(/["\r\n/\\]/g, '_')}.${videoFotoExt}`}
                        onClick={() => dispararHumor('festa', 'Baixando o vídeo construído! 🎬', 3500)}
                        className="flex items-center justify-center gap-2 bg-[var(--peach)] text-[#1c1815] p-3.5 rounded-2xl font-bold active:scale-[0.99]"
                      >
                        <Download className="w-4 h-4" /> Baixar vídeo construído ({videoFotoExt.toUpperCase()})
                      </a>
                    </div>
                  )}
                  </div>)}
                </div>
              )}

              {/* CARROSSEL MISTO: fotos ao lado do vídeo, uma a uma.
                  Nunca impedir baixar — foto do post tem botão próprio
                  mesmo quando o vídeo principal veio junto. */}
              {(videosDoCarrossel.length > 0 || fotosDoCarrossel.length > 0) && (
                <div className="grid gap-2.5 p-3 rounded-2xl bg-[rgba(255,194,142,0.08)] border border-[rgba(255,194,142,0.25)]">
                  <span className="text-xs font-bold text-[var(--peach)] flex items-center gap-1.5">
                    🖼️ Itens do carrossel ({videosDoCarrossel.length + fotosDoCarrossel.length})
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {videosDoCarrossel.map((item, i) => (<a key={'video-' + i} href={item.url} download target="_blank" rel="noreferrer" className="group relative overflow-hidden rounded-xl border border-white/10 bg-white/5"><img src={item.thumbnail || media?.thumbnail || ''} alt={'Vídeo ' + (i + 1)} loading="lazy" className="h-24 w-full object-cover" /><span className="flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold text-white/80 group-hover:text-white"><Download size={14} /> Vídeo {i + 1}</span></a>))} {fotosDoCarrossel.map((foto, i) => (
                      <a
                        key={`${foto}-${i}`}
                        href={foto}
                        download={`${(media.title || 'foto').replace(/["\r\n/\\]/g, '_')}_${i + 1}.jpg`}
                        onClick={() => dispararHumor('festa', `Baixando a foto ${i + 1} do carrossel! 🖼️`, 3500)}
                        className="grid gap-1.5 p-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-[var(--line)] text-[var(--ink)] transition-colors"
                        aria-label={`Baixar foto ${i + 1} de ${fotosDoCarrossel.length}`}
                      >
                        <img
                          src={foto}
                          alt={`Foto ${i + 1} do carrossel`}
                          loading="lazy"
                          className="w-full aspect-square object-cover rounded-lg bg-black"
                        />
                        <span className="flex items-center justify-center gap-1 text-xs font-bold">
                          <Download className="w-3.5 h-3.5" /> Foto {i + 1}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Primary Video Action */}
              {media.mediaType !== 'image' && media.mediaType !== 'audio' && ((!bestVideoUrl || media.botChallenge) ? (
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
                  onClick={baixarVideo}
                  className="res-primario flex items-center justify-between gap-3 font-bold transition-all active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-9 h-9 flex-none rounded-full bg-white/20 grid place-items-center">
                      <Film className="w-4.5 h-4.5" />
                    </div>
                    <div>
                      <div className="text-[16px] leading-tight whitespace-nowrap">
                        {melhorando
                          ? `Melhorando automaticamente… ${melhorando}% (tocar pra cancelar)`
                          : remontandoAudio ? 'Preparando…' : 'Baixar Vídeo MP4'}
                      </div>
                      <div className="text-[13px] opacity-90 font-normal mt-0.5">
                        {selectedQuality === 'auto'
                          ? `Automática${maxAvailableHeight ? ` • ${maxAvailableHeight}p` : ''} • ${melhoriaAutomatica ? `Melhoria automática${planoAparelho?.estimativa ? ` ${planoAparelho.estimativa}` : ''}` : 'Original • Melhor áudio'}`
                          : selectedQuality === 'max'
                            ? `Máxima${maxAvailableHeight ? ` • ${maxAvailableHeight}p` : ''} • ${melhoriaAutomatica ? `Melhoria automática${planoAparelho?.estimativa ? ` ${planoAparelho.estimativa}` : ''}` : 'Original • Melhor áudio'}`
                            : `${selectedQuality.toUpperCase()} • ${downloadSpecs?.resLabel || topQualityLabel} • Original sem perda`}
                      </div>
                    </div>
                  </div>
                  <span className="res-pill"><Download className="w-3.5 h-3.5" />{selectedQuality === 'auto' ? 'AUTO' : selectedQuality === 'max' ? 'MAX' : selectedQuality.toUpperCase()}</span>
                </a>
              ))}

              {media.mediaType !== 'image' && media.mediaType !== 'audio' && bestVideoUrl && !media.botChallenge && relatorioMelhoria && (
                  <div className="p-3 rounded-xl bg-[rgba(143,227,192,0.08)] border border-[rgba(143,227,192,0.28)] text-xs text-[var(--ink)] leading-relaxed">
                    <div className="font-bold text-[var(--ok)] mb-0.5">
                      ✓ Melhoria aplicada ({relatorioMelhoria.motor === 'servidor' ? 'Núcleo FFmpeg' : 'Navegador'} • {relatorioMelhoria.modo})
                    </div>
                    {relatorioMelhoria.resumoAntes && (
                      <div className="text-[var(--muted)]">Diagnóstico: {relatorioMelhoria.resumoAntes}</div>
                    )}
                    {typeof relatorioMelhoria.nitidezAntes === 'number' && typeof relatorioMelhoria.nitidezDepois === 'number' && (
                      <div>
                        Nitidez: <b>{relatorioMelhoria.nitidezAntes.toFixed(1)}</b> → <b>{relatorioMelhoria.nitidezDepois.toFixed(1)}</b>
                        {typeof relatorioMelhoria.ganhoNitidezPct === 'number' && (
                          <span className={relatorioMelhoria.ganhoNitidezPct >= 0 ? ' text-[var(--ok)] font-bold' : ''}>
                            {' '}({relatorioMelhoria.ganhoNitidezPct >= 0 ? '+' : ''}{relatorioMelhoria.ganhoNitidezPct}%)
                          </span>
                        )}
                      </div>
                    )}
                    {relatorioMelhoria.larguraSaida && relatorioMelhoria.alturaSaida && (
                      <div className="text-[var(--muted)]">
                        Resolução: {relatorioMelhoria.larguraAntes}x{relatorioMelhoria.alturaAntes} → <b className="text-[var(--ink)]">{relatorioMelhoria.larguraSaida}x{relatorioMelhoria.alturaSaida}</b>
                      </div>
                    )}
                    {relatorioMelhoria.etapas && relatorioMelhoria.etapas.length > 0 && (
                      <div className="text-[var(--muted)] mt-0.5">Etapas: {relatorioMelhoria.etapas.join(' → ')}</div>
                    )}
                  </div>
              )}

              {/* Regra do Luis: o sistema nunca impede de baixar — nem que seja só a foto/capa */}
              {media.mediaType !== 'image' && (media.mediaType === 'audio' || !bestVideoUrl || media.botChallenge) && (media.proxyImageUrl || media.imageUrl || media.thumbnail) && (
                <a
                  href={media.proxyImageUrl || media.imageUrl || `/api/proxy?url=${encodeURIComponent(media.thumbnail)}&filename=${encodeURIComponent((media.title || 'foto').replace(/["\r\n/\\]/g, '_') + '.jpg')}`}
                  download={`${(media.title || 'foto').replace(/["\r\n/\\]/g, '_')}.${(media.imageUrl || media.thumbnail || '').endsWith('.svg') ? 'svg' : 'jpg'}`}
                  onClick={() => dispararHumor('festa', media.mediaType === 'audio' ? 'Baixando a capa! 🎵' : 'Baixando a foto! 📸', 3500)}
                  className="flex items-center justify-between gap-3 bg-[var(--lilac)] hover:bg-[#c3e8ae] text-[#14301f] p-4 rounded-2xl font-bold transition-all shadow-md active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#14301f]/10 grid place-items-center">
                      <Download className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="leading-tight">{media.mediaType === 'audio' ? 'Baixar a capa' : 'Baixar a foto'}</div>
                      <div className="text-xs opacity-75 font-medium">{media.mediaType === 'audio' ? (media.imageUrl || '').endsWith('.svg') ? 'Capa de reserva do DownHub' : 'A capa do áudio, em JPG' : 'O vídeo não veio, mas a foto sempre baixa'}</div>
                    </div>
                  </div>
                </a>
              )}

              {/* Primary Audio Download */}
              {bestAudioUrl && !media.botChallenge && media.mediaType !== 'image' && (
                <a
                  href={bestAudioUrl}
                  download={`${(media.title || 'audio').replace(/["\r\n/\\]/g, '_')}.${media.mediaType === 'audio' ? 'm4a' : 'mp3'}`}
                  onClick={() => dispararHumor('festa', media.mediaType === 'audio' ? 'Baixando seu áudio! 🎧' : 'Baixando seu áudio MP3! 🎧', 3500)}
                  className="res-secundario flex items-center justify-between gap-3 text-[var(--ink)] font-bold transition-all active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 flex-none rounded-full bg-white/10 grid place-items-center text-[var(--peach)]">
                      <Music className="w-4.5 h-4.5" />
                    </div>
                    <div>
                      <div className="text-[16px] leading-tight whitespace-nowrap">{media.mediaType === 'audio' ? 'Baixar o áudio' : 'Baixar Áudio MP3'}</div>
                      <div className="text-[13px] text-[var(--muted)] font-normal mt-0.5">
                        {media.mediaType === 'audio' ? `Arquivo do ${media.platformLabel}` : `Melhor taxa • Volume ${selectedVolume}%`}
                      </div>
                    </div>
                  </div>
                  <span className="res-pill res-pill-suave"><Download className="w-3.5 h-3.5" />MP3</span>
                </a>
              )}

              {/* Secondary Available Qualities Toggle */}
              {media.qualities && media.qualities.length > 2 && !media.botChallenge && (avancadoAberto || media.mediaType === 'image' || media.mediaType === 'audio') && (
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
                          href={urlDownloadQualidade(media, q)}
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

              {/* Configurações avançadas (foto Gemini): volume, copiar
                  e favoritar moram aqui dentro. Sem Compartilhar. */}
              {!media.botChallenge && (bestVideoUrl || bestAudioUrl) && (
                <div className="grid gap-3">
                  <button
                    type="button"
                    onClick={() => setAvancadoAberto(!avancadoAberto)}
                    aria-expanded={avancadoAberto}
                    className="res-avancado"
                  >
                    <Settings2 className="w-6 h-6 flex-none text-[var(--muted)]" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[16px] font-bold leading-tight whitespace-nowrap">Configurações avançadas</span>
                      <span className="block text-[13px] text-[var(--muted)] mt-0.5">Opções e melhorias (Volume, Melhorar, Copiar link)</span>
                    </span>
                    {avancadoAberto ? <ChevronDown className="w-5 h-5 flex-none text-[var(--muted)]" /> : <ChevronRight className="w-5 h-5 flex-none text-[var(--muted)]" />}
                  </button>

                  {avancadoAberto && (
                    <div className="grid gap-3 px-1">
                      <div>
                        <label className="text-xs font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5 mb-2">
                          <Volume2 className="w-3.5 h-3.5 text-[var(--peach)]" />
                          <span>Volume do Áudio</span>
                          <span className="normal-case tracking-normal font-medium">
                            {selectedVolume === '100' ? '· Original' : `· ${selectedVolume}%`}
                          </span>
                        </label>
                        <div className="flex gap-1 p-1 rounded-xl bg-white/5 border border-[var(--line)]">
                          {(['50', '75', '100', '125', '150'] as const).map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setSelectedVolume(val)}
                              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                selectedVolume === val
                                  ? 'bg-[var(--peach)] text-[#1c1815] font-bold shadow-sm'
                                  : 'text-[var(--ink)] hover:bg-white/10'
                              }`}
                            >
                              {val}%
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={copiarLinkDireto}
                          className="flex flex-1 items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold bg-white/5 border border-[var(--line)] text-[var(--ink)] hover:bg-white/10 cursor-pointer"
                        >
                          {linkCopiado ? <Check className="w-4 h-4 text-[var(--ok)]" /> : <Link2 className="w-4 h-4" />}
                          {linkCopiado ? 'Link copiado!' : 'Copiar link'}
                        </button>
                        <button
                          type="button"
                          onClick={() => alternarFavorito(favoritoDaMidia(media))}
                          className="flex flex-1 items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold bg-white/5 border border-[var(--line)] text-[var(--ink)] hover:bg-white/10 cursor-pointer"
                          aria-pressed={ehFavorito(media.sourceUrl)}
                        >
                          <Star className={`w-4 h-4 ${ehFavorito(media.sourceUrl) ? 'fill-[var(--peach)] text-[var(--peach)]' : ''}`} />
                          {ehFavorito(media.sourceUrl) ? 'Favoritado ⭐' : 'Favoritar'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* O card "Leve o DownHub com você" agora vive no menu hambúrguer
            do header — a home fica só com urso, título e campo de baixar. */}
      </main>

      {/* ============================================================
         HISTORY DRAWER (biblioteca de links no IndexedDB, sem teto)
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

        {/* Limpar histórico local */}
        <div className="flex items-center justify-between mb-4 px-1">
          <span className="text-xs text-[var(--muted)]">
            Histórico e favoritos ficam só neste aparelho.
          </span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={limparHistoricoTotal}
              className="text-xs text-[var(--bad)] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar Histórico</span>
            </button>
          )}
        </div>

        {erroBiblioteca && (
          <p className="text-xs text-[var(--bad)] mb-3 px-1" role="alert">{erroBiblioteca}</p>
        )}

        {/* Ver nomes: busca e filtros da biblioteca */}
        <div className="space-y-2 mb-3">
          <input
            type="search"
            value={buscaBiblioteca}
            onChange={(e) => { setBuscaBiblioteca(e.target.value); setLimiteLista(60); }}
            placeholder="Pesquisar na biblioteca…"
            aria-label="Pesquisar na biblioteca"
            className="biblioteca-busca"
          />
          <div className="flex gap-2">
            <select
              value={filtroPlataforma}
              onChange={(e) => { setFiltroPlataforma(e.target.value); setLimiteLista(60); }}
              aria-label="Filtrar por plataforma"
              className="biblioteca-filtro flex-1"
            >
              <option value="">Todas as plataformas</option>
              {plataformasBiblioteca.map((plat) => (
                <option key={plat} value={plat}>{plat}</option>
              ))}
            </select>
            <input
              type="date"
              value={filtroData}
              onChange={(e) => { setFiltroData(e.target.value); setLimiteLista(60); }}
              aria-label="Filtrar por data"
              className="biblioteca-filtro flex-1"
            />
          </div>
          <button
            type="button"
            disabled={itensBiblioteca.length === 0}
            onClick={() => setAssistindo({ itens: itensBiblioteca, indice: 0 })}
            className="w-full py-3 rounded-2xl bg-[var(--lilac)] text-[#14301f] font-bold cursor-pointer disabled:opacity-40"
          >
            ▶ {abaDrawer === 'favoritos' ? 'Assistir favoritos' : 'Assistir tudo'}
            {itensBiblioteca.length > 0 ? ` (${itensBiblioteca.length})` : ''}
          </button>
        </div>

        {/* List of items (Ver nomes, carregamento progressivo) */}
        <div className="space-y-2">
          {itensBiblioteca.length === 0 ? (
            <p className="text-sm text-[var(--muted)] py-8 text-center">
              {(abaDrawer === 'favoritos' ? favoritos.length : history.length) === 0
                ? (abaDrawer === 'favoritos'
                  ? 'Nada favoritado ainda. Toque na estrela ⭐ de um vídeo para guardá-lo aqui.'
                  : 'Seus downloads e links analisados aparecerão aqui.')
                : 'Nada encontrado com essa busca/filtro.'}
            </p>
          ) : (
            itensBiblioteca.slice(0, limiteLista).map((item) => (
              <div
                key={`${item.url}-${item.timestamp}`}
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
                    onClick={() => setAssistindo({ itens: itensBiblioteca, indice: itensBiblioteca.indexOf(item) })}
                    className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[var(--ink)]"
                    title="Assistir"
                    aria-label="Assistir"
                  >
                    <Play className="w-4 h-4" />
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
                  <button
                    type="button"
                    onClick={() => removerDoHistorico(item)}
                    className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[var(--bad)]"
                    title="Remover do histórico"
                    aria-label="Remover do histórico"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
          {itensBiblioteca.length > limiteLista && (
            <button
              type="button"
              onClick={() => setLimiteLista((v) => v + 60)}
              className="w-full py-2.5 rounded-2xl bg-white/5 border border-[var(--line)] text-sm font-bold cursor-pointer"
            >
              Mostrar mais ({itensBiblioteca.length - limiteLista} restantes)
            </button>
          )}
        </div>
      </aside>

      {assistindo && assistindo.itens.length > 0 && (
        <ModoAssistir
          itens={assistindo.itens}
          indiceInicial={assistindo.indice}
          ehFavorito={ehFavorito}
          alternarFavorito={alternarFavorito}
          fechar={() => setAssistindo(null)} remover={(item) => removerDoHistorico(item as HistoryItem)}
        />
      )}
    </div>
  );
}
export default App;
