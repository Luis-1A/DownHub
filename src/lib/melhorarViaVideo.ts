// Melhoria de qualidade via elemento <video> + canvas + MediaRecorder.
//
// Por que existe: o WebCodecs de muitos navegadores não decodifica HEVC
// (ex.: Chromium), mas o player do aparelho costuma decodificar por
// hardware. Este caminho toca o vídeo (mudo pra pessoa, som capturado),
// limpa blocos/ruído com mistura suavizada, realça contraste/cor/nitidez
// percebida e grava em bitrate alto. Tempo real: um vídeo de 60s leva
// ~60s. Se qualquer etapa falhar, lança erro e quem chama tenta o
// próximo caminho — o download original nunca é impedido.
export interface MelhorarViaVideoOpcoes {
  denoise?: number;   // 0..1
  deblock?: number;   // 0..1
  sharpen?: number;   // 0..1 (realce via contraste local aproximado)
  micro?: number;     // 0..0.35 contraste/cor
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

export async function melhorarViaElementoVideo(
  fonte: Blob,
  op: MelhorarViaVideoOpcoes = {},
): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder indisponível');
  const url = URL.createObjectURL(fonte);
  const video = document.createElement('video');
  video.src = url;
  video.playsInline = true;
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
    const canvas = document.createElement('canvas');
    canvas.width = W & ~1; canvas.height = H & ~1;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas indisponível');
    // Camada suavizada (metade da resolução) pra misturar e apagar bloco.
    const suave = document.createElement('canvas');
    suave.width = Math.max(2, W >> 1); suave.height = Math.max(2, H >> 1);
    const sctx = suave.getContext('2d');
    const mistura = Math.min(0.45, 0.15 + (op.deblock ?? 0.4) * 0.35 + (op.denoise ?? 0.35) * 0.2);
    const contraste = 1 + (op.micro ?? 0.12) * 0.45 + (op.sharpen ?? 0.45) * 0.04;
    const saturacao = 1 + (op.micro ?? 0.12) * 0.5;
    const desenhar = () => {
      ctx.filter = `contrast(${contraste.toFixed(3)}) saturate(${saturacao.toFixed(3)})`;
      ctx.globalAlpha = 1;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      if (sctx) {
        sctx.drawImage(video, 0, 0, suave.width, suave.height);
        ctx.globalAlpha = mistura;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(suave, 0, 0, canvas.width, canvas.height);
        ctx.globalAlpha = 1;
      }
      ctx.filter = 'none';
    };
    desenhar();

    const stream = (canvas as any).captureStream(60) as MediaStream;
    // Som: captura do próprio vídeo sem tocar no alto-falante.
    let audioCtx: AudioContext | null = null;
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      audioCtx = new AC();
      const origem = audioCtx.createMediaElementSource(video);
      const destino = audioCtx.createMediaStreamDestination();
      origem.connect(destino);
      destino.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch { audioCtx = null; }

    const mime = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
      .find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    // Bitrate alto: a melhoria não pode ser estrangulada na gravação.
    const bps = Math.round(Math.min(16_000_000, Math.max(4_000_000, W * H * 6)));
    const recorder = new MediaRecorder(stream, mime
      ? { mimeType: mime, videoBitsPerSecond: bps, audioBitsPerSecond: 160_000 }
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
    op.onProgress?.(100);
    return { blob, ext: ext as 'mp4' | 'webm' };
  } finally {
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}
