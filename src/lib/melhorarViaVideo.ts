import { validarFrameEnhanced } from './validarFrame'; // Melhoria de qualidade via elemento <video> + WebGL2 + MediaRecorder.
//
// Por que existe: o WebCodecs de muitos navegadores não decodifica HEVC,
// mas o player do aparelho costuma decodificar por hardware. Este caminho
// toca o vídeo e processa cada quadro num shader de verdade:
//   1) denoise/deblock que preserva bordas (média ponderada 5x5 guiada
//      pela diferença de cor — área plana suaviza, borda real fica);
//   2) unsharp mask forte: saída = base + k*(base - blur), com trava
//      anti-halo pela faixa local de cor;
//   3) S-curve de contraste + vibrância (sobe cor fraca, protege a forte);
//   4) upscale 1.5x (teto de pixels pro celular aguentar em tempo real)
//      com amostragem de alta qualidade do próprio shader;
//   5) grão fino (dither) pra quebrar faixas de cor do bitrate baixo.
// Grava em bitrate alto com teto são pra galeria do celular decodificar
// liso. Caminho rápido: toca acelerado (2x só em vídeo pequeno; 1080p+
// vai em tempo real — a 2x o aparelho não apresenta todos os quadros e
// o arquivo sai travando) e codifica com WebCodecs usando o timestamp
// REAL de cada quadro (mediaTime), com o áudio original recodificado em
// AAC e remontado — duração, fps e sincronia preservados. A cadência é
// conferida quadro a quadro: caiu quadro além do tolerável, rejeita e
// tenta de novo mais lento (1x, 0,5x, 0,25x) em vez de entregar vídeo
// picotado. Só entra se o encoder H.264 (e AAC, havendo áudio embutido)
// existir; se algo falhar, cai pro tempo real com MediaRecorder. Sem
// WebGL2, canvas 2D reforçado.
// Se tudo falhar, lança erro e quem chama tenta o próximo caminho — o
// download original nunca é impedido.
export interface MelhorarViaVideoOpcoes {
  denoise?: number;   // 0..1
  deblock?: number;   // 0..1
  sharpen?: number;   // 0..1
  deblur?: number;    // 0..1 desborrado multi-escala (vídeos fora de foco)
  deband?: number;    // 0..1 suavização de faixas em área plana (só baixa taxa)
  micro?: number;     // 0..0.35 contraste/cor
  escala?: number;    // upscale desejado (ex.: 1.5)
  temporal?: number;  // 0..0.2 denoise temporal leve (sem movimento)
  clarity?: number;   // 0..0.25 contraste local largo, teto baixo
  temAudio?: boolean; // fonte tem áudio: saída muda é rejeitada
  audioSeparado?: boolean; // áudio vem em faixa separada e quem chama remonta depois (saída aqui pode ser só vídeo)
  fps?: number;       // fps da fonte (gravação/encoder na taxa certa, não 60)
  onProgress?: (pct: number) => void;
  signal?: AbortSignal; // cancelar = erro 'cancelado', quem chama baixa o original
}

export function navegadorTocaHevc(): boolean {
  try {
    const v = document.createElement('video');
    return Boolean(
      v.canPlayType('video/mp4; codecs="hvc1.1.6.L123.B0"') ||
      v.canPlayType('video/mp4; codecs="hev1.1.6.L123.B0"') ||
      v.canPlayType('video/mp4; codecs="hvc1"')
    );
  } catch { return false; }
}

const VERT = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0.0,1.0); }`;

// Um passe só, pensado pra GPU de celular: 9 amostras da textura com
// passo de 1.6 texel (mesmo raio do antigo 5x5, ~64% menos custo —
// era gargalo a 60 apresentações/s no caminho acelerado).
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uPrev;  // quadro anterior já processado (temporal)
uniform vec2 uTexel;      // 1/tamanho da fonte
uniform vec2 uSrcSize;
uniform float uDenoise;   // 0..1
uniform float uDeblock;   // 0..1
uniform float uSharpen;   // 0..1
uniform float uDeblur;    // 0..1 desborrado multi-escala
uniform float uDeband;    // 0..1
uniform float uMicro;     // 0..0.35
uniform float uTemporal;  // 0..0.2 (0 = desligado/1º quadro)
uniform float uClarity;   // 0..0.25
in vec2 vUv;
out vec4 fragColor;
// BT.709, igual ao outro caminho: 601 aqui mudava a leitura de
// luma/máscaras entre os dois motores.
float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
void main(){
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec3 center = texture(uTex, uv).rgb;
  // Denoise/deblock preservando borda + blur pro unsharp, num laço só.
  vec3 somaSuave = vec3(0.0); float pesoSuave = 0.0;
  vec3 somaBlur = vec3(0.0); float pesoBlur = 0.0;
  vec3 minimo = center; vec3 maximo = center;
  float sigma = mix(0.015, 0.075, uDenoise);
  for(int dy=-1; dy<=1; dy++){
    for(int dx=-1; dx<=1; dx++){
      vec2 off = vec2(float(dx), float(dy)) * uTexel * 1.6;
      vec3 s = texture(uTex, uv + off).rgb;
      float dist2 = float(dx*dx + dy*dy) * 2.56;
      float wEspacial = exp(-dist2 / 4.5);
      float dif = luma(s - center);
      float wCor = exp(-(dif*dif) / (2.0*sigma*sigma));
      somaSuave += s * wEspacial * wCor;
      pesoSuave += wEspacial * wCor;
      somaBlur += s * wEspacial;
      pesoBlur += wEspacial;
      minimo = min(minimo, s); maximo = max(maximo, s);
    }
  }
  vec3 suave = somaSuave / max(pesoSuave, 1e-5);
  vec3 blur = somaBlur / max(pesoBlur, 1e-5);
  // Área plana recebe mais limpeza (é onde o bloco aparece);
  // borda forte recebe pouca (não apagar detalhe real).
  float faixa = luma(maximo - minimo); float protecaoTexto = 1.0 - smoothstep(0.18, 0.42, faixa);
  // Vizinhança larga (±3 texels): interior do traço da letra parece
  // área plana no 3x3 e recebia o filtro cheio, que esvaziava a
  // letra e franjavava a borda de verde/ciano (caso 576x576).
  vec3 nW = texture(uTex, uv + vec2(0.0, -3.0 * uTexel.y)).rgb;
  vec3 sW = texture(uTex, uv + vec2(0.0,  3.0 * uTexel.y)).rgb;
  vec3 eW = texture(uTex, uv + vec2( 3.0 * uTexel.x, 0.0)).rgb;
  vec3 wW = texture(uTex, uv + vec2(-3.0 * uTexel.x, 0.0)).rgb;
  vec3 maxW = max(center, max(max(nW, sW), max(eW, wW)));
  vec3 minW = min(center, min(min(nW, sW), min(eW, wW)));
  protecaoTexto = min(protecaoTexto, 1.0 - smoothstep(0.18, 0.42, luma(maxW - minW) * 0.85));
  float plana = 1.0 - smoothstep(0.02, 0.16, faixa);
  vec3 base = mix(center, suave, clamp(uDenoise,0.0,1.0) * mix(0.3, 1.0, plana) * protecaoTexto);
  // Deblock na grade de 8px do codec: suaviza mais só na fronteira do
  // bloco e só em área plana (borda real que cruza a grade fica).
  vec2 celula = mod(uv * uSrcSize, 8.0);
  float distGrade = min(min(celula.x, 8.0 - celula.x), min(celula.y, 8.0 - celula.y));
  float fronteira = 1.0 - smoothstep(0.0, 1.2, distGrade);
  base = mix(base, suave, clamp(uDeblock,0.0,1.0) * 0.55 * fronteira * plana * protecaoTexto);
  // Denoise temporal conservador: mistura o quadro anterior só onde
  // quase não houve movimento; movimento de verdade zera a mistura
  // (sem fantasma). Mata a cintilação de bloco entre quadros.
  if (uTemporal > 0.001) {
    vec3 anterior = texture(uPrev, vUv).rgb;
    float movimento = smoothstep(0.01, 0.05, abs(luma(base) - luma(anterior)));
    base = mix(base, anterior, uTemporal * (1.0 - movimento));
  }
  // Unsharp mask + desborrado multi-escala com trava anti-halo.
  vec3 detalheBruto = base - blur;
  float limiar = mix(0.014, 0.004, clamp(uDeblur, 0.0, 1.0));
  float detalheLuma = luma(detalheBruto); float detalheCoring = sign(detalheLuma) * max(abs(detalheLuma) - limiar, 0.0);
  float k = uSharpen * 1.55 * protecaoTexto;
  vec3 nitido = base + vec3(k * detalheCoring);
  if (uDeblur > 0.01) {
    vec3 n3 = texture(uTex, uv + vec2(0.0, -3.0 * uTexel.y)).rgb;
    vec3 s3 = texture(uTex, uv + vec2(0.0,  3.0 * uTexel.y)).rgb;
    vec3 e3 = texture(uTex, uv + vec2( 3.0 * uTexel.x, 0.0)).rgb;
    vec3 w3 = texture(uTex, uv + vec2(-3.0 * uTexel.x, 0.0)).rgb;
    vec3 blurLargo = (n3 + s3 + e3 + w3) * 0.25;
    float dLargo = luma(base - blurLargo);
    nitido += vec3(uDeblur * 0.24 * protecaoTexto * tanh(dLargo * 5.8));
  }
  // Clarity: contraste local largo só na luma, com teto baixo via tanh
  float clarityDelta = uClarity * 0.16 * protecaoTexto * tanh((luma(base) - luma(blur)) * 5.0);
  nitido += vec3(clarityDelta);
  vec3 margem = (maximo - minimo) * mix(0.10, 0.20, clamp(uDeblur, 0.0, 1.0)) + 0.006;
  nitido = clamp(nitido, minimo - margem, maximo + margem);
  // Ganho quase só de luma: clamp por canal deslocava o matiz na
  // borda (franja verde/ciano em pele/contorno). Chroma do ganho
  // entra amortecida, a cor original manda.
  vec3 ganho = nitido - base;
  nitido = base + vec3(luma(ganho)) + (ganho - vec3(luma(ganho))) * 0.35;
  float detLo = mix(0.006, 0.002, clamp(uDeblur, 0.0, 1.0));
  float detHi = mix(0.05, 0.028, clamp(uDeblur, 0.0, 1.0));
  float detalhe = smoothstep(detLo, detHi, faixa);
  vec3 col = mix(base, nitido, detalhe);
  // S-curve de contraste só na luma (por canal ela deslocava o
  // matiz e apagava cor de letra/borda).
  float forca = uMicro * 0.8;
  float y0 = luma(col);
  float y1 = mix(y0, y0*y0*(3.0-2.0*y0), clamp(forca,0.0,0.25));
  col *= y1 / max(y0, 1e-4);
  // Vibrância: cor apagada ganha mais que cor já forte.
  float l = luma(col);
  float satAtual = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
  float apagada = 1.0 - clamp(satAtual*2.4, 0.0, 1.0);
  float vib = 1.0 + uMicro * 0.9 * apagada * apagada * protecaoTexto;
  col = l + (col - l) * vib;
  // Deband só quando uDeband > 0 (não borrar vídeos desfocados).
  if (uDeband > 0.01) {
    col = mix(col, blur, plana * protecaoTexto * clamp(uDeband, 0.0, 1.0) * 0.18);
  }
  // sem lift: levantar a sombra lavava o texto escuro
  float r1 = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233))) * 43758.5453);
  float r2 = fract(sin(dot(gl_FragCoord.xy + 17.0, vec2(26.651,41.313))) * 28001.8384);
  float grao = (r1 + r2 - 1.0) / 255.0 * mix(0.4, 1.0, plana);
  col += grao;
  col = mix(center, col, protecaoTexto); fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

interface RenderizadorGL {
  desenhar: () => void;
  liberar: () => void;
  canvas: HTMLCanvasElement;
}

function criarRenderizadorGL(
  video: HTMLVideoElement, largura: number, altura: number, op: MelhorarViaVideoOpcoes,
): RenderizadorGL | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = largura; canvas.height = altura;
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
    if (!gl) return null;
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const nome = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      if (/swiftshader|llvmpipe|software/i.test(nome)) return null;
    } catch { /* mantém WebGL */ }
    const compilar = (tipo: number, fonte: string) => {
      const sh = gl.createShader(tipo)!;
      gl.shaderSource(sh, fonte); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        throw new Error('shader');
      }
      return sh;
    };
    const prog = gl.createProgram()!;
    const vs = compilar(gl.VERTEX_SHADER, VERT);
    const fs = compilar(gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    gl.useProgram(prog);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const criarTex = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    const tex = criarTex();
    const texAnterior = criarTex();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, largura, altura, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.viewport(0, 0, largura, altura);
    const u = (nome: string) => gl.getUniformLocation(prog, nome);
    const uTemporal = u('uTemporal');
    const temporal = Math.min(0.2, Math.max(0, op.temporal ?? 0.1));
    gl.uniform1i(u('uTex'), 0);
    gl.uniform1i(u('uPrev'), 1);
    gl.uniform2f(u('uTexel'), 1 / video.videoWidth, 1 / video.videoHeight);
    gl.uniform2f(u('uSrcSize'), video.videoWidth, video.videoHeight);
    gl.uniform1f(u('uDenoise'), Math.min(1, Math.max(0, op.denoise ?? 0.45)));
    gl.uniform1f(u('uDeblock'), Math.min(1, Math.max(0, op.deblock ?? 0.55)));
    gl.uniform1f(u('uSharpen'), Math.min(1, Math.max(0, op.sharpen ?? 0.6)));
    gl.uniform1f(u('uDeblur'), Math.min(1, Math.max(0, op.deblur ?? 0.35)));
    gl.uniform1f(u('uDeband'), Math.min(1, Math.max(0, op.deband ?? 0.1)));
    gl.uniform1f(u('uMicro'), Math.min(0.35, Math.max(0, op.micro ?? 0.16)));
    gl.uniform1f(u('uClarity'), Math.min(0.25, Math.max(0, op.clarity ?? 0.15)));
    gl.uniform1f(uTemporal, 0); // 1º quadro não tem anterior válido
    return {
      canvas,
      liberar: () => {
        // Sem liberar, cada melhoria vazava um contexto WebGL2 até o
        // navegador derrubar o mais antigo (podia ser o em uso).
        try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* */ }
      },
      desenhar: () => {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        // texImage2D a cada quadro (padrão pra textura de vídeo):
        // texSubImage2D com <video> falha em alguns drivers
        // (GL_INVALID_OPERATION) e congela/engasga o quadro.
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, texAnterior);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (temporal > 0.001) {
          // Guarda o quadro processado como "anterior" do próximo e só
          // então liga o temporal (nunca mistura com textura vazia).
          gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, largura, altura);
          gl.uniform1f(uTemporal, temporal);
        }
      },
    };
  } catch { return null; }
}

async function validarSaida(blob: Blob, largura: number, altura: number, duracaoFonte: number, fonte: Blob): Promise<void> { const frame = await validarFrameEnhanced(fonte, blob); if (!frame.ok) throw new Error(frame.motivo);
  const url = URL.createObjectURL(blob);
  const sonda = document.createElement('video');
  sonda.muted = true; sonda.playsInline = true; sonda.preload = 'auto';
  sonda.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('saída da melhoria não abriu')), 15_000);
      sonda.onloadedmetadata = () => { clearTimeout(timer); resolve(); };
      sonda.onerror = () => { clearTimeout(timer); reject(new Error('saída da melhoria inválida')); };
    });
    if (sonda.videoWidth !== largura || sonda.videoHeight !== altura) {
      throw new Error('saída da melhoria com dimensões erradas');
    }
    if (isFinite(sonda.duration) && sonda.duration > 0
      && Math.abs(sonda.duration - duracaoFonte) > Math.max(1, duracaoFonte * 0.05)) {
      throw new Error('saída da melhoria com duração errada');
    }
  } finally {
    sonda.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

// Bitrate de saída: alto o bastante pra melhoria não morrer na
// gravação, com teto que a galeria de celular decodifica sem travar.
// (Antes: até 16 Mbps em 1080x1920 — pico de VBR + quadro caído na
// captura = vídeo travando no aparelho.)
function bitrateSaida(largura: number, altura: number, fps: number): number {
  // 0,095 bpp, igual ao caminho WebCodecs. Antes: 0,13 bpp com piso
  // de 4 Mbps — 720x1280 saía a 4 Mbps e 1080x1440 a 6,1 Mbps pra
  // fonte de 229/531 kbps: arquivo gigante sem ganho, mais memória
  // e mais chance de a galeria engasgar no pico de VBR.
  return Math.round(Math.min(9_000_000, Math.max(1_800_000, largura * altura * fps * 0.095)));
}

// Caminho rápido: playback acelerado + WebCodecs com timestamps reais.
// O gargalo do tempo real é o relógio, não o filtro: tocando a 2x e
// carimbando cada quadro com seu mediaTime, o arquivo final tem a
// duração/fps originais e o áudio (recodificado em AAC dos samples
// originais) fica sincronizado. Proteções de qualidade:
//  - backpressure: encoder atrasado pausa o vídeo (não estoura fila);
//  - cadência: buraco entre quadros conta como quadro perdido; perdeu
//    >3% (ou entregou <97% do esperado), rejeita como 'cadencia' e
//    quem chama tenta de novo mais lento — nunca entrega picotado;
//  - aborto cedo se a queda de quadros aparecer logo no começo.
async function tentarAcelerado(
  fonte: Blob,
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  desenhar: () => void,
  outW: number,
  outH: number,
  op: MelhorarViaVideoOpcoes,
  taxa: number,
): Promise<{ blob: Blob; ext: 'mp4' } | 'cadencia' | null> {
  const W = window as any;
  if (!W.VideoEncoder || !W.VideoFrame) return null;
  const fps = Math.min(60, Math.max(12, Math.round(op.fps || 30)));
  const duracao = video.duration;
  if (!isFinite(duracao) || duracao < 4) return null; // curto: tempo real já é rápido
  // Fonte abaixo de 12fps (slideshow/mangá parado): a conta de
  // cadência trataria o intervalo legítimo entre quadros como
  // quadro perdido e rejeitaria em todas as taxas. Tempo real
  // (MediaRecorder) é o caminho honesto pra esse caso.
  if (op.fps && op.fps < 12) return null;

  // Áudio primeiro (falha rápido, antes de gastar tempo com vídeo):
  // decodifica o áudio original e exige encoder AAC se houver áudio.
  let audioBuf: AudioBuffer | null = null;
  // decodeAudioData materializa o PCM inteiro (e uma cópia do
  // arquivo): vídeo longo estoura a memória da aba no celular.
  // Acima disso, quem captura o áudio é o caminho em tempo real.
  if (op.temAudio && !op.audioSeparado && duracao > 240) return null;
  if (op.temAudio && !op.audioSeparado) {
    if (!W.AudioEncoder || !W.AudioData) return null;
    try {
      const actx = new (window.AudioContext || (window as any).webkitAudioContext)();
      audioBuf = await actx.decodeAudioData(await fonte.arrayBuffer());
      actx.close().catch(() => {});
    } catch { return null; }
    const canais = Math.min(2, audioBuf.numberOfChannels);
    const suporte = await W.AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2', sampleRate: audioBuf.sampleRate,
      numberOfChannels: canais, bitrate: 192_000,
    }).catch(() => null);
    if (!suporte?.supported) return null;
  }

  const bps = bitrateSaida(outW, outH, fps);
  let configVideo: any = null;
  for (const codec of ['avc1.640028', 'avc1.4D4028', 'avc1.42001f']) {
    // Hardware primeiro (encoder de software em 1080p+ é outro gargalo
    // que derruba quadro); sem suporte, config simples salva.
    for (const extra of [
      { hardwareAcceleration: 'prefer-hardware', latencyMode: 'quality', bitrateMode: 'variable' },
      {},
    ]) {
      const cfg = { codec, width: outW, height: outH, bitrate: bps, framerate: fps, ...extra };
      const suporte = await W.VideoEncoder.isConfigSupported(cfg).catch(() => null);
      if (suporte?.supported) { configVideo = suporte.config || cfg; break; }
    }
    if (configVideo) break;
  }
  if (!configVideo) return null;

  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  const canais = audioBuf ? Math.min(2, audioBuf.numberOfChannels) : 0;
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: outW, height: outH },
    ...(audioBuf ? { audio: { codec: 'aac', sampleRate: audioBuf.sampleRate, numberOfChannels: canais } } : {}),
    fastStart: 'in-memory',
    // Primeiro quadro pode não ser t=0 (mediaTime da apresentação).
    firstTimestampBehavior: 'offset',
  } as any);
  let erroEncode: Error | null = null;
  const videoEncoder = new W.VideoEncoder({
    output: (chunk: any, meta: any) => muxer.addVideoChunk(chunk, meta),
    error: (e: Error) => { erroEncode = e; },
  });
  videoEncoder.configure(configVideo);

  let codificados = 0;
  let ultimoTs = -1;
  let ultimoMt = -1;
  let perdidos = 0;
  const intervalo = 1 / fps;
  let abortar = false;
  try {
    video.muted = true;
    video.playbackRate = taxa;
    video.currentTime = 0;
    await Promise.race([
      video.play(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('vídeo não começou a tocar na melhoria')), 10_000)),
    ]);
    await new Promise<void>((resolve, reject) => {
      let paradoDesde = performance.now();
      let ultimoTempo = -1;
      // Vigia fora do tick: se o requestVideoFrameCallback parar de
      // disparar (aba oculta, pausa do backpressure), a checagem
      // dentro do tick nunca roda e a melhoria pendura pra sempre.
      const vigia = setInterval(() => {
        if (performance.now() - paradoDesde > 15_000) {
          clearInterval(vigia);
          reject(new Error('vídeo travou na melhoria'));
        }
      }, 1000);
      const encerrar = (fn: () => void) => { clearInterval(vigia); fn(); };
      const tick = (_agora?: number, meta?: any) => {
        if (op.signal?.aborted) { video.pause(); return encerrar(() => reject(new Error('cancelado'))); }
        if (erroEncode) return encerrar(() => reject(erroEncode));
        const mt = meta?.mediaTime ?? video.currentTime;
        desenhar();
        const ts = Math.round(mt * 1_000_000);
        if (ts > ultimoTs) {
          // Buraco maior que 1,6 quadro = apresentação pulou quadro(s):
          // conta os perdidos pra validar a cadência no fim (e abortar
          // cedo). É isso que fazia o melhorado sair travando.
          if (ultimoMt >= 0) {
            const buraco = mt - ultimoMt;
            if (buraco > intervalo * 1.6) perdidos += Math.max(1, Math.round(buraco / intervalo) - 1);
          }
          ultimoMt = mt;
          const frame = new W.VideoFrame(canvas, {
            timestamp: ts, duration: Math.round(1_000_000 / fps),
            // BT.709 limited: sem isso sai pc/sRGB e player Android
            // lê errado (mancha verde, medido 30/12/2026).
            colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
          });
          videoEncoder.encode(frame, { keyFrame: codificados % (fps * 2) === 0 });
          frame.close();
          codificados++;
          ultimoTs = ts;
        }
        op.onProgress?.(Math.min(95, Math.round((mt / duracao) * 95)));
        if (mt !== ultimoTempo) { ultimoTempo = mt; paradoDesde = performance.now(); }
        // Queda de quadros cedo = aparelho não segura a taxa: aborta e
        // quem chama tenta mais lento em vez de entregar picotado.
        if (mt > 2 && perdidos > Math.max(8, mt * fps * 0.05)) { abortar = true; return encerrar(resolve); }
        if (video.ended || mt >= duracao - 0.05) return encerrar(resolve);
        if (performance.now() - paradoDesde > 15_000) return encerrar(() => reject(new Error('vídeo travou na melhoria')));
        const agendar = () => {
          const rvfc = (video as any).requestVideoFrameCallback;
          if (rvfc) rvfc.call(video, tick); else requestAnimationFrame(() => tick());
        };
        // Backpressure com verificação de abort/erro (evita loop infinito).
        if (videoEncoder.encodeQueueSize > 4) {
          video.pause();
          const esperaDesde = performance.now();
          const esperar = () => {
            if (op.signal?.aborted) return encerrar(() => reject(new Error('cancelado')));
            if (erroEncode) return encerrar(() => reject(erroEncode));
            // Encoder que nunca drena não pode segurar o download:
            // 15s de fila cheia = desiste deste caminho.
            if (performance.now() - esperaDesde > 15_000) {
              return encerrar(() => reject(new Error('encoder travou na melhoria')));
            }
            paradoDesde = performance.now(); // pausa do backpressure não é travamento
            if (videoEncoder.state !== 'configured' || videoEncoder.encodeQueueSize <= 2) {
              video.play().catch(() => {});
              agendar();
            } else {
              setTimeout(esperar, 20);
            }
          };
          esperar();
        } else agendar();
      };
      const rvfc = (video as any).requestVideoFrameCallback;
      if (rvfc) rvfc.call(video, tick); else requestAnimationFrame(() => tick());
    });
  } finally {
    video.pause();
    video.playbackRate = 1;
  }
  if (abortar) { try { if (videoEncoder.state !== 'closed') videoEncoder.close(); } catch {} return 'cadencia'; }
  if (erroEncode) { try { if (videoEncoder.state !== 'closed') videoEncoder.close(); } catch {} return null; }
  // Garantia de cadência: faltou quadro = vídeo travando na galeria.
  // (Antes aceitava 88% dos quadros — 12% de buraco é travamento
  // visível.) Rejeita como 'cadencia' pra tentar de novo mais lento.
  const esperados = Math.round(duracao * fps);
  if (codificados < esperados * 0.97 || perdidos > esperados * 0.03) {
    try { if (videoEncoder.state !== 'closed') videoEncoder.close(); } catch {}
    return 'cadencia';
  }
  if (videoEncoder.state === 'configured') await videoEncoder.flush();
  if (videoEncoder.state !== 'closed') videoEncoder.close();
  if (erroEncode) return null;

  if (audioBuf) {
    const audioEncoder = new W.AudioEncoder({
      output: (chunk: any, meta: any) => muxer.addAudioChunk(chunk, meta),
      error: (e: Error) => { erroEncode = e; },
    });
    audioEncoder.configure({
      codec: 'mp4a.40.2', sampleRate: audioBuf.sampleRate,
      numberOfChannels: canais, bitrate: 192_000,
    });
    const totalAmostras = Math.min(audioBuf.length, Math.floor(duracao * audioBuf.sampleRate));
    const bloco = 1024;
    try {
      for (let inicio = 0; inicio < totalAmostras; inicio += bloco) {
        if (op.signal?.aborted) throw new Error('cancelado');
        if (erroEncode) return null;
        const qtd = Math.min(bloco, totalAmostras - inicio);
        const dados = new Float32Array(qtd * canais);
        for (let c = 0; c < canais; c++) {
          dados.set(audioBuf.getChannelData(c).subarray(inicio, inicio + qtd), c * qtd);
        }
        const audioData = new W.AudioData({
          format: 'f32-planar', sampleRate: audioBuf.sampleRate,
          numberOfFrames: qtd, numberOfChannels: canais,
          timestamp: Math.round((inicio / audioBuf.sampleRate) * 1_000_000),
          data: dados,
        });
        audioEncoder.encode(audioData);
        audioData.close();
        if (audioEncoder.encodeQueueSize > 50) await new Promise((r) => setTimeout(r, 5));
      }
      if (erroEncode) return null;
      if (audioEncoder.state === 'configured') await audioEncoder.flush();
    } finally {
      try { if (audioEncoder.state !== 'closed') audioEncoder.close(); } catch {}
    }
    if (erroEncode) return null;
  }

  muxer.finalize();
  const blob = new Blob([(muxer.target as any).buffer], { type: 'video/mp4' });
  if (blob.size < 20_000) return null;
  await validarSaida(blob, outW, outH, duracao, fonte); op.onProgress?.(99);
  return { blob, ext: 'mp4' };
}

export async function melhorarViaElementoVideo(
  fonte: Blob,
  op: MelhorarViaVideoOpcoes = {},
): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder indisponível');
  const url = URL.createObjectURL(fonte);
  const video = document.createElement('video');
  video.src = url;
  video.playsInline = true;
  video.muted = true; // autoplay garantido; áudio vai pelo WebAudio abaixo
  video.preload = 'auto';
  let glRef: RenderizadorGL | null = null;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('vídeo não carregou')), 20_000);
      video.onloadedmetadata = () => { clearTimeout(timer); resolve(); };
      video.onerror = () => { clearTimeout(timer); reject(new Error('navegador não decodifica este vídeo')); };
    });
    const W = video.videoWidth, H = video.videoHeight;
    if (!W || !H || !isFinite(video.duration) || video.duration <= 0) {
      throw new Error('dimensões/duração inválidas');
    }
    // Upscale com teto de pixels: 1.5x em vídeo ~1.2 Mpx (1620x1650),
    // menos em vídeo maior, pra GPU do celular segurar tempo real.
    const pixels = W * H;
    const tetoEscala = pixels <= 1_300_000 ? 1.25 : pixels <= 2_200_000 ? 1.125 : 1;
    const escala = Math.max(1, Math.min(op.escala ?? 1.25, tetoEscala));
    const outW = Math.round(W * escala) & ~1;
    const outH = Math.round(H * escala) & ~1;

    const gl = criarRenderizadorGL(video, outW, outH, op);
    glRef = gl;
    let canvas: HTMLCanvasElement;
    let desenhar: () => void;
    if (gl) {
      canvas = gl.canvas; desenhar = gl.desenhar;
    } else {
      // Reserva canvas 2D reforçada: contraste/cor fortes + mistura
      // suavizada menor (não apagar o que o contraste realçou).
      canvas = document.createElement('canvas');
      canvas.width = outW; canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas indisponível');
      const suave = document.createElement('canvas');
      suave.width = Math.max(2, W >> 1); suave.height = Math.max(2, H >> 1);
      const sctx = suave.getContext('2d');
      const mistura = Math.min(0.3, 0.08 + (op.deblock ?? 0.5) * 0.22);
      const contraste = 1 + (op.micro ?? 0.16) * 0.9 + (op.sharpen ?? 0.6) * 0.12;
      const saturacao = 1 + (op.micro ?? 0.16) * 1.1;
      desenhar = () => {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.filter = `contrast(${contraste.toFixed(3)}) saturate(${saturacao.toFixed(3)})`;
        ctx.globalAlpha = 1;
        ctx.drawImage(video, 0, 0, outW, outH);
        if (sctx) {
          sctx.drawImage(video, 0, 0, suave.width, suave.height);
          ctx.globalAlpha = mistura;
          ctx.drawImage(suave, 0, 0, outW, outH);
          ctx.globalAlpha = 1;
        }
        ctx.filter = 'none';
      };
    }
    desenhar();

    const voltarInicio = async () => {
      if (video.currentTime <= 0.05) return;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 2000);
        const done = () => { clearTimeout(timer); video.removeEventListener('seeked', done); resolve(); };
        video.addEventListener('seeked', done, { once: true });
        video.currentTime = 0;
      });
    };
    // Taxa inicial pelo tamanho: 2x só em vídeo pequeno (<=720p aprox.).
    // 1080x1920 a 2x exige apresentar 60 quadros/s decodificando HEVC +
    // shader + encoder ao mesmo tempo — o celular pula quadro e o
    // melhorado sai travando. Grande vai em tempo real; se mesmo assim
    // cair quadro, tenta 0,5x (timestamps reais preservam duração/fps).
    const fpsFonte0 = Math.min(60, Math.max(12, Math.round(op.fps || 30)));
    // 2x só em vídeo realmente pequeno: 720x1280 a 2x já derrubava
    // quadro no aparelho médio e a tentativa inteira era refeita a
    // 1x (tempo dobrado). 576x1024 segue a 2x.
    let taxa = fpsFonte0 <= 30 && pixels <= 700_000 ? 2 : 1;
    for (;;) {
      const tentativa = await tentarAcelerado(fonte, video, canvas, desenhar, outW, outH, op, taxa)
        .catch((e) => { if (op.signal?.aborted) throw e; return null; });
      if (tentativa && tentativa !== 'cadencia') return tentativa;
      // Mais lento até 0,25x, sem prender o usuário: a próxima
      // tentativa não pode passar de ~45s de processamento.
      if (tentativa !== 'cadencia' || taxa <= 0.25 || video.duration / (taxa / 2) > 45) break;
      taxa /= 2;
      await voltarInicio();
    }
    await voltarInicio();

    // Grava na taxa da fonte: forçar 60fps numa fonte de 30 só dobra o
    // trabalho do encoder com quadro repetido (era parte da demora).
    const fpsFonte = Math.min(60, Math.max(12, Math.round(op.fps || 30)));
    // captureStream(0) + requestFrame(): o gravador carimba o quadro
    // quando ele é desenhado de verdade, sem o relógio amostrar o
    // canvas e duplicar quadro (outra fonte de travamento).
    let stream = (canvas as any).captureStream(0) as MediaStream;
    const trilhaVideo = stream.getVideoTracks()[0] as any;
    const pedirQuadro = typeof trilhaVideo?.requestFrame === 'function'
      ? () => { try { trilhaVideo.requestFrame(); } catch { /* segue */ } }
      : null;
    if (!pedirQuadro) {
      stream.getTracks().forEach((t) => t.stop());
      stream = (canvas as any).captureStream(fpsFonte) as MediaStream;
    }
    let audioCtx: AudioContext | null = null;
    let audioRoteado = false;
    let recorder: MediaRecorder | null = null;
    try {
      if (!op.audioSeparado) try {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        audioCtx = new AC();
        await audioCtx.resume().catch(() => {});
        video.muted = false; // fonte WebAudio não sai no alto-falante (sem destino)
        const origem = audioCtx.createMediaElementSource(video);
        const destino = audioCtx.createMediaStreamDestination();
        origem.connect(destino);
        destino.stream.getAudioTracks().forEach((t) => { stream.addTrack(t); audioRoteado = true; });
      } catch {
        if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
      }
      // Fonte com áudio e saída muda = melhoria inválida: rejeita pra quem
      // chama cair no próximo caminho/original, nunca entregar mudo.
      if (op.temAudio && !op.audioSeparado && !audioRoteado) throw new Error('áudio não capturável neste navegador');

      const mime = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
        .find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const ext = mime.includes('mp4') ? 'mp4' : 'webm';
      const bps = bitrateSaida(outW, outH, fpsFonte);
      recorder = new MediaRecorder(stream, mime
        ? { mimeType: mime, videoBitsPerSecond: bps, audioBitsPerSecond: 192_000 }
        : { videoBitsPerSecond: bps });
      const pedacos: Blob[] = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) pedacos.push(e.data); };
      const terminado = new Promise<void>((resolve) => { recorder!.onstop = () => resolve(); });

      recorder.start(500);
      await video.play();
      await new Promise<void>((resolve, reject) => {
        let ultimoTempo = -1;
        let paradoDesde = performance.now();
        const tick = () => {
          desenhar();
          pedirQuadro?.();
          op.onProgress?.(Math.min(99, Math.round((video.currentTime / video.duration) * 100)));
          if (video.currentTime !== ultimoTempo) { ultimoTempo = video.currentTime; paradoDesde = performance.now(); }
          if (op.signal?.aborted) { video.pause(); return reject(new Error('cancelado')); }
          if (video.ended || video.currentTime >= video.duration - 0.05) return resolve();
          if (performance.now() - paradoDesde > 15_000) return reject(new Error('vídeo travou na melhoria'));
          const rvfc = (video as any).requestVideoFrameCallback;
          if (rvfc) rvfc.call(video, tick); else requestAnimationFrame(tick);
        };
        tick();
      });
      video.pause();
      if (recorder.state !== 'inactive') recorder.stop(); await terminado; const blob = new Blob(pedacos, { type: mime || 'video/webm' });
      if (blob.size < 20_000) throw new Error('gravação da melhoria saiu vazia');
      await validarSaida(blob, outW, outH, video.duration, fonte); op.onProgress?.(99);
      return { blob, ext: ext as 'mp4' | 'webm' };
    } finally {
      try { video.pause(); } catch {}
      try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch {}
      try { stream.getTracks().forEach((t) => t.stop()); } catch {}
      if (audioCtx) audioCtx.close().catch(() => {});
    }
  } finally {
    try { glRef?.liberar(); } catch { /* */ }
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}
