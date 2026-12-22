// Melhoria literal de qualidade: decide pela densidade real de bits
// (bits/pixel/frame equivalente H.264) e traduz a severidade em
// parâmetros de denoise/deblock/sharpen pro pipeline do navegador.
// Honestidade: reencodar não cria detalhe que a fonte perdeu; o ganho
// é limpar bloco/ruído, realçar borda existente e gravar em bitrate
// alto pra não destruir de novo.
export type Severidade = 'nenhuma'|'leve'|'media'|'grave';
const EFICIENCIA: Record<string,number> = {h264:1,avc1:1,hevc:1.6,hvc1:1.6,vp9:1.4,av1:1.9};
export function planejarMelhoria(v:{width?:number;height?:number;fps?:number;videoKbps?:number;codec?:string}) {
  const width=v.width||0,height=v.height||0,fps=v.fps||30,kbps=v.videoKbps||0;
  if(!width||!height||!kbps) return {severidade:'media' as Severidade,bpp:0,denoise:0.18,deblock:0.25,sharpen:0.22,micro:0.03,escala:1,temporal:0.05,clarity:0.03};
  const fpsAjustado=30*Math.pow(Math.max(fps,1)/30,0.6);
  const eficiencia=EFICIENCIA[(v.codec||'').toLowerCase()]??1;
  const bpp=(kbps*1000*eficiencia)/(width*height*fpsAjustado);
  const severidade:Severidade=bpp>=0.07?'nenhuma':bpp>=0.045?'leve':bpp>=0.025?'media':'grave';
  // [denoise,deblock,sharpen,micro,escala,temporal,clarity]
  // temporal: mistura leve com quadro anterior só onde quase não há
  // movimento (mata cintilação de bloco sem arrastar fantasma).
  // clarity: contraste local largo com teto baixo (borda média aparece
  // sem halo); em fonte faminta demais cai pra não realçar lixo.
  // Conservador (22/dez, veredito do Luis "ficou pior" em 576x1024
  // 486kbps): fonte faminta NÃO aguenta força — denoise alto plastifica
  // pele, sharpen alto cria halo no texto, micro alto estoura cor.
  // Quanto menor o bpp, MENOS força: só limpar bloco e realçar borda
  // existente, sem inventar. Escala contida pra não espalhar bit.
  const p={nenhuma:[0.12,0.12,0.28,0.03,1,0.03,0.03],leve:[0.16,0.2,0.3,0.04,1.25,0.04,0.04],media:[0.18,0.25,0.22,0.03,1,0.05,0.03],grave:[0.2,0.28,0.18,0.02,1,0.05,0.02]}[severidade];
  return {severidade,bpp,denoise:p[0],deblock:p[1],sharpen:p[2],micro:p[3],escala:p[4],temporal:p[5],clarity:p[6]};
}
