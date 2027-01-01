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
import type { ExtractedMedia, MediaQuality } from './tipos';
import { ehSlideshowFotos } from '../visual-tapa-na-cara/midiaTela';

export const qualidadesSemMarca = (qs?: MediaQuality[]): MediaQuality[] => {
  const lista = (qs || []).filter((q) => q.proxyUrl || q.url);
  const limpas = lista.filter((q) => !q.hasWatermark && !/com marca|watermark/i.test(q.label || ''));
  return limpas.length > 0 ? limpas : lista;
};

export const nomeArquivoVideo = (title?: string) =>
  `${(title || 'video').replace(/["\r\n/\\]/g, '_')}.mp4`;

export const urlRemuxServidor = (videoUrl?: string, audioUrl?: string, title?: string): string =>
  videoUrl && audioUrl
    ? `/api/remux?video=${encodeURIComponent(videoUrl)}&audio=${encodeURIComponent(audioUrl)}`
      + `&filename=${encodeURIComponent(nomeArquivoVideo(title))}&download=true`
    : '';

// URL de download padrão da mídia: remux quando precisaMuxAudio.
export const urlDownloadPadrao = (m: ExtractedMedia): string => {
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
export const urlDownloadQualidade = (m: ExtractedMedia, q: MediaQuality): string => {
  if (m.precisaMuxAudio && !ehSlideshowFotos(m)) {
    const montada = urlRemuxServidor(q.url, m.audioUrl, m.title);
    if (montada) return montada;
  }
  return q.proxyUrl || q.url || '';
};

