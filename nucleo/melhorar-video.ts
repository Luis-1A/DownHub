// Núcleo de melhoria e restauração de vídeo (servidor, FFmpeg/FFprobe).
//
// Diferente de só reencodar em bitrate alto, este núcleo MEDE o problema
// real de cada vídeo antes de filtrar:
//   1) Desfoque / borrado (variância Laplaciana + energia de borda Sobel)
//   2) Blocagem de compressão 8x8 (razão gradiente na grade / fora da grade)
//   3) Ruído de alta frequência (MAD da diferença local em áreas planas)
//   4) Contraste / faixa dinâmica (percentis aproximados da luminância)
//   5) Densidade real de bits (bpp efetivo por codec)
//
// Com esse diagnóstico, monta um grafo de restauração FFmpeg na ordem certa:
//   deblock (se blocagem) -> denoise suave (se ruído) -> upscale Lanczos
//   -> deblur multi-escala (unsharp largo + fino) -> CAS (nitidez adaptativa)
//   -> recuperação de contraste/cor (se lavado) -> deband (só se comprimido).
//
// Em vídeos borrados, mesmo com bitrate alto, o núcleo detecta a queda de
// nitidez real e aplica desborrado multi-escala com travas anti-halo — e
// depois MEDE novamente a saída para reportar o ganho real (antes -> depois).
//
// Segurança: usa execFile (zero shell), valida URLs com urlPublicaSegura
// (anti-SSRF) e sempre limpa arquivos temporários em /tmp.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { urlPublicaSegura } from './proxy.ts';

const execFileAsync = promisify(execFile);

export type ModoMelhoria = 'auto' | 'desborrado' | 'nitido' | 'restaurar';
export type NivelDesfoque = 'nenhum' | 'leve' | 'medio' | 'grave';
export type NivelCompressao = 'nenhuma' | 'leve' | 'media' | 'grave';
export type NivelRuido = 'baixo' | 'medio' | 'alto';
export type NivelContraste = 'bom' | 'baixo' | 'estourado';

export interface MetricasFrame {
  /** Variância do operador Laplaciano (quanto maior, mais nítido). */
  nitidez: number;
  /** Energia média de borda Sobel (0..255). */
  energiaBorda: number;
  /** Razão de blocagem na grade 8x8 (>= 1.0 sem bloco; > 1.15 indica bloco). */
  blocagem: number;
  /** Estimativa de ruído em regiões planas (0..255). */
  ruido: number;
  /** Desvio padrão da luminância (faixa dinâmica / contraste). */
  contraste: number;
  /** Média da luminância (0..255). */
  brilhoMedio: number;
  /** Fração de pixels saturados (0 ou 255). */
  saturacaoClipping: number;
}

export interface DiagnosticoVideo {
  largura: number;
  altura: number;
  fps: number;
  duracaoSeg: number;
  bitrateVideoKbps: number;
  codecVideo: string;
  pixFmt: string;
  temAudio: boolean;
  codecAudio: string;
  bitrateAudioKbps: number;
  bppEfetivo: number;
  metricas: MetricasFrame;
  desfoque: NivelDesfoque;
  compressao: NivelCompressao;
  ruido: NivelRuido;
  contraste: NivelContraste;
  /** Resumo curto legível para o usuário. */
  resumo: string;
}

export interface PlanoRestauracao {
  modo: ModoMelhoria;
  larguraSaida: number;
  alturaSaida: number;
  escala: number;
  deblockForca: number; // 0..1
  denoiseForca: number; // 0..1
  deblurLargo: number; // 0..1.6 (unsharp raio largo)
  deblurMedio: number; // 0..1.4 (unsharp raio médio)
  deblurFino: number; // 0..1.2 (unsharp raio fino)
  casForca: number; // 0..0.95
  contrasteFator: number; // 0.95..1.18
  saturacaoFator: number; // 1.0..1.18
  gammaFator: number; // 0.94..1.08
  debandForca: number; // 0..1
  crf: number;
  filtros: string[];
  /** Descrição curta dos filtros aplicados. */
  etapas: string[];
}

export interface ResultadoMelhoriaServidor {
  outputPath: string;
  tamanhoBytes: number;
  diagnosticoAntes: DiagnosticoVideo;
  metricasDepois: MetricasFrame;
  larguraSaida: number;
  alturaSaida: number;
  bitrateDepoisKbps: number;
  ganhoNitidezPct: number;
  ganhoBordaPct: number;
  reducaoBlocagemPct: number;
  plano: PlanoRestauracao;
  tempoMs: number;
}

export interface OpcoesMelhoriaServidor {
  modo?: ModoMelhoria;
  /** Fator de upscale ('auto' | 1 | 1.25 | 1.5 | 2). Padrão: 'auto'. */
  upscale?: 'auto' | number;
  /** Dimensão máxima no lado maior. Padrão: 1920. */
  maxDimensao?: number;
  /** Timeout máximo em ms para o FFmpeg. Padrão: 180000 (3 min). */
  timeoutMs?: number;
  /** Pasta temporária opcional. */
  tmpDir?: string;
}

export const EFICIENCIA_CODEC: Record<string, number> = {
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
  mpeg4: 0.7,
  vp8: 0.85,
};

const FFMPEG_CANDIDATOS = ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', 'ffmpeg'];
const FFPROBE_CANDIDATOS = ['/usr/bin/ffprobe', '/usr/local/bin/ffprobe', 'ffprobe'];

let cacheBinarios: { ffmpeg: string | null; ffprobe: string | null } | null = null;

function localizarBinario(candidatos: string[]): string | null {
  for (const c of candidatos) {
    if (c.startsWith('/')) {
      if (fs.existsSync(c)) return c;
    } else {
      return c;
    }
  }
  return null;
}

export async function verificarFerramentasVideo(): Promise<{
  disponivel: boolean;
  ffmpeg: string | null;
  ffprobe: string | null;
  modos: ModoMelhoria[];
  filtrosSuportados: string[];
}> {
  if (!cacheBinarios) {
    const ffmpeg = localizarBinario(FFMPEG_CANDIDATOS);
    const ffprobe = localizarBinario(FFPROBE_CANDIDATOS);
    let okFfmpeg = false;
    if (ffmpeg) {
      try {
        await execFileAsync(ffmpeg, ['-version'], { timeout: 5000 });
        okFfmpeg = true;
      } catch {
        okFfmpeg = false;
      }
    }
    cacheBinarios = { ffmpeg: okFfmpeg ? ffmpeg : null, ffprobe };
  }

  let filtrosSuportados: string[] = [];
  if (cacheBinarios.ffmpeg) {
    try {
      const { stdout } = await execFileAsync(cacheBinarios.ffmpeg, ['-filters'], { timeout: 5000 });
      const desejados = ['deblock', 'hqdn3d', 'atadenoise', 'unsharp', 'cas', 'eq', 'vibrance', 'gradfun', 'deband', 'scale'];
      filtrosSuportados = desejados.filter((f) => new RegExp(`\\s${f}\\s`).test(stdout));
    } catch {
      filtrosSuportados = ['unsharp', 'scale', 'eq'];
    }
  }

  return {
    disponivel: Boolean(cacheBinarios.ffmpeg),
    ffmpeg: cacheBinarios.ffmpeg,
    ffprobe: cacheBinarios.ffprobe,
    modos: ['auto', 'desborrado', 'nitido', 'restaurar'],
    filtrosSuportados,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function par(n: number): number {
  return Math.max(2, Math.round(n) & ~1);
}

function parseFps(raw: unknown): number {
  if (typeof raw !== 'string') return 30;
  const m = raw.match(/^(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/);
  if (!m) return 30;
  const num = Number(m[1]);
  const den = m[2] ? Number(m[2]) : 1;
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return 30;
  const fps = num / den;
  return fps >= 1 && fps <= 240 ? fps : 30;
}

/**
 * Calcula métricas reais de qualidade em um frame em tons de cinza (Y8):
 *   - Variância do Laplaciano (detecta desfoque com precisão)
 *   - Energia média de borda (Sobel)
 *   - Blocagem 8x8 (degrau médio nas bordas de blocos vs interior)
 *   - Ruído residual em regiões planas
 *   - Contraste (desvio padrão) e brilho médio
 */
export function analisarFrameLuma(luma: Uint8Array, largura: number, altura: number): MetricasFrame {
  const total = largura * altura;
  if (largura < 16 || altura < 16 || luma.length < total) {
    return {
      nitidez: 0,
      energiaBorda: 0,
      blocagem: 1,
      ruido: 0,
      contraste: 0,
      brilhoMedio: 128,
      saturacaoClipping: 0,
    };
  }

  let soma = 0;
  let soma2 = 0;
  let clipCount = 0;
  for (let i = 0; i < total; i++) {
    const v = luma[i];
    soma += v;
    soma2 += v * v;
    if (v <= 2 || v >= 253) clipCount++;
  }
  const brilhoMedio = soma / total;
  const variancia = Math.max(0, soma2 / total - brilhoMedio * brilhoMedio);
  const contraste = Math.sqrt(variancia);

  let lapSoma = 0;
  let lapSoma2 = 0;
  let lapN = 0;
  let sobelSoma = 0;

  let diffGradeSoma = 0;
  let diffGradeN = 0;
  let diffDentroSoma = 0;
  let diffDentroN = 0;

  let ruidoSoma = 0;
  let ruidoN = 0;

  for (let y = 1; y < altura - 1; y++) {
    const row = y * largura;
    const naGradeY = y % 8 === 0;
    for (let x = 1; x < largura - 1; x++) {
      const i = row + x;
      const c = luma[i];
      const n = luma[i - largura];
      const s = luma[i + largura];
      const w = luma[i - 1];
      const e = luma[i + 1];

      // Laplaciano 4-vizinhos
      const lap = n + s + w + e - 4 * c;
      lapSoma += lap;
      lapSoma2 += lap * lap;
      lapN++;

      // Gradiente Sobel simplificado (L1)
      const nw = luma[i - largura - 1];
      const ne = luma[i - largura + 1];
      const sw = luma[i + largura - 1];
      const se = luma[i + largura + 1];
      const gx = (ne + 2 * e + se) - (nw + 2 * w + sw);
      const gy = (sw + 2 * s + se) - (nw + 2 * n + ne);
      const grad = (Math.abs(gx) + Math.abs(gy)) * 0.25;
      sobelSoma += grad;

      // Blocagem 8x8 horizontal/vertical
      const diffX = Math.abs(c - w);
      if (x % 8 === 0) {
        diffGradeSoma += diffX;
        diffGradeN++;
      } else {
        diffDentroSoma += diffX;
        diffDentroN++;
      }
      const diffY = Math.abs(c - n);
      if (naGradeY) {
        diffGradeSoma += diffY;
        diffGradeN++;
      } else {
        diffDentroSoma += diffY;
        diffDentroN++;
      }

      // Ruído estimado só em áreas quase planas (evita contar bordas como ruído)
      if (grad < 10) {
        ruidoSoma += Math.abs(lap) * 0.25;
        ruidoN++;
      }
    }
  }

  const lapMean = lapN > 0 ? lapSoma / lapN : 0;
  const nitidez = lapN > 0 ? Math.max(0, lapSoma2 / lapN - lapMean * lapMean) : 0;
  const energiaBorda = lapN > 0 ? sobelSoma / lapN : 0;
  const mediaGrade = diffGradeN > 0 ? diffGradeSoma / diffGradeN : 0;
  const mediaDentro = diffDentroN > 0 ? diffDentroSoma / diffDentroN : 0;
  // Blocos 8x8 muito comprimidos ficam lisos por dentro (mediaDentro ~= 0)
  // com degraus fortes exatamente na grade — antes isso retornava 1 (falso "sem bloco").
  const blocagem =
    mediaDentro > 0.25
      ? Math.min(4, mediaGrade / mediaDentro)
      : mediaGrade > 0.8
      ? Math.min(4, mediaGrade / 0.25)
      : 1;
  const ruido = ruidoN > 0 ? ruidoSoma / ruidoN : 0;

  return {
    nitidez: Math.round(nitidez * 100) / 100,
    energiaBorda: Math.round(energiaBorda * 100) / 100,
    blocagem: Math.round(blocagem * 1000) / 1000,
    ruido: Math.round(ruido * 100) / 100,
    contraste: Math.round(contraste * 100) / 100,
    brilhoMedio: Math.round(brilhoMedio * 10) / 10,
    saturacaoClipping: Math.round((clipCount / total) * 10000) / 10000,
  };
}

function mediaMetricas(lista: MetricasFrame[]): MetricasFrame {
  if (lista.length === 0) {
    return {
      nitidez: 0,
      energiaBorda: 0,
      blocagem: 1,
      ruido: 0,
      contraste: 40,
      brilhoMedio: 128,
      saturacaoClipping: 0,
    };
  }
  const n = lista.length;
  const soma = (fn: (m: MetricasFrame) => number) => lista.reduce((a, m) => a + fn(m), 0) / n;
  return {
    nitidez: Math.round(soma((m) => m.nitidez) * 100) / 100,
    energiaBorda: Math.round(soma((m) => m.energiaBorda) * 100) / 100,
    blocagem: Math.round(soma((m) => m.blocagem) * 1000) / 1000,
    ruido: Math.round(soma((m) => m.ruido) * 100) / 100,
    contraste: Math.round(soma((m) => m.contraste) * 100) / 100,
    brilhoMedio: Math.round(soma((m) => m.brilhoMedio) * 10) / 10,
    saturacaoClipping: Math.round(soma((m) => m.saturacaoClipping) * 10000) / 10000,
  };
}

export function classificarDesfoque(m: MetricasFrame): NivelDesfoque {
  // Referência normalizada para frames de análise (~640px no lado maior):
  // - >= 180: vídeo bem nítido
  // - 85..180: nitidez moderada / leve desfoque
  // - 30..85: claramente borrado / fora de foco
  // - < 30: muito borrado
  if (m.nitidez >= 180 && m.energiaBorda >= 12) return 'nenhum';
  if (m.nitidez >= 85 && m.energiaBorda >= 7.5) return 'leve';
  if (m.nitidez >= 30 || m.energiaBorda >= 4.2) return 'medio';
  return 'grave';
}

export function classificarCompressao(bppEfetivo: number, blocagem: number): NivelCompressao {
  if (blocagem >= 1.28 || (bppEfetivo > 0 && bppEfetivo < 0.025)) return 'grave';
  if (blocagem >= 1.15 || (bppEfetivo > 0 && bppEfetivo < 0.048)) return 'media';
  if (blocagem >= 1.06 || (bppEfetivo > 0 && bppEfetivo < 0.075)) return 'leve';
  return 'nenhuma';
}

export function classificarRuido(ruido: number): NivelRuido {
  if (ruido >= 4.5) return 'alto';
  if (ruido >= 2.2) return 'medio';
  return 'baixo';
}

export function classificarContraste(m: MetricasFrame): NivelContraste {
  if (m.saturacaoClipping > 0.12) return 'estourado';
  if (m.contraste < 38) return 'baixo';
  return 'bom';
}

/**
 * Monta o plano de restauração combinando o diagnóstico medido (desfoque,
 * blocagem, ruído, contraste, bpp) com o modo escolhido.
 */
export function planejarRestauracaoVideo(
  diag: Pick<
    DiagnosticoVideo,
    'largura' | 'altura' | 'fps' | 'desfoque' | 'compressao' | 'ruido' | 'contraste' | 'bppEfetivo'
  >,
  opcoes: {
    modo?: ModoMelhoria;
    upscale?: 'auto' | number;
    maxDimensao?: number;
    filtrosSuportados?: string[];
  } = {},
): PlanoRestauracao {
  const modo: ModoMelhoria = opcoes.modo ?? 'auto';
  const maxDim = Math.max(480, Math.min(2560, opcoes.maxDimensao ?? 1920));
  const suportados = new Set(
    opcoes.filtrosSuportados && opcoes.filtrosSuportados.length > 0
      ? opcoes.filtrosSuportados
      : ['deblock', 'hqdn3d', 'unsharp', 'cas', 'eq', 'gradfun', 'scale'],
  );

  // Escala inteligente: amplia fonte pequena/média sem explodir CPU/arquivo
  const maiorLado = Math.max(diag.largura || 1, diag.altura || 1);
  let escala = 1;
  if (typeof opcoes.upscale === 'number' && Number.isFinite(opcoes.upscale) && opcoes.upscale >= 1) {
    escala = opcoes.upscale;
  } else {
    if (maiorLado <= 640) escala = 2.0;
    else if (maiorLado <= 960) escala = 1.5;
    else if (maiorLado <= 1280) escala = diag.desfoque === 'grave' || diag.desfoque === 'medio' ? 1.25 : 1.5;
    else escala = 1.0;
  }
  const tetoEscala = maxDim / maiorLado;
  escala = Math.max(1, Math.min(escala, tetoEscala >= 1 ? tetoEscala : 1));

  const larguraSaida = par(diag.largura * escala);
  const alturaSaida = par(diag.altura * escala);
  const houveUpscale = larguraSaida > diag.largura || alturaSaida > diag.altura;

  // 1) Deblock: forte só quando há blocagem real 8x8 ou compressão pesada
  let deblockForca =
    diag.compressao === 'grave' ? 0.85
    : diag.compressao === 'media' ? 0.55
    : diag.compressao === 'leve' ? 0.25
    : 0;

  // 2) Denoise: suave em vídeo puramente borrado (senão apaga o resto do detalhe)
  let denoiseForca =
    diag.ruido === 'alto' ? 0.65
    : diag.ruido === 'medio' ? 0.35
    : diag.compressao === 'grave' ? 0.3
    : diag.compressao === 'media' ? 0.16
    : 0;

  // 3) Deblur multi-escala (unsharp largo + médio + fino) + CAS
  //    É aqui que vídeos borrados realmente ganham vida!
  let deblurLargo =
    diag.desfoque === 'grave' ? 1.15
    : diag.desfoque === 'medio' ? 0.82
    : diag.desfoque === 'leve' ? 0.42
    : 0;
  let deblurMedio =
    diag.desfoque === 'grave' ? 1.05
    : diag.desfoque === 'medio' ? 0.78
    : diag.desfoque === 'leve' ? 0.48
    : 0.22;
  let deblurFino =
    diag.desfoque === 'grave' ? 0.75
    : diag.desfoque === 'medio' ? 0.58
    : diag.desfoque === 'leve' ? 0.42
    : 0.24;
  let casForca =
    diag.desfoque === 'grave' ? 0.72
    : diag.desfoque === 'medio' ? 0.58
    : diag.desfoque === 'leve' ? 0.46
    : 0.32;

  // Se houver ruído alto junto com desfoque, segura o fino para não criar chuvisco
  if (diag.ruido === 'alto') {
    deblurFino *= 0.6;
    casForca *= 0.82;
  }

  // 4) Contraste e vibrância: recupera vídeo lavado/opaco sem estourar
  let contrasteFator = diag.contraste === 'baixo' ? 1.12 : diag.contraste === 'estourado' ? 0.98 : 1.04;
  let saturacaoFator = diag.contraste === 'baixo' ? 1.12 : diag.contraste === 'estourado' ? 1.0 : 1.05;
  let gammaFator = diag.contraste === 'baixo' ? 1.02 : 1.0;

  // 5) Deband: só em compressão visível (não em blur puro!)
  let debandForca =
    diag.compressao === 'grave' ? 0.7
    : diag.compressao === 'media' ? 0.35
    : 0;

  // Ajustes finos conforme o modo escolhido pelo usuário
  if (modo === 'desborrado') {
    if (diag.desfoque === 'nenhum') {
      // Já nítido: aplica reforço controlado para não gerar halo ou inflar o arquivo
      deblurLargo = Math.max(deblurLargo, 0.28);
      deblurMedio = Math.max(deblurMedio, 0.42);
      deblurFino = Math.max(deblurFino, 0.34);
      casForca = Math.max(casForca, 0.42);
      contrasteFator = Math.max(contrasteFator, 1.04);
    } else if (diag.desfoque === 'leve') {
      deblurLargo = Math.max(deblurLargo, 0.62);
      deblurMedio = Math.max(deblurMedio, 0.68);
      deblurFino = Math.max(deblurFino, 0.48);
      casForca = Math.max(casForca, 0.54);
      contrasteFator = Math.max(contrasteFator, 1.06);
    } else {
      // Desfoque médio/grave: desborrado multi-escala forte
      deblurLargo = Math.max(deblurLargo, 1.02) * 1.15;
      deblurMedio = Math.max(deblurMedio, 0.92) * 1.12;
      deblurFino = Math.max(deblurFino, 0.62) * 1.1;
      casForca = Math.max(casForca, 0.6) * 1.1;
      contrasteFator = Math.max(contrasteFator, 1.08);
    }
    denoiseForca *= 0.55; // preserva micro-detalhe
    debandForca = Math.min(debandForca, 0.2);
  } else if (modo === 'nitido') {
    deblurLargo = Math.max(deblurLargo, 0.45);
    deblurMedio = Math.max(deblurMedio, 0.62);
    deblurFino = Math.max(deblurFino, 0.5);
    casForca = Math.max(casForca, 0.55);
  } else if (modo === 'restaurar') {
    deblockForca = Math.max(deblockForca, 0.65);
    denoiseForca = Math.max(denoiseForca, 0.4);
    deblurLargo = Math.max(deblurLargo, 0.95);
    deblurMedio = Math.max(deblurMedio, 0.85);
    deblurFino = Math.max(deblurFino, 0.55);
    casForca = Math.max(casForca, 0.6);
    contrasteFator = Math.max(contrasteFator, 1.09);
    saturacaoFator = Math.max(saturacaoFator, 1.09);
    debandForca = Math.max(debandForca, 0.4);
  }

  // Travas de segurança (evita halo, saturação estourada ou imagem plástica)
  deblockForca = clamp(deblockForca, 0, 1);
  denoiseForca = clamp(denoiseForca, 0, 1);
  deblurLargo = clamp(deblurLargo, 0, 1.6);
  deblurMedio = clamp(deblurMedio, 0, 1.4);
  deblurFino = clamp(deblurFino, 0, 1.1);
  casForca = clamp(casForca, 0, 0.92);
  contrasteFator = clamp(contrasteFator, 0.95, 1.18);
  saturacaoFator = clamp(saturacaoFator, 0.96, 1.18);
  gammaFator = clamp(gammaFator, 0.94, 1.08);
  debandForca = clamp(debandForca, 0, 1);

  const filtros: string[] = [];
  const etapas: string[] = [];

  if (deblockForca > 0.1 && suportados.has('deblock')) {
    const tipo = deblockForca >= 0.6 ? 'strong' : 'weak';
    const alpha = clamp(0.06 + deblockForca * 0.12, 0.04, 0.22).toFixed(3);
    const beta = clamp(0.04 + deblockForca * 0.08, 0.03, 0.14).toFixed(3);
    filtros.push(`deblock=filter=${tipo}:block=8:alpha=${alpha}:beta=${beta}`);
    etapas.push(`Deblock (${tipo})`);
  }

  if (denoiseForca > 0.08 && suportados.has('hqdn3d')) {
    const lumaS = (0.8 + denoiseForca * 2.8).toFixed(2);
    const chromaS = (0.6 + denoiseForca * 2.2).toFixed(2);
    const lumaT = (1.2 + denoiseForca * 3.8).toFixed(2);
    const chromaT = (0.8 + denoiseForca * 2.6).toFixed(2);
    filtros.push(`hqdn3d=${lumaS}:${chromaS}:${lumaT}:${chromaT}`);
    etapas.push('Denoise 3D');
  }

  if (houveUpscale && suportados.has('scale')) {
    filtros.push(`scale=${larguraSaida}:${alturaSaida}:flags=lanczos+accurate_rnd+full_chroma_int`);
    etapas.push(`Upscale Lanczos (${larguraSaida}x${alturaSaida})`);
  } else if (larguraSaida !== diag.largura || alturaSaida !== diag.altura) {
    filtros.push(`scale=${larguraSaida}:${alturaSaida}`);
  }

  if (suportados.has('unsharp')) {
    if (deblurLargo > 0.15) {
      const chromaAmt = clamp(deblurLargo * 0.18, 0, 0.25).toFixed(2);
      filtros.push(`unsharp=lx=9:ly=9:la=${deblurLargo.toFixed(2)}:cx=5:cy=5:ca=${chromaAmt}`);
      etapas.push('Desborrado amplo (9x9)');
    }
    if (deblurMedio > 0.12) {
      const chromaAmt = clamp(deblurMedio * 0.15, 0, 0.2).toFixed(2);
      filtros.push(`unsharp=lx=5:ly=5:la=${deblurMedio.toFixed(2)}:cx=3:cy=3:ca=${chromaAmt}`);
      etapas.push('Recuperação de foco (5x5)');
    }
    if (deblurFino > 0.12) {
      filtros.push(`unsharp=lx=3:ly=3:la=${deblurFino.toFixed(2)}:cx=3:cy=3:ca=0.00`);
      etapas.push('Nitidez fina (3x3)');
    }
  }

  if (casForca > 0.05 && suportados.has('cas')) {
    filtros.push(`cas=strength=${casForca.toFixed(2)}`);
    etapas.push('CAS anti-halo');
  }

  if (
    suportados.has('eq') &&
    (Math.abs(contrasteFator - 1) > 0.01 || Math.abs(saturacaoFator - 1) > 0.01 || Math.abs(gammaFator - 1) > 0.01)
  ) {
    filtros.push(
      `eq=contrast=${contrasteFator.toFixed(3)}:saturation=${saturacaoFator.toFixed(3)}:gamma=${gammaFator.toFixed(3)}`,
    );
    etapas.push('Contraste e cor');
  }

  if (debandForca > 0.15 && suportados.has('gradfun')) {
    const gf = (0.7 + debandForca * 1.1).toFixed(2);
    filtros.push(`gradfun=strength=${gf}:radius=12`);
    etapas.push('Deband');
  }

  // CRF baixo para preservar nitidez recuperada sem inflar vídeos já limpos
  const crf = diag.desfoque === 'grave' ? 17 : diag.desfoque === 'medio' || modo === 'restaurar' ? 18 : 20;

  return {
    modo,
    larguraSaida,
    alturaSaida,
    escala: Math.round((larguraSaida / Math.max(1, diag.largura)) * 100) / 100,
    deblockForca,
    denoiseForca,
    deblurLargo,
    deblurMedio,
    deblurFino,
    casForca,
    contrasteFator,
    saturacaoFator,
    gammaFator,
    debandForca,
    crf,
    filtros,
    etapas,
  };
}

async function sondarMetadados(
  filePath: string,
  ffmpeg: string,
  ffprobe: string | null,
): Promise<{
  largura: number;
  altura: number;
  fps: number;
  duracaoSeg: number;
  bitrateVideoKbps: number;
  codecVideo: string;
  pixFmt: string;
  temAudio: boolean;
  codecAudio: string;
  bitrateAudioKbps: number;
}> {
  if (ffprobe) {
    try {
      const { stdout } = await execFileAsync(
        ffprobe,
        ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath],
        { timeout: 15000, maxBuffer: 4 * 1024 * 1024 },
      );
      const info = JSON.parse(stdout);
      const streams: any[] = Array.isArray(info.streams) ? info.streams : [];
      const vStream = streams.find((s) => s.codec_type === 'video');
      const aStream = streams.find((s) => s.codec_type === 'audio');
      if (!vStream) throw new Error('Arquivo sem trilha de vídeo.');

      let largura = Number(vStream.width) || 0;
      let altura = Number(vStream.height) || 0;
      // Considera rotação nos metadados (vídeo vertical de celular)
      const sideData = Array.isArray(vStream.side_data_list) ? vStream.side_data_list : [];
      const rotObj = sideData.find((d: any) => typeof d.rotation === 'number');
      const rotTag = Number(vStream.tags?.rotate ?? rotObj?.rotation ?? 0);
      if (Math.abs(rotTag % 180) === 90 && largura > 0 && altura > 0) {
        [largura, altura] = [altura, largura];
      }

      const fps = parseFps(vStream.avg_frame_rate || vStream.r_frame_rate);
      const duracaoSeg = Number(vStream.duration || info.format?.duration || 0) || 0;
      const formatBitrate = Number(info.format?.bit_rate || 0) / 1000;
      const bitrateAudioKbps = aStream ? Math.round(Number(aStream.bit_rate || 0) / 1000) : 0;
      let bitrateVideoKbps = Math.round(Number(vStream.bit_rate || 0) / 1000);
      if (!bitrateVideoKbps && formatBitrate > 0) {
        bitrateVideoKbps = Math.max(0, Math.round(formatBitrate - bitrateAudioKbps));
      }

      return {
        largura,
        altura,
        fps,
        duracaoSeg,
        bitrateVideoKbps,
        codecVideo: String(vStream.codec_name || 'unknown'),
        pixFmt: String(vStream.pix_fmt || 'yuv420p'),
        temAudio: Boolean(aStream),
        codecAudio: aStream ? String(aStream.codec_name || 'unknown') : '',
        bitrateAudioKbps,
      };
    } catch {
      // Fallback para ffmpeg -i logo abaixo
    }
  }

  // Fallback via stderr do ffmpeg -i
  let stderr = '';
  try {
    await execFileAsync(ffmpeg, ['-hide_banner', '-i', filePath], { timeout: 10000 });
  } catch (e: any) {
    stderr = String(e?.stderr || '');
  }
  const durM = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const duracaoSeg = durM ? Number(durM[1]) * 3600 + Number(durM[2]) * 60 + Number(durM[3]) : 0;
  const videoM = stderr.match(/Video:\s*([a-zA-Z0-9_]+).*?(\d{2,5})x(\d{2,5})/);
  const fpsM = stderr.match(/(\d+(?:\.\d+)?)\s*fps/);
  const brM = stderr.match(/bitrate:\s*(\d+)\s*kb\/s/);
  const audioM = stderr.match(/Audio:\s*([a-zA-Z0-9_]+)/);
  if (!videoM) throw new Error('Não foi possível ler as informações do vídeo.');

  return {
    largura: Number(videoM[2]),
    altura: Number(videoM[3]),
    fps: fpsM ? clamp(Number(fpsM[1]), 1, 240) : 30,
    duracaoSeg,
    bitrateVideoKbps: brM ? Number(brM[1]) : 0,
    codecVideo: videoM[1],
    pixFmt: 'yuv420p',
    temAudio: Boolean(audioM),
    codecAudio: audioM ? audioM[1] : '',
    bitrateAudioKbps: 0,
  };
}

/**
 * Extrai até 4 frames distribuídos pelo vídeo em raw gray8 (Y) a uma resolução
 * fixa de análise (~640px no lado maior) e mede nitidez/blocagem/ruído/contraste.
 */
export async function medirMetricasVideo(
  filePath: string,
  duracaoSeg: number,
  largura: number,
  altura: number,
  ffmpegPath?: string,
  maxLadoAnalise = 640,
): Promise<MetricasFrame> {
  const ffmpeg = ffmpegPath || localizarBinario(FFMPEG_CANDIDATOS);
  if (!ffmpeg || !largura || !altura) {
    return mediaMetricas([]);
  }

  // Resolução fixa de análise: garante que nitidez seja comparável antes/depois
  const ladoMaior = Math.max(largura, altura);
  const teto = Math.max(160, Math.min(640, maxLadoAnalise));
  const fator = Math.min(1, teto / ladoMaior);
  const aW = par(largura * fator);
  const aH = par(altura * fator);
  const bytesPorFrame = aW * aH;

  const pontos =
    duracaoSeg >= 4
      ? [duracaoSeg * 0.15, duracaoSeg * 0.4, duracaoSeg * 0.65, duracaoSeg * 0.85]
      : duracaoSeg >= 1
      ? [duracaoSeg * 0.25, duracaoSeg * 0.7]
      : [0];

  const resultados: MetricasFrame[] = [];
  for (const seg of pontos) {
    try {
      const { stdout } = await execFileAsync(
        ffmpeg,
        [
          '-v', 'error',
          '-ss', seg.toFixed(2),
          '-i', filePath,
          '-frames:v', '1',
          '-vf', `scale=${aW}:${aH}:flags=bicubic`,
          '-f', 'rawvideo',
          '-pix_fmt', 'gray',
          'pipe:1',
        ],
        { encoding: 'buffer', maxBuffer: bytesPorFrame + 1024 * 64, timeout: 15000 },
      );
      if (Buffer.isBuffer(stdout) && stdout.length >= bytesPorFrame) {
        resultados.push(analisarFrameLuma(new Uint8Array(stdout.buffer, stdout.byteOffset, bytesPorFrame), aW, aH));
      }
    } catch {
      // Pula frame inacessível (ex.: fim do arquivo)
    }
  }

  return mediaMetricas(resultados);
}

export async function diagnosticarVideo(filePath: string): Promise<DiagnosticoVideo> {
  const info = await verificarFerramentasVideo();
  if (!info.ffmpeg) {
    throw new Error('FFmpeg não está disponível neste servidor.');
  }
  const meta = await sondarMetadados(filePath, info.ffmpeg, info.ffprobe);
  const metricas = await medirMetricasVideo(filePath, meta.duracaoSeg, meta.largura, meta.altura, info.ffmpeg);

  const ef = EFICIENCIA_CODEC[meta.codecVideo.toLowerCase()] ?? 1.0;
  const fpsAjustado = 30 * Math.pow(Math.max(meta.fps, 1) / 30, 0.6);
  const bppEfetivo =
    meta.largura && meta.altura && meta.bitrateVideoKbps > 0
      ? (meta.bitrateVideoKbps * 1000 * ef) / (meta.largura * meta.altura * fpsAjustado)
      : 0;

  const desfoque = classificarDesfoque(metricas);
  const compressao = classificarCompressao(bppEfetivo, metricas.blocagem);
  const ruido = classificarRuido(metricas.ruido);
  const contraste = classificarContraste(metricas);

  const problemas: string[] = [];
  if (desfoque === 'grave') problemas.push('muito borrado');
  else if (desfoque === 'medio') problemas.push('borrado / fora de foco');
  else if (desfoque === 'leve') problemas.push('leve suavidade');
  if (compressao === 'grave') problemas.push('blocos fortes');
  else if (compressao === 'media') problemas.push('compressão visível');
  if (ruido === 'alto') problemas.push('ruído alto');
  if (contraste === 'baixo') problemas.push('contraste lavado');
  const resumo = problemas.length > 0 ? problemas.join(', ') : 'qualidade boa (refino leve)';

  return {
    ...meta,
    bppEfetivo: Math.round(bppEfetivo * 10000) / 10000,
    metricas,
    desfoque,
    compressao,
    ruido,
    contraste,
    resumo,
  };
}

/**
 * Executa a melhoria completa de um arquivo de vídeo em disco via FFmpeg
 * e verifica objetivamente o ganho de nitidez/blocagem na saída.
 */
export async function melhorarVideoComFfmpeg(
  inputPath: string,
  opcoes: OpcoesMelhoriaServidor = {},
): Promise<ResultadoMelhoriaServidor> {
  const inicio = Date.now();
  const info = await verificarFerramentasVideo();
  if (!info.ffmpeg) {
    throw new Error('FFmpeg não está disponível neste servidor.');
  }
  if (!fs.existsSync(inputPath)) {
    throw new Error('Arquivo de vídeo de entrada não encontrado.');
  }

  const diagAntes = await diagnosticarVideo(inputPath);
  const plano = planejarRestauracaoVideo(diagAntes, {
    modo: opcoes.modo,
    upscale: opcoes.upscale,
    maxDimensao: opcoes.maxDimensao,
    filtrosSuportados: info.filtrosSuportados,
  });

  const tmpDir = opcoes.tmpDir || os.tmpdir();
  const outputPath = path.join(
    tmpDir,
    `downhub_enh_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.mp4`,
  );

  // Áudio: copia sem perda se já for AAC/MP3 compatível com MP4; senão AAC 192k
  const audioCodecLower = diagAntes.codecAudio.toLowerCase();
  const podeCopiarAudio = diagAntes.temAudio && (audioCodecLower === 'aac' || audioCodecLower === 'mp3');
  const audioArgs = !diagAntes.temAudio
    ? ['-an']
    : podeCopiarAudio
    ? ['-c:a', 'copy']
    : ['-c:a', 'aac', '-b:a', '192k'];

  const args = [
    '-y',
    '-hide_banner',
    '-i', inputPath,
    '-map', '0:v:0',
    ...(diagAntes.temAudio ? ['-map', '0:a:0?'] : []),
    ...(plano.filtros.length > 0 ? ['-vf', plano.filtros.join(',')] : []),
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', String(plano.crf),
    '-pix_fmt', 'yuv420p',
    '-profile:v', 'high',
    '-movflags', '+faststart',
    ...audioArgs,
    outputPath,
  ];

  try {
    await execFileAsync(info.ffmpeg, args, {
      timeout: opcoes.timeoutMs ?? 180_000,
      maxBuffer: 8 * 1024 * 1024,
    });

    if (!fs.existsSync(outputPath)) {
      throw new Error('FFmpeg não gerou o arquivo de saída.');
    }
    const stat = fs.statSync(outputPath);
    if (stat.size < 1024) {
      throw new Error('Arquivo melhorado saiu vazio ou corrompido.');
    }

    const metaDepois = await sondarMetadados(outputPath, info.ffmpeg, info.ffprobe);
    // Compara na mesma grade de pixels da entrada para não distorcer nitidez após upscale
    const maxLadoComparacao = Math.min(640, Math.max(diagAntes.largura, diagAntes.altura));
    const metricasDepois = await medirMetricasVideo(
      outputPath,
      metaDepois.duracaoSeg || diagAntes.duracaoSeg,
      metaDepois.largura || plano.larguraSaida,
      metaDepois.altura || plano.alturaSaida,
      info.ffmpeg,
      maxLadoComparacao,
    );

    const ganhoNitidezPct =
      diagAntes.metricas.nitidez > 0.5
        ? Math.round(((metricasDepois.nitidez - diagAntes.metricas.nitidez) / diagAntes.metricas.nitidez) * 100)
        : 0;
    const ganhoBordaPct =
      diagAntes.metricas.energiaBorda > 0.2
        ? Math.round(((metricasDepois.energiaBorda - diagAntes.metricas.energiaBorda) / diagAntes.metricas.energiaBorda) * 100)
        : 0;
    const excessoAntes = Math.max(0, diagAntes.metricas.blocagem - 1);
    const excessoDepois = Math.max(0, metricasDepois.blocagem - 1);
    const reducaoBlocagemPct =
      excessoAntes > 0.02
        ? Math.round(((excessoAntes - excessoDepois) / excessoAntes) * 100)
        : 0;

    return {
      outputPath,
      tamanhoBytes: stat.size,
      diagnosticoAntes: diagAntes,
      metricasDepois,
      larguraSaida: metaDepois.largura || plano.larguraSaida,
      alturaSaida: metaDepois.altura || plano.alturaSaida,
      bitrateDepoisKbps:
        metaDepois.bitrateVideoKbps ||
        Math.round((stat.size * 8) / Math.max(0.1, metaDepois.duracaoSeg || diagAntes.duracaoSeg) / 1000),
      ganhoNitidezPct,
      ganhoBordaPct,
      reducaoBlocagemPct,
      plano,
      tempoMs: Date.now() - inicio,
    };
  } catch (err) {
    try {
      if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
    } catch { /* ignore */ }
    throw err;
  }
}

/**
 * Baixa um vídeo de uma URL pública segura (anti-SSRF) para um arquivo temporário.
 */
export async function baixarVideoParaTemp(
  rawUrl: string,
  maxBytes = 150 * 1024 * 1024,
): Promise<string> {
  const url = urlPublicaSegura(rawUrl);
  if (!url) {
    throw new Error('URL inválida ou não permitida.');
  }

  const headers: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    Accept: '*/*',
  };
  if (/tiktok|byteoversea|muscdn/.test(url.hostname)) headers.Referer = 'https://www.tiktok.com/';
  else if (/instagram|fbcdn/.test(url.hostname)) headers.Referer = 'https://www.instagram.com/';
  else if (/twitter|twimg/.test(url.hostname)) headers.Referer = 'https://twitter.com/';
  else if (/reddit/.test(url.hostname)) headers.Referer = 'https://www.reddit.com/';

  // Valida redirects salto a salto contra SSRF
  let resp: Response | null = null;
  let atual = url.toString();
  for (let salto = 0; salto <= 5; salto++) {
    if (!urlPublicaSegura(atual)) throw new Error('Redirecionamento para endereço não permitido.');
    const r = await fetch(atual, {
      method: 'GET',
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(45_000),
    });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      atual = new URL(r.headers.get('location') as string, atual).toString();
      continue;
    }
    resp = r;
    break;
  }
  if (!resp || !resp.ok || !resp.body) {
    throw new Error(`Falha ao baixar vídeo de origem (${resp?.status ?? 'rede'}).`);
  }
  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/json')) {
    throw new Error('O endereço de origem não retornou um vídeo válido.');
  }
  const cl = Number(resp.headers.get('content-length') || 0);
  if (cl > maxBytes) {
    throw new Error('Vídeo grande demais para melhoria no servidor (máx. 150 MB).');
  }

  const tmpPath = path.join(
    os.tmpdir(),
    `downhub_in_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.mp4`,
  );
  let total = 0;
  const reader = resp.body.getReader();
  const ws = fs.createWriteStream(tmpPath);
  try {
    const nodeStream = new Readable({
      async read() {
        try {
          const { done, value } = await reader.read();
          if (done) {
            this.push(null);
            return;
          }
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            this.destroy(new Error('Vídeo excedeu o limite máximo (150 MB).'));
            return;
          }
          this.push(Buffer.from(value));
        } catch (e: any) {
          this.destroy(e);
        }
      },
    });
    await pipeline(nodeStream, ws);
    if (total < 1024) throw new Error('Arquivo de vídeo baixado está vazio.');
    return tmpPath;
  } catch (err) {
    ws.destroy();
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch { /* ignore */ }
    throw err;
  }
}
