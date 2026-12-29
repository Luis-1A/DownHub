export type Mood =
  | 'normal'
  | 'feliz'
  | 'festa'
  | 'cocegas'
  | 'pensando'
  | 'atento'
  | 'surpreso'
  | 'confuso'
  | 'triste'
  | 'sono'
  | 'tonto';

export type Period = 'manha' | 'tarde' | 'madrugada';

export type MediaFormat = 'mp4' | 'mp3';

export type SleepPhase = 'sleeping' | 'stirring' | 'uncovering' | 'rising' | 'waving' | 'awake';

export interface HistoryItem {
  id: string;
  url: string;
  host: string;
  format: MediaFormat;
  createdAt: number;
  period: Period;
}

export interface MoodOption {
  id: Mood;
  label: string;
  phrase: string;
}

export const MOODS: MoodOption[] = [
  { id: 'normal', label: 'Normal', phrase: 'Tô por aqui, tranquilo e pronto pra ajudar.' },
  { id: 'feliz', label: 'Feliz', phrase: 'Que bom te ver por aqui hoje!' },
  { id: 'festa', label: 'Festa', phrase: 'Ebaaa! Deu tudo certo por aqui!' },
  { id: 'cocegas', label: 'Cócegas', phrase: 'Hihihi! Para, que eu tenho cócegas!' },
  { id: 'pensando', label: 'Pensando', phrase: 'Deixa eu dar uma olhadinha nisso…' },
  { id: 'atento', label: 'Atento', phrase: 'Opa, tô prestando atenção. Pode mandar!' },
  { id: 'surpreso', label: 'Surpreso', phrase: 'Eita! Não tava esperando por essa!' },
  { id: 'confuso', label: 'Confuso', phrase: 'Ué… tem certeza que esse link tá certinho?' },
  { id: 'triste', label: 'Triste', phrase: 'Poxa… dessa vez não deu certo.' },
  { id: 'sono', label: 'Sono', phrase: 'Aaaah… bateu um soninho bom.' },
  { id: 'tonto', label: 'Tonto', phrase: 'Ai, ai… a clareira tá girando!' },
];

export const PERIOD_CONFIG: Record<
  Period,
  {
    label: string;
    subtitle: string;
    greeting: string;
    timeRange: string;
    accentText: string;
  }
> = {
  manha: {
    label: 'Manhã',
    subtitle: 'Clareira dourada',
    greeting: 'Bom dia! Cole um link aqui',
    timeRange: '06h – 12h',
    accentText: 'O urso acordou cedo e já está pronto para baixar.',
  },
  tarde: {
    label: 'Tarde',
    subtitle: 'Fast Multimedia',
    greeting: 'Boa tarde! Cole um link aqui',
    timeRange: '12h – 23h59',
    accentText: 'Cole o link de vídeo ou áudio e deixe que o mascote cuida do resto.',
  },
  madrugada: {
    label: 'Madrugada',
    subtitle: 'Quarto na floresta',
    greeting: 'Tá tarde… mas eu faço isso por você.',
    timeRange: '00h – 05h59',
    accentText: 'Ativado automaticamente da meia-noite às 05h59. Cole um link para acordá-lo.',
  },
};

export const SAMPLE_LINKS: Array<{ label: string; url: string; format: MediaFormat }> = [
  { label: 'Vídeo de natureza', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', format: 'mp4' },
  { label: 'Trilha relaxante', url: 'https://soundcloud.com/lofi/midnight-forest-walk', format: 'mp3' },
  { label: 'Documentário curto', url: 'https://vimeo.com/76979871', format: 'mp4' },
];

export const SLEEP_WHISPERS = [
  'Zzz… mel quentinho…',
  'Só mais cinco minutinhos…',
  'Hmm… alguém chamou?',
];

export const TICKLE_LINES = [
  'Hihihi! Na barriga não!',
  'Paraaa, que eu vou rir alto!',
  'Ai, meu cachecol! Hihihi!',
];

export const PET_LINES = [
  'Que carinho bom!',
  'Tô sempre aqui por você.',
  'Pronto pro próximo link!',
];

export function getPeriodFromHour(date: Date = new Date()): Period {
  const hour = date.getHours();
  if (hour >= 0 && hour < 6) return 'madrugada';
  if (hour >= 6 && hour < 12) return 'manha';
  return 'tarde';
}

export function isValidUrl(value: string): { valid: boolean; normalized: string; host: string } {
  const trimmed = value.trim();
  if (!trimmed) return { valid: false, normalized: '', host: '' };
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return { valid: false, normalized: '', host: '' };
    }
    return {
      valid: true,
      normalized: parsed.toString(),
      host: parsed.hostname.replace(/^www\./i, ''),
    };
  } catch {
    return { valid: false, normalized: '', host: '' };
  }
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'agora mesmo';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `há ${diffHour} h`;
  return new Date(timestamp).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  });
}

export function formatClock(date: Date): string {
  return date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}
