import type { RegistroBiblioteca } from '../biblioteca-gaveta-sem-fundo/biblioteca';

export interface MediaQuality {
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

export interface ExtractedMedia {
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

export type HistoryItem = RegistroBiblioteca;
