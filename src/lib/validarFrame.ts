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
  mediaR: number;
  mediaG: number;
  mediaB: number;
  mediaLuma: number;
  mediaSat: number;
  /** fração escura por tile 4x8 (texto local some na média global) */
  tilesDark: number[];
  tilesSat: number[];
  tilesFringe: number[];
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
  // Buscar o tempo em que o vídeo já está pode não disparar
  // 'seeked' (vídeo curto, frações coladas no clamp): sem esta
  // saída a validação estourava 8s e rejeitava enhanced bom.
  if (video.readyState >= 2 && Math.abs(video.currentTime - tempo) < 0.02) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      // Com quadro decodificado na mão, timeout de seek não é motivo
      // pra rejeitar: mede o quadro atual.
      if (video.readyState >= 2) resolve();
      else reject(new Error('timeout ao buscar frame para validação'));
    }, 4000);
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
  let somaR = 0;
  let somaG = 0;
  let somaB = 0;
  let somaSat = 0;
  const tilesDark = new Array(32).fill(0);
  const tilesSat = new Array(32).fill(0);
  const tilesFringe = new Array(32).fill(0);
  const tilesN = new Array(32).fill(0);
  for (let i = 0; i < total; i++) {
    const r = dados[i * 4];
    const g = dados[i * 4 + 1];
    const b = dados[i * 4 + 2];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    luma[i] = l;
    somaR += r; somaG += g; somaB += b;
    const satPx = Math.max(r, g, b) - Math.min(r, g, b);
    somaSat += satPx;
    if (l < 64) texto++;
    if (g > r + 28 && g > b + 18) fringe++;
    const tx = Math.min(3, Math.floor(((i % largura) / largura) * 4));
    const ty = Math.min(7, Math.floor((Math.floor(i / largura) / altura) * 8));
    const tile = ty * 4 + tx;
    tilesN[tile]++;
    if (l < 64) tilesDark[tile]++;
    if (g > r + 28 && g > b + 18) tilesFringe[tile]++;
    tilesSat[tile] += satPx;
  }
  for (let t = 0; t < 32; t++) {
    const nTile = Math.max(1, tilesN[t]);
    tilesDark[t] /= nTile;
    tilesFringe[t] /= nTile;
    tilesSat[t] /= nTile;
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
  const mediaR = somaR / total;
  const mediaG = somaG / total;
  const mediaB = somaB / total;
  return {
    textoEscuro: texto / total,
    fringeVerde: fringe / total,
    energiaBorda: amostras ? borda / amostras : 0,
    mediaR,
    mediaG,
    mediaB,
    mediaLuma: 0.2126 * mediaR + 0.7152 * mediaG + 0.0722 * mediaB,
    mediaSat: somaSat / total,
    tilesDark,
    tilesSat,
    tilesFringe,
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
    // Saída truncada passava: a duração usada era o mínimo das duas.
    if (Math.abs(a.video.duration - b.video.duration) > Math.max(1, a.video.duration * 0.05)) {
      return { ok: false, motivo: 'enhanced rejeitado: duração da saída diferente da fonte' };
    }
    const aspectoFonte = a.video.videoWidth / Math.max(1, a.video.videoHeight);
    const aspectoSaida = b.video.videoWidth / Math.max(1, b.video.videoHeight);
    if (aspectoFonte > 0 && Math.abs(aspectoSaida / aspectoFonte - 1) > 0.02) {
      return { ok: false, motivo: 'enhanced rejeitado: proporção da saída diferente da fonte' };
    }
    // Largura 320 com teto de altura: vídeo altíssimo não vira
    // canvas gigante na validação.
    const largura = Math.max(64, Math.min(320, Math.round(640 * aspectoFonte)));
    const altura = Math.max(2, Math.min(640, Math.round(largura / Math.max(0.01, aspectoFonte))));
    const canvas = document.createElement('canvas');
    canvas.width = largura;
    canvas.height = altura;
    const somar = (m: Metricas, n: Metricas): Metricas => ({
      textoEscuro: m.textoEscuro + n.textoEscuro,
      fringeVerde: m.fringeVerde + n.fringeVerde,
      energiaBorda: m.energiaBorda + n.energiaBorda,
      mediaR: m.mediaR + n.mediaR,
      mediaG: m.mediaG + n.mediaG,
      mediaB: m.mediaB + n.mediaB,
      mediaLuma: m.mediaLuma + n.mediaLuma,
      mediaSat: m.mediaSat + n.mediaSat,
      tilesDark: m.tilesDark.map((v, i) => v + n.tilesDark[i]),
      tilesSat: m.tilesSat.map((v, i) => v + n.tilesSat[i]),
      tilesFringe: m.tilesFringe.map((v, i) => v + n.tilesFringe[i]),
    });
    const zero: Metricas = {
      textoEscuro: 0, fringeVerde: 0, energiaBorda: 0,
      mediaR: 0, mediaG: 0, mediaB: 0, mediaLuma: 0, mediaSat: 0,
      tilesDark: new Array(32).fill(0),
      tilesSat: new Array(32).fill(0),
      tilesFringe: new Array(32).fill(0),
    };
    let fonteM: Metricas = { ...zero };
    let saidaM: Metricas = { ...zero };
    const fracoes = [0.25, 0.5, 0.75];
    for (const fracao of fracoes) {
      const tempo = Math.min(duracao - 0.05, Math.max(0.05, duracao * fracao));
      fonteM = somar(fonteM, await capturar(a.video, tempo, canvas));
      saidaM = somar(saidaM, await capturar(b.video, tempo, canvas));
    }
    const n = fracoes.length;
    const dividir = (m: Metricas): Metricas => ({
      textoEscuro: m.textoEscuro / n, fringeVerde: m.fringeVerde / n,
      energiaBorda: m.energiaBorda / n, mediaR: m.mediaR / n,
      mediaG: m.mediaG / n, mediaB: m.mediaB / n,
      mediaLuma: m.mediaLuma / n, mediaSat: m.mediaSat / n,
      tilesDark: m.tilesDark.map((v) => v / n),
      tilesSat: m.tilesSat.map((v) => v / n),
      tilesFringe: m.tilesFringe.map((v) => v / n),
    });
    fonteM = dividir(fonteM);
    saidaM = dividir(saidaM);
    if (fonteM.textoEscuro > 0.001 && saidaM.textoEscuro < fonteM.textoEscuro * 0.75) {
      return { ok: false, motivo: 'enhanced rejeitado: pixels de texto escuro abaixo de 75% da fonte' };
    }
    // Fringe: absoluto E relativo — cena verde de verdade (grama)
    // ganhava fringe com sharpen e era rejeitada à toa.
    if (saidaM.fringeVerde > fonteM.fringeVerde + 0.0005
      && saidaM.fringeVerde > fonteM.fringeVerde * 2 + 0.0002) {
      return { ok: false, motivo: 'enhanced rejeitado: fringe verde acima da fonte' };
    }
    // Cor global: mancha verde/lavado de range errado é deslocamento
    // da média inteira, que fringe/texto/borda não pegavam.
    const excessoVerde = (m: Metricas) => m.mediaG - (m.mediaR + m.mediaB) / 2;
    if (excessoVerde(saidaM) - excessoVerde(fonteM) > 8) {
      return { ok: false, motivo: 'enhanced rejeitado: média verde deslocada (range/cor)' };
    }
    if (Math.abs(saidaM.mediaLuma - fonteM.mediaLuma) > 14) {
      return { ok: false, motivo: 'enhanced rejeitado: brilho médio deslocado (range/cor)' };
    }
    if (Math.abs(saidaM.mediaSat - fonteM.mediaSat) > 20) {
      return { ok: false, motivo: 'enhanced rejeitado: saturação média deslocada (cor)' };
    }
    // Tiles: a média global diluía a destruição localizada. No caso
    // 576x576 a 349 kbps a letra preta virou contorno oco (tile do
    // texto: 12,5% -> 0,5% de pixels escuros) e a validação antiga
    // aprovou, porque o quadro inteiro só caiu de 10,4% pra 8,9%.
    for (let t = 0; t < 32; t++) {
      if (fonteM.tilesDark[t] >= 0.03 && saidaM.tilesDark[t] < fonteM.tilesDark[t] * 0.6) {
        return { ok: false, motivo: 'enhanced rejeitado: texto/área escura local apagada' };
      }
      if (fonteM.tilesSat[t] >= 25 && saidaM.tilesSat[t] < fonteM.tilesSat[t] * 0.65) {
        return { ok: false, motivo: 'enhanced rejeitado: cor local apagada' };
      }
      if (fonteM.tilesFringe[t] < 0.02 && saidaM.tilesFringe[t] > fonteM.tilesFringe[t] + 0.01) {
        return { ok: false, motivo: 'enhanced rejeitado: mancha/fringe verde local' };
      }
    }
    // 60%: denoise/deblock legítimo em fonte grave apaga energia de
    // bloco, que contava como borda; 70% rejeitava melhoria boa.
    if (fonteM.energiaBorda > 0 && saidaM.energiaBorda < fonteM.energiaBorda * 0.6) {
      return { ok: false, motivo: 'enhanced rejeitado: energia de borda abaixo de 60% da fonte' };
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
