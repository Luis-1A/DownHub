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
  if(!width||!height||!kbps) return {severidade:'media' as Severidade,bpp:0,denoise:0.32,deblock:0.45,sharpen:0.44,micro:0.10,escala:1.25,temporal:0.06,clarity:0.10};
  const fpsAjustado=30*Math.pow(Math.max(fps,1)/30,0.6);
  const eficiencia=EFICIENCIA[(v.codec||'').toLowerCase()]??1;
  const bpp=(kbps*1000*eficiencia)/(width*height*fpsAjustado);
  const severidade:Severidade=bpp>=0.07?'nenhuma':bpp>=0.045?'leve':bpp>=0.025?'media':'grave';
  // [denoise,deblock,sharpen,micro,escala,temporal,clarity]
  // temporal: mistura leve com quadro anterior só onde quase não há
  // movimento (mata cintilação de bloco sem arrastar fantasma).
  // clarity: contraste local largo com teto baixo (borda média aparece
  // sem halo); em fonte faminta demais cai pra não realçar lixo.
  // Bonito de verdade (23/dez, "tem que bonito poxa"): força maior,
  // mas com travas no shader que faltavam na versão que "ficou pior"
  // (22/dez): coring descarta ruído antes do ganho, anti-halo aperta
  // na faixa local, vibrância só entra em cor apagada (cor já forte
  // não estoura), denoise só mistura forte em área plana. Provado em
  // frame real 576x1024/486kbps e 1080x1920/644kbps: blocagem na
  // grade 8px cai, nitidez sobe ~3x, saturação média quase não mexe.
  // Escala: fonte baixa sobe pra perto de 720p+ (Lanczos), fonte já
  // grande fica (bitrate alto segura o que existe).
  const escalaBase = Math.max(width,height) <= 1024 ? 1.25
    : Math.max(width,height) <= 1280 ? 1.5 : 1;
  const p={nenhuma:[0.16,0.18,0.38,0.06,1,0.04,0.06],
    leve:[0.26,0.34,0.48,0.09,escalaBase,0.05,0.09],
    media:[0.32,0.45,0.46,0.10,escalaBase,0.06,0.10],
    grave:[0.34,0.48,0.44,0.11,escalaBase,0.06,0.11]}[severidade];
  return {severidade,bpp,denoise:p[0],deblock:p[1],sharpen:p[2],micro:p[3],escala:p[4],temporal:p[5],clarity:p[6]};
}
