export const calcularMaxAvailableHeight = (media: any, videoDims: any) => {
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
  };

export const calcularDownloadSpecs = (media: any, selectedQuality: any, selectedVolume: any, maxAvailableHeight: any) => {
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
  };

export const topQualityLabelDe = (media: any) => {
    if (!media?.qualities || media.qualities.length === 0) return 'Melhor Qualidade';
    return media.qualities[0].label;
  };

export const formatTime = (secs: number) => {
    if (!secs || isNaN(secs)) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

export const playerStyleDe = (aspectRatio: any, recorteConteudo: any) => {
const ratioConteudo = aspectRatio && recorteConteudo
    ? aspectRatio * recorteConteudo.w / recorteConteudo.h
    : aspectRatio;
    const ratio = ratioConteudo && ratioConteudo > 0 ? ratioConteudo : 16 / 9;
    const alturaMax = 'min(68dvh, 640px)';
    return {
      width: `min(100%, calc(${alturaMax} * ${ratio}))`,
      aspectRatio: `${ratio}`,
      margin: '0 auto',
    };
  };
export const calcularRatioConteudo = (aspectRatio: any, recorteConteudo: any) => (aspectRatio && recorteConteudo
    ? aspectRatio * recorteConteudo.w / recorteConteudo.h
    : aspectRatio);
