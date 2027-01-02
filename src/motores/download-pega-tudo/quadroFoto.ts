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
