import { qualidadesSemMarca } from './urlsDownload';
import { urlDownloadPadrao } from './urlsDownload';
import { urlDownloadQualidade } from './urlsDownload';
import { ehPhotoModeTikTok } from '../visual-tapa-na-cara/midiaTela';
import type { MediaQuality } from './tipos';

export const calcularBestVideoUrl = (media: any, selectedQuality: any) => {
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
  };

export const calcularBestAudioUrl = (media: any, selectedVolume: any) => {
    if (!media) return '';
    const base = media.downloadAudioUrl || media.proxyAudioUrl || media.audioUrl || '';
    if (!base) return '';
    const hasQuery = base.includes('?');
    const separator = hasQuery ? '&' : '?';
    return `${base}${separator}volume=${selectedVolume}`;
  };
