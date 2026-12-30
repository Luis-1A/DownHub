// Capacidade do aparelho: o sistema se adapta a qualquer dispositivo.
// Detecta o que existe (WebGPU, WebCodecs, memória, núcleos), mede um
// benchmark curto de verdade e decide o modo: fraco, médio ou forte.
// Nada é prometido sem medir: modo forte só entra se o tempo estimado
// couber; senão rebaixa sozinho e o download nunca fica preso.
export type Tier = 'fraco' | 'medio' | 'forte';

export interface Capacidade {
  webgpu: boolean;
  shaderF16: boolean;
  webcodecs: boolean;
  webgl2: boolean;
  memoriaGB: number | null;
  nucleos: number;
  movel: boolean;
}

// Cache da sessão: detectar + benchmark a cada mídia nova gastava GPU,
// criava contexto WebGL2 atrás de contexto e podia derrubar o contexto
// da melhoria. O aparelho não muda no meio da sessão.
let capacidadeCache: Promise<Capacidade> | null = null;
let benchmarkCache: Promise<number | null> | null = null;

export function detectarCapacidade(): Promise<Capacidade> {
  if (!capacidadeCache) capacidadeCache = detectarCapacidadeReal();
  return capacidadeCache;
}

async function detectarCapacidadeReal(): Promise<Capacidade> {
  const nav = navigator as any;
  let webgpu = false;
  let shaderF16 = false;
  try {
    const adapter = await nav.gpu?.requestAdapter();
    webgpu = Boolean(adapter);
    shaderF16 = Boolean(adapter?.features?.has('shader-f16'));
  } catch { /* sem WebGPU */ }
  let webgl2 = false;
  try {
    const sonda = document.createElement('canvas').getContext('webgl2');
    webgl2 = Boolean(sonda);
    // Sonda não pode ficar viva: contexto vazado conta pro limite do
    // navegador e o contexto perdido pode ser o da melhoria.
    sonda?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* */ }
  return {
    webgpu,
    shaderF16,
    webgl2,
    webcodecs: typeof (window as any).VideoEncoder !== 'undefined'
      && typeof (window as any).VideoDecoder !== 'undefined',
    memoriaGB: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    nucleos: nav.hardwareConcurrency || 4,
    movel: Boolean(nav.userAgentData?.mobile) || /Android|iPhone|iPad/i.test(nav.userAgent || ''),
  };
}

/**
 * Benchmark curto e real: renderiza um quadro 720x1280 num shader
 * parecido com o de melhoria e mede ms/quadro (com aquecimento).
 * Serve pra estimar tempo e escolher o modo sem chutar pelo nome
 * do aparelho. Cancelável entre as rodadas.
 */
export function benchmarkShader(signal?: AbortSignal): Promise<number | null> {
  if (signal?.aborted) return Promise.resolve(null);
  if (!benchmarkCache) benchmarkCache = benchmarkShaderReal(signal);
  return benchmarkCache;
}

async function benchmarkShaderReal(signal?: AbortSignal): Promise<number | null> {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 720; canvas.height = 1280;
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false });
    if (!gl) return null;
    const compilar = (tipo: number, fonte: string) => {
      const s = gl.createShader(tipo)!;
      gl.shaderSource(s, fonte); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader');
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compilar(gl.VERTEX_SHADER,
      '#version 300 es\nlayout(location=0) in vec2 p; out vec2 v; void main(){ v=p*0.5+0.5; gl_Position=vec4(p,0.,1.); }'));
    gl.attachShader(prog, compilar(gl.FRAGMENT_SHADER,
      `#version 300 es
       precision highp float; in vec2 v; out vec4 o; uniform float uT;
       void main(){ vec3 c=vec3(0.0);
         for(int dy=-1;dy<=1;dy++) for(int dx=-1;dx<=1;dx++){
           vec2 q=v+vec2(float(dx),float(dy))/720.0;
           c+=vec3(sin((q.x+uT)*40.0),cos(q.y*40.0),sin((q.x+q.y)*30.0))*0.11; }
         o=vec4(abs(c),1.0); }`));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(prog);
    const uT = gl.getUniformLocation(prog, 'uT');
    const px = new Uint8Array(4);
    const rodar = (n: number) => {
      for (let i = 0; i < n; i++) {
        gl.uniform1f(uT, i * 0.01);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // força terminar
    };
    rodar(3); // aquecimento (compilação de shader não conta)
    if (signal?.aborted) return null;
    const inicio = performance.now();
    rodar(12);
    const ms = (performance.now() - inicio) / 12;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return ms;
  } catch { return null; }
}

export interface PlanoDispositivo {
  tier: Tier;
  rotulo: string;
  /** tempo estimado do vídeo melhorado, em segundos (null = desconhecido) */
  estimativaVideoSeg: number | null;
  /** foto em qualidade máxima cabe neste aparelho? */
  fotoMaxima: boolean;
  motivo: string;
}

/**
 * Decide o modo pelo que foi medido, não pelo nome do aparelho.
 * Vídeo: filtro forte em todos os modos (quadro a quadro pesado só
 * entra se couber — em aparelho fraco levaria horas, então não entra).
 * Foto/capa: qualidade máxima (1 imagem) cabe em quase tudo, com
 * estimativa e cancelamento.
 */
export async function planejarDispositivo(
  video: { largura?: number; altura?: number; duracaoSeg?: number; fps?: number },
  signal?: AbortSignal,
): Promise<PlanoDispositivo> {
  const cap = await detectarCapacidade();
  const msQuadro = cap.webgl2 ? await benchmarkShader(signal) : null;
  const dur = video.duracaoSeg || 0;
  const fps = video.fps && video.fps > 0 ? video.fps : 30;
  // Caminho do vídeo roda acelerado (~2x) só em vídeo pequeno; 1080p+
  // vai em tempo real pra não pular quadro e sair travando (e pode
  // repetir mais lento se cair quadro). Estimativa honesta disso.
  // Pixels de SAÍDA (upscale típico 1,25x) e fps entram na conta:
  // 60fps tem o dobro de quadros de 30fps na mesma duração, e a
  // estimativa antiga ignorava os dois.
  const pixels = (video.largura || 0) * (video.altura || 0) * 1.5625;
  const fatorBase = msQuadro !== null && msQuadro < 8 ? 0.35
    : msQuadro !== null && msQuadro < 16 ? 0.5 : 0.85;
  const fator = (pixels > 1_300_000 ? Math.max(fatorBase, 1.05) : fatorBase)
    * Math.min(2, Math.max(0.5, fps / 30));
  const estimativaVideoSeg = dur > 0
    ? Math.round(dur * fator + 4)
    : null;
  const poucaMemoria = cap.memoriaGB !== null && cap.memoriaGB < 4;
  // O pipeline de vídeo usa WebGL2 + WebCodecs, nunca WebGPU: exigir
  // WebGPU pra 'forte' rebaixava aparelho bom sem WebGPU. E o
  // benchmark (seno/cosseno sem amostrar textura) não representa o
  // shader real: aparelho com memória e núcleos de sobra (ex.:
  // 8 GB / 8 núcleos) nunca cai em 'fraco' só por ms/quadro alto.
  const hardwareBom = (cap.memoriaGB === null || cap.memoriaGB >= 4) && cap.nucleos >= 6;
  let tier: Tier = 'fraco';
  if (cap.webcodecs && cap.webgl2 && !poucaMemoria && msQuadro !== null && msQuadro < 8) tier = 'forte';
  else if (cap.webgl2 && !poucaMemoria && (msQuadro === null || msQuadro < 20 || hardwareBom)) tier = 'medio';
  const rotulo = tier === 'forte' ? 'aparelho forte' : tier === 'medio' ? 'aparelho médio' : 'aparelho fraco';
  return {
    tier,
    rotulo,
    estimativaVideoSeg,
    fotoMaxima: !poucaMemoria || cap.webgpu,
    motivo: msQuadro !== null
      ? `${rotulo} • medido ${msQuadro.toFixed(1)}ms/quadro${cap.webgpu ? ' • WebGPU' : ''}`
      : rotulo,
  };
}

export function formatarEstimativa(seg: number | null): string {
  if (!seg || seg <= 0) return '';
  if (seg < 60) return `~${Math.max(5, Math.round(seg / 5) * 5)}s`;
  const min = Math.floor(seg / 60);
  const resto = Math.round(seg % 60);
  return resto >= 15 ? `~${min}min${resto}s` : `~${min}min`;
}
