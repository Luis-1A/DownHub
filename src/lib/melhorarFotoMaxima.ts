// Foto/capa em qualidade máxima, sob demanda, em qualquer aparelho.
// O motor (2,4 MB) NÃO vai no pacote do site: baixa só quando a pessoa
// clica, confere a assinatura do arquivo, guarda em cache e roda no
// próprio aparelho (WebGPU quando existe, senão WASM). Se qualquer
// etapa falhar ou demorar demais, cai pro filtro forte — a foto
// sempre baixa, nunca fica presa.
const MODELO_URL = 'https://huggingface.co/vlad-grig/realesr-general-x4v3-onnx/resolve/main/onnx/model_fp16.onnx';
const MODELO_SHA256 = '19e86172c2f4345a40ac5b3467bcaa6702623d24f3defdf9feceb7a070f28288';
const MOTOR_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.webgpu.min.mjs';
const MOTOR_WASM = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';

export interface ResultadoFoto {
  blob: Blob;
  // 'original': a foto já é maior que o teto de saída — entrega o
  // arquivo intacto, rotulado, em vez de uma versão menor fingindo
  // ser "qualidade máxima".
  modo: 'maxima' | 'filtro' | 'original';
}

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function baixarModelo(signal?: AbortSignal): Promise<ArrayBuffer> {
  const cacheNome = 'downhub-qualidade-maxima-v1';
  try {
    const cache = await caches.open(cacheNome);
    const guardado = await cache.match(MODELO_URL);
    if (guardado) {
      const buf = await guardado.arrayBuffer();
      if (await sha256Hex(buf) === MODELO_SHA256) return buf;
      await cache.delete(MODELO_URL);
    }
  } catch { /* sem cache, baixa direto */ }
  const resp = await fetch(MODELO_URL, { signal });
  if (!resp.ok) throw new Error('modelo indisponível');
  const buf = await resp.arrayBuffer();
  if (await sha256Hex(buf) !== MODELO_SHA256) throw new Error('assinatura do modelo não confere');
  try {
    const cache = await caches.open(cacheNome);
    await cache.put(MODELO_URL, new Response(buf.slice(0)));
  } catch { /* cache é bônus */ }
  return buf;
}

function canvasParaBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('sem imagem'))), 'image/jpeg', 0.95);
  });
}

/** Filtro forte (reserva): amplia 2x, limpa e realça sem halo. */
async function fotoFiltro(bitmap: ImageBitmap): Promise<Blob> {
  const escala = Math.max(1, Math.min(2, 2160 / Math.max(bitmap.width, bitmap.height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; // PNG transparente não vira fundo preto no JPG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = 'contrast(1.06) saturate(1.08)';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  ctx.filter = 'none';
  // Unsharp leve por mistura com versão borrada invertida via composite.
  const borrado = document.createElement('canvas');
  borrado.width = canvas.width; borrado.height = canvas.height;
  const bctx = borrado.getContext('2d')!;
  bctx.filter = 'blur(2px)';
  bctx.drawImage(canvas, 0, 0);
  ctx.globalAlpha = 0.35;
  ctx.globalCompositeOperation = 'overlay';
  ctx.drawImage(borrado, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  return canvasParaBlob(canvas);
}

/**
 * Qualidade máxima numa foto/capa. Tiles com sobreposição pra não
 * deixar emenda; progresso por tile; cancelável entre tiles.
 * Entrada grande é reduzida pela metade antes (saída continua maior
 * que a original e o tempo cabe em aparelho fraco).
 */
export async function melhorarFotoMaxima(
  foto: Blob,
  opcoes: { onProgress?: (pct: number) => void; signal?: AbortSignal } = {},
): Promise<ResultadoFoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(foto, { imageOrientation: 'from-image' } as any);
  } catch {
    bitmap = await createImageBitmap(foto);
  }
  // Foto já maior que o teto de saída (2160): qualquer caminho aqui
  // entregaria MENOR que o original com nome de "máxima". Original
  // intacto e rotulado vence.
  if (Math.max(bitmap.width, bitmap.height) > 2160) {
    bitmap.close?.();
    return { blob: foto, modo: 'original' };
  }
  let sessao: any = null;
  try {
    const comTeto = <T,>(promessa: Promise<T>, ms: number): Promise<T> => Promise.race([
      promessa,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('tempo esgotado')), ms)),
    ]);
    const ort: any = await comTeto(import(/* @vite-ignore */ MOTOR_URL), 30_000);
    ort.env.wasm.wasmPaths = MOTOR_WASM;
    ort.env.wasm.numThreads = 1;
    const modelo = await comTeto(baixarModelo(opcoes.signal), 60_000);
    for (const provedor of ['webgpu', 'wasm']) {
      try {
        sessao = await ort.InferenceSession.create(modelo, { executionProviders: [provedor] });
        break;
      } catch { sessao = null; }
    }
    if (!sessao) throw new Error('sem motor neste aparelho');

    // Entrada: teto de 540 no lado maior — saída x4 = no máximo 2160
    // direto, sem alocar um quadro 2880x2880 (quase 130 MB de
    // Float32) que derrubava a aba no Android antes de baixar.
    const fatorEntrada = Math.min(1, 540 / Math.max(bitmap.width, bitmap.height));
    const largIn = Math.max(8, Math.round(bitmap.width * fatorEntrada));
    const altIn = Math.max(8, Math.round(bitmap.height * fatorEntrada));
    const entrada = document.createElement('canvas');
    entrada.width = largIn; entrada.height = altIn;
    const ectx = entrada.getContext('2d')!;
    ectx.fillStyle = '#ffffff';
    ectx.fillRect(0, 0, largIn, altIn);
    ectx.drawImage(bitmap, 0, 0, largIn, altIn);
    const pixels = entrada.getContext('2d')!.getImageData(0, 0, largIn, altIn).data;

    const TILE = 192;
    const SOBRE = 16;
    const passo = TILE - SOBRE * 2;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = 0; x < largIn; x += passo) xs.push(x);
    for (let y = 0; y < altIn; y += passo) ys.push(y);
    const totalTiles = xs.length * ys.length;
    let feitos = 0;

    const largOut = largIn * 4;
    const altOut = altIn * 4;
    const saida = new Float32Array(largOut * altOut * 3);
    const pesos = new Float32Array(largOut * altOut);

    for (const ty of ys) {
      for (const tx of xs) {
        if (opcoes.signal?.aborted) throw new Error('cancelado');
        const tw = Math.min(TILE, largIn - tx);
        const th = Math.min(TILE, altIn - ty);
        const dados = new Float32Array(3 * tw * th);
        for (let y = 0; y < th; y++) {
          for (let x = 0; x < tw; x++) {
            const src = ((ty + y) * largIn + (tx + x)) * 4;
            const dst = y * tw + x;
            dados[dst] = pixels[src] / 255;
            dados[tw * th + dst] = pixels[src + 1] / 255;
            dados[2 * tw * th + dst] = pixels[src + 2] / 255;
          }
        }
        const tensor = new ort.Tensor('float32', dados, [1, 3, th, tw]);
        const resultado = await sessao.run({ [sessao.inputNames[0]]: tensor });
        const out = resultado[sessao.outputNames[0]];
        const valores: Float32Array = await out.getData();
        tensor.dispose?.();
        out.dispose?.();
        const ow = tw * 4;
        const oh = th * 4;
        for (let y = 0; y < oh; y++) {
          // Peso triangular nas bordas do tile: emenda some na mistura.
          const wy = Math.min(1, Math.min(y, oh - 1 - y) / (SOBRE * 4) + 0.05);
          for (let x = 0; x < ow; x++) {
            const wx = Math.min(1, Math.min(x, ow - 1 - x) / (SOBRE * 4) + 0.05);
            const w = wx * wy;
            const dx = tx * 4 + x;
            const dy = ty * 4 + y;
            const dst = dy * largOut + dx;
            const src = y * ow + x;
            saida[dst] += valores[src] * w;
            saida[largOut * altOut + dst] += valores[ow * oh + src] * w;
            saida[2 * largOut * altOut + dst] += valores[2 * ow * oh + src] * w;
            pesos[dst] += w;
          }
        }
        feitos++;
        opcoes.onProgress?.(Math.round((feitos / totalTiles) * 100));
        await new Promise((r) => setTimeout(r, 0)); // respira, UI livre
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = largOut; canvas.height = altOut;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(largOut, altOut);
    const plano = largOut * altOut;
    for (let i = 0; i < plano; i++) {
      const w = Math.max(pesos[i], 1e-5);
      img.data[i * 4] = Math.max(0, Math.min(255, (saida[i] / w) * 255));
      img.data[i * 4 + 1] = Math.max(0, Math.min(255, (saida[plano + i] / w) * 255));
      img.data[i * 4 + 2] = Math.max(0, Math.min(255, (saida[2 * plano + i] / w) * 255));
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // Teto de 2160 no lado maior: arquivo utilizável em qualquer aparelho.
    if (Math.max(largOut, altOut) > 2160) {
      const f = 2160 / Math.max(largOut, altOut);
      const menor = document.createElement('canvas');
      menor.width = Math.round(largOut * f);
      menor.height = Math.round(altOut * f);
      const mctx = menor.getContext('2d')!;
      mctx.imageSmoothingEnabled = true;
      mctx.imageSmoothingQuality = 'high';
      mctx.drawImage(canvas, 0, 0, menor.width, menor.height);
      return { blob: await canvasParaBlob(menor), modo: 'maxima' };
    }
    return { blob: await canvasParaBlob(canvas), modo: 'maxima' };
  } catch (err: any) {
    if (err?.message === 'cancelado' || opcoes.signal?.aborted) throw err;
    try {
      return { blob: await fotoFiltro(bitmap), modo: 'filtro' };
    } catch {
      // Nem o filtro saiu: original intacto, rotulado — nunca trava.
      return { blob: foto, modo: 'original' };
    }
  } finally {
    await sessao?.release?.().catch(() => {});
    bitmap.close?.();
  }
}
