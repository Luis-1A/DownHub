// Melhoria literal de qualidade: decide pela densidade real de bits
// (bits/pixel/frame equivalente H.264) E pelo desfoque real medido no
// quadro (variância Laplaciana). Assim até vídeos borrados com bitrate
// alto recebem desborrado multi-escala, CAS anti-halo e contraste limpo.
// Honestidade: reencodar não inventa detalhe que a câmera não captou;
// o ganho real é remover bloco/ruído, recuperar bordas borradas e gravar
// em bitrate alto pra não destruir de novo.

export type Severidade = 'nenhuma' | 'leve' | 'media' | 'grave';
export type ModoMelhoria = 'auto' | 'desborrado' | 'nitido' | 'restaurar';

export const EFICIENCIA: Record<string, number> = {
  h264: 1.0,
  avc: 1.0,
  avc1: 1.0,
  hevc: 1.6,
  hvc1: 1.6,
  hev1: 1.6,
  h265: 1.6,
  vp9: 1.4,
  vp09: 1.4,
  av1: 1.9,
  av01: 1.9,
};

export interface PlanoMelhoria {
  severidade: Severidade;
  desfoque: Severidade;
  bpp: number;
  denoise: number;
  deblock: number;
  sharpen: number;
  deblur: number;
  deband: number;
  micro: number;
  escala: number;
  temporal: number;
  clarity: number;
}

/**
 * Mede nitidez (variância Laplaciana) e energia de borda em pixels RGBA.
 * Quanto menor a nitidez, mais borrado está o quadro.
 */
export function analisarBlurRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  largura: number,
  altura: number,
): { nitidez: number; energiaBorda: number; desfoque: Severidade } {
  if (largura < 8 || altura < 8 || rgba.length < largura * altura * 4) {
    return { nitidez: 0, energiaBorda: 0, desfoque: 'media' };
  }
  const luma = new Float32Array(largura * altura);
  for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
    luma[i] = rgba[p] * 0.2126 + rgba[p + 1] * 0.7152 + rgba[p + 2] * 0.0722;
  }
  let lapSoma = 0;
  let lapSoma2 = 0;
  let bordaSoma = 0;
  let n = 0;
  for (let y = 1; y < altura - 1; y++) {
    const row = y * largura;
    for (let x = 1; x < largura - 1; x++) {
      const i = row + x;
      const c = luma[i];
      const dx = luma[i + 1] - luma[i - 1];
      const dy = luma[i + largura] - luma[i - largura];
      const lap = luma[i - largura] + luma[i + largura] + luma[i - 1] + luma[i + 1] - 4 * c;
      lapSoma += lap;
      lapSoma2 += lap * lap;
      bordaSoma += Math.abs(dx) + Math.abs(dy);
      n++;
    }
  }
  const mean = n > 0 ? lapSoma / n : 0;
  const nitidez = n > 0 ? Math.max(0, lapSoma2 / n - mean * mean) : 0;
  const energiaBorda = n > 0 ? bordaSoma / (2 * n) : 0;
  const desfoque: Severidade =
    nitidez >= 180 && energiaBorda >= 10
      ? 'nenhuma'
      : nitidez >= 85 && energiaBorda >= 6
      ? 'leve'
      : nitidez >= 30 || energiaBorda >= 3.5
      ? 'media'
      : 'grave';
  return {
    nitidez: Math.round(nitidez * 100) / 100,
    energiaBorda: Math.round(energiaBorda * 100) / 100,
    desfoque,
  };
}

export function planejarMelhoria(v: {
  width?: number;
  height?: number;
  fps?: number;
  videoKbps?: number;
  codec?: string;
  nitidez?: number;
  modo?: ModoMelhoria;
}): PlanoMelhoria {
  const width = v.width || 0;
  const height = v.height || 0;
  const fps = v.fps || 30;
  const kbps = v.videoKbps || 0;
  const modo: ModoMelhoria = v.modo || 'auto';

  const maiorLado = Math.max(width, height);
  // Monotônica: antes 720x1280 ganhava 1,5x (1080x1920, 2,25x os
  // pixels, tempo e memória) enquanto 576x1024 ganhava 1,25x e
  // 1080x1440 nada. Acima de 1024 no maior lado, 1,25x é o teto.
  const escalaBase = maiorLado === 0 ? 1.25
    : maiorLado <= 640 ? 1.5
    : maiorLado <= 1280 ? 1.25
    : 1;

  let bpp = 0;
  let severidade: Severidade = 'media';
  if (width && height && kbps) {
    const fpsAjustado = 30 * Math.pow(Math.max(fps, 1) / 30, 0.6);
    const codecKey = (v.codec || '').toLowerCase().split('.')[0];
    const eficiencia = EFICIENCIA[codecKey] ?? EFICIENCIA[(v.codec || '').toLowerCase()] ?? 1;
    bpp = (kbps * 1000 * eficiencia) / (width * height * fpsAjustado);
    severidade = bpp >= 0.07 ? 'nenhuma' : bpp >= 0.045 ? 'leve' : bpp >= 0.025 ? 'media' : 'grave';
  }

  // Classificação de desfoque (quando medida ou inferida)
  const desfoque: Severidade =
    typeof v.nitidez === 'number' && v.nitidez > 0
      ? v.nitidez >= 180 ? 'nenhuma' : v.nitidez >= 85 ? 'leve' : v.nitidez >= 30 ? 'media' : 'grave'
      : severidade === 'grave'
      ? 'media'
      : 'leve';

  // [denoise, deblock, sharpen, micro, escala, temporal, clarity, deblur, deband]
  const tabela: Record<Severidade, number[]> = {
    nenhuma: [0.14, 0.14, 0.38, 0.06, 1, 0.03, 0.06, 0.18, 0],
    leve:    [0.24, 0.32, 0.50, 0.09, escalaBase, 0.05, 0.10, 0.34, 0.08],
    media:   [0.30, 0.44, 0.52, 0.10, escalaBase, 0.06, 0.12, 0.48, 0.08],
    grave:   [0.24, 0.36, 0.28, 0.05, Math.min(escalaBase, 1.25), 0.04, 0.07, 0.30, 0.12],
  };

  let [denoise, deblock, sharpen, micro, escala, temporal, clarity, deblur, deband] = tabela[severidade];

  // Se o vídeo foi medido como borrado (mesmo com bitrate alto!), ativa
  // desborrado multi-escala sem apagar o resto do detalhe com denoise/deband.
  if (desfoque === 'grave') {
    deblur = Math.max(deblur, 0.45);
    sharpen = Math.max(sharpen, 0.38);
    clarity = Math.max(clarity, 0.10);
    micro = Math.max(micro, 0.07);
    denoise *= 0.6;
    deband = Math.min(deband, 0.08);
    escala = Math.min(escala, 1.25);
  } else if (desfoque === 'media') {
    deblur = Math.max(deblur, 0.62);
    sharpen = Math.max(sharpen, 0.60);
    clarity = Math.max(clarity, 0.14);
    deband = Math.min(deband, 0.12);
  }

  if (modo === 'desborrado') {
    deblur = Math.min(1, Math.max(deblur, 0.82) * 1.15);
    sharpen = Math.min(1, Math.max(sharpen, 0.74) * 1.1);
    clarity = Math.min(0.25, Math.max(clarity, 0.18));
    denoise *= 0.5;
    deband = 0; // nunca borrar textura no modo desborrado
    micro = Math.min(0.35, Math.max(micro, 0.11));
  } else if (modo === 'nitido') {
    deblur = Math.min(1, Math.max(deblur, 0.55));
    sharpen = Math.min(1, Math.max(sharpen, 0.66));
    clarity = Math.min(0.25, Math.max(clarity, 0.14));
  } else if (modo === 'restaurar') {
    deblock = Math.min(1, Math.max(deblock, 0.55));
    denoise = Math.min(1, Math.max(denoise, 0.32));
    deblur = Math.min(1, Math.max(deblur, 0.70));
    sharpen = Math.min(1, Math.max(sharpen, 0.64));
    clarity = Math.min(0.25, Math.max(clarity, 0.16));
    micro = Math.min(0.35, Math.max(micro, 0.13));
    deband = Math.min(1, Math.max(deband, 0.18)); if (severidade === 'grave') { sharpen = Math.min(sharpen, 0.38); deblur = Math.min(deblur, 0.45); clarity = Math.min(clarity, 0.10); micro = Math.min(micro, 0.07); denoise = Math.min(denoise, 0.28); deband = Math.min(deband, 0.10); escala = Math.min(escala, 1.25); }
  }

  return {
    severidade,
    desfoque,
    bpp,
    denoise: Math.max(0, Math.min(severidade === 'grave' ? 0.28 : 1, denoise)),
    deblock: Math.max(0, Math.min(1, deblock)),
    sharpen: Math.max(0, Math.min(severidade === 'grave' ? 0.38 : 1, sharpen)),
    deblur: Math.max(0, Math.min(severidade === 'grave' ? 0.45 : 1, deblur)),
    deband: Math.max(0, Math.min(severidade === 'grave' ? 0.10 : 1, deband)),
    micro: Math.max(0, Math.min(severidade === 'grave' ? 0.07 : 0.35, micro)),
    // Fonte média/grave não amplia 1,5x: em fonte fraca quadrada
    // (576x576 a 349 kbps) o upscale grande + deblur esvaziou a
    // letra e gerou franja verde/ciano nas bordas (caso real
    // 30/12/2026). 1,25x é o teto quando o bpp já é baixo.
    escala: severidade === 'media' || severidade === 'grave' ? Math.min(escala, 1.25) : escala,
    temporal: Math.max(0, Math.min(0.2, temporal)),
    clarity: Math.max(0, Math.min(severidade === 'grave' ? 0.10 : 0.25, clarity)),
  };
}

/**
 * Piso de bitrate (kbps) pra saída poder ser chamada de melhorada.
 * O piso antigo era só pela altura (720p=1400, 1080p+=2200 kbps):
 * fonte estática/grave (ex.: 576x1024 a 229 kbps, mangá 1080x1440 a
 * 531 kbps) saía visualmente limpa abaixo do piso e era rejeitada,
 * entregando o original depois de gastar o processamento inteiro;
 * e vídeo largo e baixo passava com bpp miserável. O piso certo é
 * por densidade de bits da SAÍDA, ancorado na densidade efetiva da
 * fonte: reencodar em H.264 precisa de bpp comparável ao da fonte
 * (já corrigido pela eficiência do codec), com chão pra fonte grave
 * e teto pra fonte já rica não exigir arquivo gigante.
 */
export function pisoBitrateKbps(v: {
  larguraSaida: number;
  alturaSaida: number;
  fps?: number;
  fonteKbps?: number;
  fonteLargura?: number;
  fonteAltura?: number;
  codec?: string;
}): number {
  const fps = Math.min(60, Math.max(12, v.fps || 30));
  const pixelsSaida = Math.max(1, v.larguraSaida * v.alturaSaida);
  let bppFonteEfetivo = 0;
  if (v.fonteKbps && v.fonteLargura && v.fonteAltura) {
    const codecKey = (v.codec || '').toLowerCase().split('.')[0];
    const eficiencia = EFICIENCIA[codecKey] ?? EFICIENCIA[(v.codec || '').toLowerCase()] ?? 1;
    bppFonteEfetivo = (v.fonteKbps * 1000 * eficiencia) / (v.fonteLargura * v.fonteAltura * fps);
  }
  const bppPiso = Math.min(0.07, Math.max(0.028, bppFonteEfetivo * 0.9));
  const porDensidade = (pixelsSaida * fps * bppPiso) / 1000;
  const porFonte = (v.fonteKbps || 0) * 1.15;
  return Math.round(Math.max(porDensidade, Math.min(porFonte, porDensidade * 1.6)));
}
