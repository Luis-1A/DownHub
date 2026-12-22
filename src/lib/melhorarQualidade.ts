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
  if(!width||!height||!kbps) return {severidade:'media' as Severidade,bpp:0,denoise:0.45,deblock:0.55,sharpen:0.85,micro:0.2,escala:1.5,temporal:0.1,clarity:0.18};
  const fpsAjustado=30*Math.pow(Math.max(fps,1)/30,0.6);
  const eficiencia=EFICIENCIA[(v.codec||'').toLowerCase()]??1;
  const bpp=(kbps*1000*eficiencia)/(width*height*fpsAjustado);
  const severidade:Severidade=bpp>=0.07?'nenhuma':bpp>=0.045?'leve':bpp>=0.025?'media':'grave';
  // [denoise,deblock,sharpen,micro,escala,temporal,clarity]
  // temporal: mistura leve com quadro anterior só onde quase não há
  // movimento (mata cintilação de bloco sem arrastar fantasma).
  // clarity: contraste local largo com teto baixo (borda média aparece
  // sem halo); em fonte faminta demais cai pra não realçar lixo.
  const p={nenhuma:[0.2,0.2,0.45,0.08,1,0.04,0.06],leve:[0.35,0.4,0.65,0.14,1.25,0.07,0.1],media:[0.45,0.55,0.85,0.2,1.5,0.1,0.18],grave:[0.6,0.7,0.8,0.24,1.5,0.12,0.15]}[severidade];
  return {severidade,bpp,denoise:p[0],deblock:p[1],sharpen:p[2],micro:p[3],escala:p[4],temporal:p[5],clarity:p[6]};
}
