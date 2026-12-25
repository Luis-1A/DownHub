// Validação obrigatória do enhanced: compara frames da fonte e da saída
// antes de entregar. Se o texto escuro sumiu, se surgiu fringe verde/ciano
// ou se a energia de borda caiu demais, o enhanced é rejeitado e quem
// chamou entrega o original rotulado como original.

export interface ResultadoValidacaoFrame {
  ok: boolean;
  motivo: string;
}

interface Metricas {
  textoEscuro: number;
  fringeVerde: number;
  energiaBorda: number;
}

function carregarVideo(blob: Blob): Promise<{ video: HTMLVideoElement; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    const timer = window.setTimeout(() => reject(new Error('timeout ao carregar vídeo para validação')), 10000);
    video.onloadedmetadata = () => { window.clearTimeout(timer); resolve({ video, url }); };
    video.onerror = () => { window.clearTimeout(timer); reject(new Error('não foi possível ler vídeo para validação')); };
    video.src = url;
  });
}

function buscar(video: HTMLVideoElement, tempo: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout ao buscar frame para validação')), 8000);
    video.onseeked = () => { window.clearTimeout(timer); resolve(); };
    video.onerror = () => { window.clearTimeout(timer); reject(new Error('erro ao buscar frame para validação')); };
    video.currentTime = tempo;
  });
}

function medir(dados: Uint8ClampedArray, largura: number, altura: number): Metricas {
  const total = largura * altura;
  const luma = new Float32Array(total);
  let texto = 0;
  let fringe = 0;
  for (let i = 0; i < total; i++) {
    const r = dados[i * 4];
    const g = dados[i * 4 + 1];
    const b = dados[i * 4 + 2];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    luma[i] = l;
    if (l < 64) texto++;
    if (g > r + 28 && g > b + 18) fringe++;
  }
  let borda = 0;
  let amostras = 0;
  for (let y = 0; y < altura - 1; y++) {
    for (let x = 0; x < largura - 1; x++) {
      const i = y * largura + x;
      borda += Math.abs(luma[i + 1] - luma[i]) + Math.abs(luma[i + largura] - luma[i]);
      amostras++;
    }
  }
  return {
    textoEscuro: texto / total,
    fringeVerde: fringe / total,
    energiaBorda: amostras ? borda / amostras : 0,
  };
}

async function capturar(video: HTMLVideoElement, tempo: number, canvas: HTMLCanvasElement): Promise<Metricas> {
  await buscar(video, tempo);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('canvas indisponível para validação');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const imagem = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return medir(imagem.data, canvas.width, canvas.height);
}

export async function validarFrameEnhanced(fonte: Blob, saida: Blob): Promise<ResultadoValidacaoFrame> {
  let a: { video: HTMLVideoElement; url: string } | null = null;
  let b: { video: HTMLVideoElement; url: string } | null = null;
  try {
    a = await carregarVideo(fonte);
    b = await carregarVideo(saida);
    const duracao = Math.min(a.video.duration, b.video.duration);
    if (!Number.isFinite(duracao) || duracao <= 0) throw new Error('duração inválida para validação');
    const largura = 320;
    const altura = Math.max(2, Math.round((largura * a.video.videoHeight) / Math.max(1, a.video.videoWidth)));
    const canvas = document.createElement('canvas');
    canvas.width = largura;
    canvas.height = altura;
    const somar = (m: Metricas, n: Metricas): Metricas => ({
      textoEscuro: m.textoEscuro + n.textoEscuro,
      fringeVerde: m.fringeVerde + n.fringeVerde,
      energiaBorda: m.energiaBorda + n.energiaBorda,
    });
    let fonteM: Metricas = { textoEscuro: 0, fringeVerde: 0, energiaBorda: 0 };
    let saidaM: Metricas = { textoEscuro: 0, fringeVerde: 0, energiaBorda: 0 };
    const fracoes = [0.25, 0.5, 0.75];
    for (const fracao of fracoes) {
      const tempo = Math.min(duracao - 0.05, Math.max(0.05, duracao * fracao));
      fonteM = somar(fonteM, await capturar(a.video, tempo, canvas));
      saidaM = somar(saidaM, await capturar(b.video, tempo, canvas));
    }
    const n = fracoes.length;
    fonteM = { textoEscuro: fonteM.textoEscuro / n, fringeVerde: fonteM.fringeVerde / n, energiaBorda: fonteM.energiaBorda / n };
    saidaM = { textoEscuro: saidaM.textoEscuro / n, fringeVerde: saidaM.fringeVerde / n, energiaBorda: saidaM.energiaBorda / n };
    if (fonteM.textoEscuro > 0.001 && saidaM.textoEscuro < fonteM.textoEscuro * 0.75) {
      return { ok: false, motivo: 'enhanced rejeitado: pixels de texto escuro abaixo de 75% da fonte' };
    }
    if (saidaM.fringeVerde > fonteM.fringeVerde + 0.002) {
      return { ok: false, motivo: 'enhanced rejeitado: fringe verde acima da fonte + 0,002' };
    }
    if (fonteM.energiaBorda > 0 && saidaM.energiaBorda < fonteM.energiaBorda * 0.7) {
      return { ok: false, motivo: 'enhanced rejeitado: energia de borda abaixo de 70% da fonte' };
    }
    return { ok: true, motivo: 'frame validado contra a fonte' };
  } catch (erro) {
    const detalhe = erro instanceof Error ? erro.message : String(erro);
    return { ok: false, motivo: 'enhanced rejeitado: não foi possível validar o frame (' + detalhe + ')' };
  } finally {
    if (a) { a.video.removeAttribute('src'); URL.revokeObjectURL(a.url); }
    if (b) { b.video.removeAttribute('src'); URL.revokeObjectURL(b.url); }
  }
}
