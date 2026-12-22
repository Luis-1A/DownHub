// Melhoria de qualidade via elemento <video> + WebGL2 + MediaRecorder.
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
// Grava em bitrate alto. Tempo real: vídeo de 60s leva ~60s. Sem WebGL2,
// cai pra canvas 2D reforçado. Se tudo falhar, lança erro e quem chama
// tenta o próximo caminho — o download original nunca é impedido.
export interface MelhorarViaVideoOpcoes {
  denoise?: number;   // 0..1
  deblock?: number;   // 0..1
  sharpen?: number;   // 0..1
  micro?: number;     // 0..0.35 contraste/cor
  escala?: number;    // upscale desejado (ex.: 1.5)
  temporal?: number;  // 0..0.2 denoise temporal leve (sem movimento)
  clarity?: number;   // 0..0.25 contraste local largo, teto baixo
  temAudio?: boolean; // fonte tem áudio: saída muda é rejeitada
  onProgress?: (pct: number) => void;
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

// Um passe só, pensado pra GPU de celular: 25 amostras da textura
// (denoise 5x5 reaproveitado como blur do unsharp).
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uPrev;  // quadro anterior já processado (temporal)
uniform vec2 uTexel;      // 1/tamanho da fonte
uniform vec2 uSrcSize;
uniform float uDenoise;   // 0..1
uniform float uDeblock;   // 0..1
uniform float uSharpen;   // 0..1
uniform float uMicro;     // 0..0.35
uniform float uTemporal;  // 0..0.2 (0 = desligado/1º quadro)
uniform float uClarity;   // 0..0.25
in vec2 vUv;
out vec4 fragColor;
float luma(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
void main(){
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec3 center = texture(uTex, uv).rgb;
  // Denoise/deblock preservando borda + blur pro unsharp, num laço só.
  vec3 somaSuave = vec3(0.0); float pesoSuave = 0.0;
  vec3 somaBlur = vec3(0.0); float pesoBlur = 0.0;
  vec3 minimo = center; vec3 maximo = center;
  float sigma = mix(0.015, 0.055, uDenoise);
  for(int dy=-2; dy<=2; dy++){
    for(int dx=-2; dx<=2; dx++){
      vec2 off = vec2(float(dx), float(dy)) * uTexel;
      vec3 s = texture(uTex, uv + off).rgb;
      float dist2 = float(dx*dx + dy*dy);
      float wEspacial = exp(-dist2 / 4.5);
      float dif = luma(s - center);
      float wCor = exp(-(dif*dif) / (2.0*sigma*sigma));
      somaSuave += s * wEspacial * wCor;
      pesoSuave += wEspacial * wCor;
      somaBlur += s * wEspacial;
      pesoBlur += wEspacial;
      if(abs(dx) <= 1 && abs(dy) <= 1){
        minimo = min(minimo, s); maximo = max(maximo, s);
      }
    }
  }
  vec3 suave = somaSuave / max(pesoSuave, 1e-5);
  vec3 blur = somaBlur / max(pesoBlur, 1e-5);
  // Área plana recebe mais limpeza (é onde o bloco aparece);
  // borda forte recebe pouca (não apagar detalhe real).
  float faixa = luma(maximo - minimo);
  float plana = 1.0 - smoothstep(0.02, 0.16, faixa);
  vec3 base = mix(center, suave, clamp(uDenoise,0.0,1.0) * mix(0.35, 0.9, plana));
  // Deblock na grade de 8px do codec: suaviza mais só na fronteira do
  // bloco e só em área plana (borda real que cruza a grade fica).
  vec2 celula = mod(uv * uSrcSize, 8.0);
  float distGrade = min(min(celula.x, 8.0 - celula.x), min(celula.y, 8.0 - celula.y));
  float fronteira = 1.0 - smoothstep(0.0, 1.2, distGrade);
  base = mix(base, suave, clamp(uDeblock,0.0,1.0) * 0.35 * fronteira * plana);
  // Denoise temporal conservador: mistura o quadro anterior só onde
  // quase não houve movimento; movimento de verdade zera a mistura
  // (sem fantasma). Mata a cintilação de bloco entre quadros.
  if (uTemporal > 0.001) {
    vec3 anterior = texture(uPrev, vUv).rgb;
    float movimento = smoothstep(0.01, 0.05, abs(luma(base) - luma(anterior)));
    base = mix(base, anterior, uTemporal * (1.0 - movimento));
  }
  // Unsharp mask de verdade, forte, com trava anti-halo:
  // nunca passa muito além da faixa de cor que já existia no entorno.
  // Coring: detalhe miúdo (ruído de compressão) é descartado antes do
  // ganho; só borda de verdade é realçada.
  vec3 detalheBruto = base - blur;
  float limiar = 0.008;
  vec3 detalheCoring = sign(detalheBruto) * max(abs(detalheBruto) - limiar, 0.0);
  float k = uSharpen * 1.9;
  vec3 nitido = base + k * detalheCoring;
  // Clarity: contraste local largo só na luma, com teto baixo via tanh
  // (ajuda a melhora a aparecer sem virar halo largo nem franja de cor).
  float clarityDelta = uClarity * 0.16 * tanh((luma(base) - luma(blur)) * 6.0);
  nitido += clarityDelta;
  vec3 margem = (maximo - minimo) * 0.35 + 0.012;
  nitido = clamp(nitido, minimo - margem, maximo + margem);
  // Só realça onde há detalhe; área plana fica limpa, sem ruído novo.
  float detalhe = smoothstep(0.006, 0.05, faixa);
  vec3 col = mix(base, nitido, detalhe);
  // S-curve de contraste (sobe meio-tom, protege preto/branco).
  float forca = uMicro * 1.6;
  col = mix(col, col*col*(3.0-2.0*col), clamp(forca,0.0,0.55));
  // Vibrância: cor apagada ganha mais que cor já forte.
  float l = luma(col);
  float satAtual = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
  float vib = 1.0 + uMicro * 1.5 * (1.0 - clamp(satAtual*2.2, 0.0, 1.0));
  col = l + (col - l) * vib;
  // Dither fino: quebra o banding típico de vídeo a 1 Mbps.
  float ruido = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233))) * 43758.5453);
  col += (ruido - 0.5) / 255.0 * 1.6;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

interface RenderizadorGL {
  desenhar: () => void;
  canvas: HTMLCanvasElement;
}

function criarRenderizadorGL(
  video: HTMLVideoElement, largura: number, altura: number, op: MelhorarViaVideoOpcoes,
): RenderizadorGL | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = largura; canvas.height = altura;
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: false });
    if (!gl) return null;
    const compilar = (tipo: number, fonte: string) => {
      const sh = gl.createShader(tipo)!;
      gl.shaderSource(sh, fonte); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('shader');
      return sh;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compilar(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compilar(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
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
    gl.uniform1f(u('uMicro'), Math.min(0.35, Math.max(0, op.micro ?? 0.16)));
    gl.uniform1f(u('uClarity'), Math.min(0.25, Math.max(0, op.clarity ?? 0.15)));
    gl.uniform1f(uTemporal, 0); // 1º quadro não tem anterior válido
    let alocada = false;
    return {
      canvas,
      desenhar: () => {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        if (!alocada) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
          alocada = true;
        } else {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
        }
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

async function validarSaida(blob: Blob, largura: number, altura: number, duracaoFonte: number): Promise<void> {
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
      && Math.abs(sonda.duration - duracaoFonte) > Math.max(2, duracaoFonte * 0.08)) {
      throw new Error('saída da melhoria com duração errada');
    }
  } finally {
    sonda.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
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
    const tetoEscala = pixels <= 1_300_000 ? 1.5 : pixels <= 2_200_000 ? 1.25 : 1;
    const escala = Math.max(1, Math.min(op.escala ?? 1.5, tetoEscala));
    const outW = Math.round(W * escala) & ~1;
    const outH = Math.round(H * escala) & ~1;

    const gl = criarRenderizadorGL(video, outW, outH, op);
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

    const stream = (canvas as any).captureStream(60) as MediaStream;
    let audioCtx: AudioContext | null = null;
    let audioRoteado = false;
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      audioCtx = new AC();
      await audioCtx.resume().catch(() => {});
      video.muted = false; // fonte WebAudio não sai no alto-falante (sem destino)
      const origem = audioCtx.createMediaElementSource(video);
      const destino = audioCtx.createMediaStreamDestination();
      origem.connect(destino);
      destino.stream.getAudioTracks().forEach((t) => { stream.addTrack(t); audioRoteado = true; });
    } catch { audioCtx = null; }
    // Fonte com áudio e saída muda = melhoria inválida: rejeita pra quem
    // chama cair no próximo caminho/original, nunca entregar mudo.
    if (op.temAudio && !audioRoteado) throw new Error('áudio não capturável neste navegador');

    const mime = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
      .find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    // Bitrate bem alto: a melhoria não pode morrer na gravação.
    const bps = Math.round(Math.min(16_000_000, Math.max(6_000_000, outW * outH * 30 * 0.2)));
    const recorder = new MediaRecorder(stream, mime
      ? { mimeType: mime, videoBitsPerSecond: bps, audioBitsPerSecond: 192_000 }
      : { videoBitsPerSecond: bps });
    const pedacos: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size > 0) pedacos.push(e.data); };
    const terminado = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });

    recorder.start(500);
    await video.play();
    await new Promise<void>((resolve, reject) => {
      let ultimoTempo = -1;
      let paradoDesde = performance.now();
      const tick = () => {
        desenhar();
        op.onProgress?.(Math.min(99, Math.round((video.currentTime / video.duration) * 100)));
        if (video.currentTime !== ultimoTempo) { ultimoTempo = video.currentTime; paradoDesde = performance.now(); }
        if (video.ended || video.currentTime >= video.duration - 0.05) return resolve();
        if (performance.now() - paradoDesde > 15_000) return reject(new Error('vídeo travou na melhoria'));
        const rvfc = (video as any).requestVideoFrameCallback;
        if (rvfc) rvfc.call(video, tick); else requestAnimationFrame(tick);
      };
      tick();
    });
    video.pause();
    recorder.stop();
    await terminado;
    if (audioCtx) audioCtx.close().catch(() => {});
    const blob = new Blob(pedacos, { type: mime || 'video/webm' });
    if (blob.size < 100_000) throw new Error('gravação da melhoria saiu vazia');
    // Validação da saída: dimensões certas e duração plausível. WebM do
    // MediaRecorder pode vir com duration=Infinity — isso não é
    // corrupção; só rejeita duração finita muito fora do esperado.
    await validarSaida(blob, outW, outH, video.duration);
    op.onProgress?.(100);
    return { blob, ext: ext as 'mp4' | 'webm' };
  } finally {
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}
