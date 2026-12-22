// Melhoria literal de qualidade: decide pela densidade real de bits
// (bits/pixel/frame equivalente H.264) e traduz a severidade em
// parâmetros de denoise/deblock/sharpen pro pipeline do navegador.
export type Severidade = 'nenhuma'|'leve'|'media'|'grave';
const EFICIENCIA: Record<string,number> = {h264:1,avc1:1,hevc:1.6,hvc1:1.6,vp9:1.4,av1:1.9};
export function planejarMelhoria(v:{width?:number;height?:number;fps?:number;videoKbps?:number;codec?:string}) {
  const width=v.width||0,height=v.height||0,fps=v.fps||30,kbps=v.videoKbps||0;
  if(!width||!height||!kbps) return {severidade:'media' as Severidade,bpp:0,denoise:0.35,deblock:0.4,sharpen:0.45,micro:0.12};
  const fpsAjustado=30*Math.pow(Math.max(fps,1)/30,0.6);
  const eficiencia=EFICIENCIA[(v.codec||'').toLowerCase()]??1;
  const bpp=(kbps*1000*eficiencia)/(width*height*fpsAjustado);
  const severidade:Severidade=bpp>=0.07?'nenhuma':bpp>=0.045?'leve':bpp>=0.025?'media':'grave';
  const p={nenhuma:[0.15,0.15,0.3,0.06],leve:[0.25,0.3,0.4,0.09],media:[0.4,0.5,0.5,0.13],grave:[0.55,0.65,0.42,0.16]}[severidade];
  return {severidade,bpp,denoise:p[0],deblock:p[1],sharpen:p[2],micro:p[3]};
}
