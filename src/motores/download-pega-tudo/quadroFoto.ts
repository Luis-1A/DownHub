import { registrarDownloadGlobal } from './contadorDownloads';
// Motor download-pega-tudo: quadro da foto/slideshow 9:16.
// Helpers puros (sem estado/hooks), movidos do App sem mudar comportamento.

export const quadroSequencia = (tempoSeg: number, duracaoSeg: number, totalFotos: number) => {
  const porFoto = duracaoSeg / Math.max(1, totalFotos);
  const idx = Math.min(totalFotos - 1, Math.floor(tempoSeg / porFoto));
  const fade = Math.min(0.4, porFoto * 0.25);
  const resto = tempoSeg - idx * porFoto;
  const alpha = idx < totalFotos - 1 && resto > porFoto - fade
    ? (resto - (porFoto - fade)) / fade : 0;
  return { idx, alpha: Math.max(0, Math.min(1, alpha)) };
};
export const desenharFoto9x16 = (ctx: CanvasRenderingContext2D, img: any, largura: number, altura: number) => {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const escalaFundo = Math.max(largura / iw, altura / ih) * 1.1;
  ctx.filter = 'blur(40px) brightness(0.7)';
  ctx.drawImage(img, (largura - iw * escalaFundo) / 2, (altura - ih * escalaFundo) / 2, iw * escalaFundo, ih * escalaFundo);
  ctx.filter = 'none';
  const escalaFoto = Math.min(largura / iw, altura / ih);
  ctx.drawImage(img, (largura - iw * escalaFoto) / 2, (altura - ih * escalaFoto) / 2, iw * escalaFoto, ih * escalaFoto);
};

// Tier do aparelho e estimativa de tempo do video da foto (puros, sem estado).
export const tierDoAparelho = () => {
  const nav = typeof navigator !== 'undefined' ? navigator as any : {};
  const mem = Number(nav.deviceMemory || 0);
  const nucleos = Number(nav.hardwareConcurrency || 0);
  const temWebCodecs = typeof window !== 'undefined' && Boolean((window as any).VideoEncoder);
  if (!temWebCodecs || (mem && mem <= 2) || (nucleos && nucleos <= 4)) return 'fraco' as const;
  if ((mem && mem <= 4) || (nucleos && nucleos <= 6)) return 'medio' as const;
  return 'forte' as const;
};
export const estimativaVideoFotoTexto = (tierAparelho: 'fraco' | 'medio' | 'forte', duracaoVideoFoto: number) => {
  const dur = Math.max(1, Math.min(60, duracaoVideoFoto));
  if (tierAparelho === 'fraco' && !(window as any).VideoEncoder) return `monta no aparelho em tempo real (~${dur}s)`;
  const fator = tierAparelho === 'fraco' ? 0.8 : tierAparelho === 'medio' ? 0.45 : 0.25;
  return `monta no aparelho • leva ~${Math.max(2, Math.round(dur * fator))}s`;
};

// Resolucao do som do video da foto (pura, sem estado): mesma logica que estava no App.
export const resolverSomVideoFoto = (fonteSom: string, audioEnviado: { url: string; nome?: string } | null | undefined, musicaPublicacao: string) => {
  const somVideoFoto = fonteSom === 'nenhum' ? '' : fonteSom === 'enviado' ? (audioEnviado?.url || '') : fonteSom === 'publicacao' ? musicaPublicacao : (audioEnviado?.url || musicaPublicacao);
  const rotuloSomVideoFoto = !somVideoFoto ? 'sem som' : audioEnviado && somVideoFoto === audioEnviado.url ? '\u{1F3B5} ' + (audioEnviado.nome || 'audio enviado') : '\u{1F3B5} Música da publicacao';
  return { somVideoFoto, rotuloSomVideoFoto };
};

// Baixa o video da foto pronto e entrega a URL pra previa (mesma logica do App).
export const baixarVideoFotoPronto = (blob: Blob, ext: string, titulo: string | undefined, aoPronto: (url: string) => void) => {
  const url = URL.createObjectURL(blob);
  aoPronto(url);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(titulo || 'foto').replace(/["\r\n/\\]/g, '_')}-video.${ext}`;
  document.body.appendChild(a); a.click(); a.remove();
  registrarDownloadGlobal();
};
