import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { EFICIENCIA } from './melhorarQualidade'; import { validarFrameEnhanced } from './validarFrame';

export type EnhanceStage =
  | 'checking'
  | 'demuxing'
  | 'enhancing'
  | 'finalizing'
  | 'done'
  | 'fallback'
  | 'cancelled';

export interface EnhanceProgress {
  stage: EnhanceStage;
  /** Progresso normalizado de 0 a 1 */
  progress: number;
  currentFrame: number;
  totalFrames: number;
  /** Velocidade atual de processamento em frames/s */
  processingFps: number;
  /** Estimativa de tempo restante em segundos (null se indisponível) */
  etaSeconds: number | null;
  message: string;
}

export interface EnhanceVideoOptions {
  /** Sinal para cancelamento (AbortController.signal) */
  signal?: AbortSignal;
  /** Callback de progresso em tempo real */
  onProgress?: (info: EnhanceProgress) => void;
  /**
   * Se true, ao cancelar via AbortSignal retorna o Blob original com `cancelled: true`
   * em vez de lançar `AbortError`. Padrão: false (lança DOMException 'AbortError').
   */
  returnOriginalOnAbort?: boolean;
  /** Forçar fator de upscale (ex.: 1.5). Se omitido, decide automaticamente pelo bitrate/bpp. */
  upscaleFactor?: number;
  /** Resolução máxima permitida no maior eixo após upscale. Padrão: 2560 */
  maxOutputDimension?: number;
  /** Força da remoção de ruído/blocos (0..1). Se omitido, adapta ao bitrate. */
  denoiseStrength?: number;
  /** Força do deblocking em áreas planas (0..1). Se omitido, adapta ao bitrate. */
  deblockStrength?: number;
  /** Força do sharpen adaptativo (0..1). Se omitido, adapta ao bitrate. */
  sharpenStrength?: number;
  /** Força do desborrado multi-escala (0..1). Recupera vídeos borrados/fora de foco. */
  deblurStrength?: number;
  /** Força do deband em áreas planas (0..1). Mantido baixo em vídeos borrados. */
  debandStrength?: number;
  /** Recuperação sutil de micro-contraste/vibrância (0..0.35). Padrão adaptativo. */
  microContrast?: number;
  /** Contraste local largo com teto baixo (0..0.25). Padrão adaptativo. */
  clarityStrength?: number;
  /** Bitrate alvo de saída em bps. Se omitido, calcula automaticamente para preservar qualidade. */
  targetBitrate?: number;
  /** Preferência de aceleração de hardware no WebCodecs. Padrão: 'prefer-hardware' */
  hardwareAcceleration?: HardwareAcceleration;
  /** Teto de ETA (s) antes de desistir por lentidão. Padrão: 300 */
  limiteEtaSeg?: number;
}

export interface EnhanceVideoResult {
  blob: Blob;
  enhanced: boolean;
  cancelled: boolean;
  fallbackReason?: string;
  stats: {
    inputWidth: number;
    inputHeight: number;
    outputWidth: number;
    outputHeight: number;
    fps: number;
    totalFrames: number;
    inputBitrateBps: number;
    outputBitrateBps: number;
    inputCodec: string;
    outputCodec: string;
    renderer: 'webgl2' | 'canvas2d' | 'none';
    elapsedMs: number;
  };
}

/**
 * Melhora literalmente a qualidade visual de um vídeo MP4 no navegador do usuário
 * (frame a frame via WebCodecs + OffscreenCanvas/WebGL2 + mp4-muxer),
 * com fallback garantido para o arquivo original caso WebCodecs/codec não seja suportado.
 */
export async function enhanceVideoQuality(
  input: Blob | File | ArrayBuffer | Uint8Array,
  options: EnhanceVideoOptions = {},
): Promise<EnhanceVideoResult> {
  const startedAt = performance.now();
  const signal = options.signal;

  const toOriginalBlob = (): Blob => {
    if (input instanceof Blob) return input;
    if (input instanceof ArrayBuffer) return new Blob([input], { type: 'video/mp4' });
    return new Blob([input.slice().buffer as ArrayBuffer], {
      type: 'video/mp4',
    });
  };

  const originalBlob = toOriginalBlob();

  const emptyStats = (
    overrides: Partial<EnhanceVideoResult['stats']> = {},
  ): EnhanceVideoResult['stats'] => ({
    inputWidth: 0,
    inputHeight: 0,
    outputWidth: 0,
    outputHeight: 0,
    fps: 0,
    totalFrames: 0,
    inputBitrateBps: 0,
    outputBitrateBps: 0,
    inputCodec: 'unknown',
    outputCodec: 'none',
    renderer: 'none',
    elapsedMs: Math.round(performance.now() - startedAt),
    ...overrides,
  });

  const emitProgress = (info: EnhanceProgress): void => {
    try {
      options.onProgress?.(info);
    } catch {
      // Nunca permitir que erro de UI/callback interrompa o pipeline
    }
  };

  const handleAbortIfNeeded = (): EnhanceVideoResult | null => {
    if (!signal?.aborted) return null;
    emitProgress({
      stage: 'cancelled',
      progress: 0,
      currentFrame: 0,
      totalFrames: 0,
      processingFps: 0,
      etaSeconds: null,
      message: 'Aprimoramento cancelado pelo usuário.',
    });
    if (options.returnOriginalOnAbort) {
      return {
        blob: originalBlob,
        enhanced: false,
        cancelled: true,
        fallbackReason: 'cancelled',
        stats: emptyStats(),
      };
    }
    throw new DOMException('Video enhancement cancelled', 'AbortError');
  };

  const fallbackResult = (
    reason: string,
    statsOverrides: Partial<EnhanceVideoResult['stats']> = {},
  ): EnhanceVideoResult => {
    emitProgress({
      stage: 'fallback',
      progress: 1,
      currentFrame: 0,
      totalFrames: 0,
      processingFps: 0,
      etaSeconds: 0,
      message: `Download original mantido (${reason}).`,
    });
    return {
      blob: originalBlob,
      enhanced: false,
      cancelled: false,
      fallbackReason: reason,
      stats: emptyStats(statsOverrides),
    };
  };

  // ============================================================================
  // 1. Verificação inicial de suporte e cancelamento
  // ============================================================================
  const earlyAbort = handleAbortIfNeeded();
  if (earlyAbort) return earlyAbort;

  emitProgress({
    stage: 'checking',
    progress: 0.01,
    currentFrame: 0,
    totalFrames: 0,
    processingFps: 0,
    etaSeconds: null,
    message: 'Verificando suporte a WebCodecs e aceleração de vídeo...',
  });

  const hasWebCodecs =
    typeof VideoDecoder !== 'undefined' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof EncodedVideoChunk !== 'undefined';

  if (!hasWebCodecs) {
    return fallbackResult('WebCodecs API indisponível neste navegador');
  }

  // ============================================================================
  // 2. Tipos e helpers internos do Demuxer ISO BMFF (MP4 / fMP4)
  // ============================================================================
  interface DemuxedSample {
    offset: number;
    size: number;
    dtsUs: number;
    ptsUs: number;
    durationUs: number;
    isKey: boolean;
  }

  interface DemuxedVideoTrack {
    trackId: number;
    codec: string;
    codecFamily: 'avc' | 'hevc' | 'vp9' | 'av1' | 'other';
    width: number;
    height: number;
    rotation: 0 | 90 | 180 | 270;
    timescale: number;
    durationUs: number;
    fps: number;
    bitrateBps: number;
    description?: Uint8Array;
    samples: DemuxedSample[];
    colorPrimaries?: number;
    transferCharacteristics?: number;
    matrixCoefficients?: number;
    fullRange?: boolean;
  }

  interface DemuxedAudioTrack {
    trackId: number;
    codec: string;
    muxerCodec: 'aac' | 'opus' | null;
    numberOfChannels: number;
    sampleRate: number;
    timescale: number;
    description?: Uint8Array;
    samples: DemuxedSample[];
  }

  interface DemuxResult {
    video: DemuxedVideoTrack | null;
    audio: DemuxedAudioTrack | null;
  }

  const readFourCC = (view: DataView, pos: number): string =>
    String.fromCharCode(
      view.getUint8(pos),
      view.getUint8(pos + 1),
      view.getUint8(pos + 2),
      view.getUint8(pos + 3),
    );

  const readUint64AsNumber = (view: DataView, pos: number): number => {
    const hi = view.getUint32(pos);
    const lo = view.getUint32(pos + 4);
    return hi * 4294967296 + lo;
  };

  const iterateBoxes = (
    view: DataView,
    start: number,
    end: number,
    cb: (type: string, boxStart: number, bodyStart: number, boxEnd: number) => void,
  ): void => {
    let pos = start;
    while (pos + 8 <= end) {
      let size = view.getUint32(pos);
      const type = readFourCC(view, pos + 4);
      let headerSize = 8;

      if (size === 1) {
        if (pos + 16 > end) break;
        size = readUint64AsNumber(view, pos + 8);
        headerSize = 16;
      } else if (size === 0) {
        size = end - pos;
      }

      if (size < headerSize || pos + size > end) break;
      const boxEnd = pos + size;
      cb(type, pos, pos + headerSize, boxEnd);
      pos = boxEnd;
    }
  };

  const buildHevcCodecString = (boxType: string, hvcc: Uint8Array): string => {
    if (hvcc.length < 13) return `${boxType}.1.6.L120.90`;
    const b1 = hvcc[1];
    const profileSpaceBits = (b1 >> 6) & 0x03;
    const profileSpace = ['', 'A', 'B', 'C'][profileSpaceBits];
    const tier = (b1 & 0x20) !== 0 ? 'H' : 'L';
    const profileIdc = b1 & 0x1f;

    const compat =
      ((hvcc[2] << 24) | (hvcc[3] << 16) | (hvcc[4] << 8) | hvcc[5]) >>> 0;
    let revCompat = 0;
    for (let i = 0; i < 32; i++) {
      revCompat = (revCompat << 1) | ((compat >>> i) & 1);
    }
    const compatHex = (revCompat >>> 0).toString(16);

    const levelIdc = hvcc[12];
    const constraintBytes = Array.from(hvcc.slice(6, 12));
    while (constraintBytes.length > 0 && constraintBytes[constraintBytes.length - 1] === 0) {
      constraintBytes.pop();
    }
    const constraintSuffix =
      constraintBytes.length > 0
        ? '.' + constraintBytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('.')
        : '';

    return `${boxType}.${profileSpace}${profileIdc}.${compatHex}.${tier}${levelIdc}${constraintSuffix}`;
  };

  const buildAvcCodecString = (boxType: string, avcc: Uint8Array): string => {
    if (avcc.length < 4) return `${boxType}.64002a`;
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    return `${boxType}.${hex(avcc[1])}${hex(avcc[2])}${hex(avcc[3])}`;
  };

  const parseEsdsAudioSpecificConfig = (
    bytes: Uint8Array,
  ): { objectType: number; sampleRate?: number; channels?: number; asc: Uint8Array } | null => {
    // esds payload starts with 4 bytes FullBox (version + flags)
    let p = 4;
    const readDescrLen = (): number => {
      let len = 0;
      for (let i = 0; i < 4 && p < bytes.length; i++) {
        const b = bytes[p++];
        len = (len << 7) | (b & 0x7f);
        if ((b & 0x80) === 0) break;
      }
      return len;
    };

    const parseSection = (end: number): { objectType: number; asc: Uint8Array } | null => {
      let objectType = 2;
      while (p < end) {
        const tag = bytes[p++];
        const len = readDescrLen();
        const nextPos = Math.min(end, p + len);

        if (tag === 0x03) {
          // ES_Descriptor
          if (p + 3 <= nextPos) {
            p += 2; // ES_ID
            const flags = bytes[p++];
            if ((flags & 0x80) !== 0) p += 2;
            if ((flags & 0x40) !== 0 && p < nextPos) p += 1 + bytes[p];
            if ((flags & 0x20) !== 0) p += 2;
            const nested = parseSection(nextPos);
            if (nested) return nested;
          }
        } else if (tag === 0x04) {
          // DecoderConfigDescriptor
          if (p + 13 <= nextPos) {
            const oti = bytes[p];
            if (oti === 0x40) objectType = 2;
            p += 13;
            const nested = parseSection(nextPos);
            if (nested) return nested;
          }
        } else if (tag === 0x05) {
          // DecoderSpecificInfo = AudioSpecificConfig
          const asc = bytes.slice(p, nextPos);
          if (asc.length >= 2) {
            let aot = (asc[0] >> 3) & 0x1f;
            if (aot === 31 && asc.length >= 3) {
              aot = 32 + (((asc[0] & 0x07) << 3) | ((asc[1] >> 5) & 0x07));
            }
            return { objectType: aot || objectType, asc };
          }
        }
        p = nextPos;
      }
      return null;
    };

    const parsed = parseSection(bytes.length);
    if (!parsed) return null;

    const { asc, objectType } = parsed;
    const freqTable = [
      96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350,
    ];
    let sampleRate: number | undefined;
    let channels: number | undefined;

    if (asc.length >= 2 && (asc[0] >> 3) !== 31) {
      const freqIdx = ((asc[0] & 0x07) << 1) | ((asc[1] >> 7) & 0x01);
      if (freqIdx < freqTable.length) sampleRate = freqTable[freqIdx];
      const chCfg = (asc[1] >> 3) & 0x0f;
      if (chCfg >= 1 && chCfg <= 6) channels = chCfg;
      else if (chCfg === 7) channels = 8;
    }

    return { objectType, sampleRate, channels, asc };
  };

  const parseRotationFromTkhdMatrix = (view: DataView, matrixPos: number): 0 | 90 | 180 | 270 => {
    const a = view.getInt32(matrixPos) / 65536;
    const b = view.getInt32(matrixPos + 4) / 65536;
    const deg = Math.round((Math.atan2(b, a) * 180) / Math.PI);
    const norm = ((deg % 360) + 360) % 360;
    if (norm >= 45 && norm < 135) return 90;
    if (norm >= 135 && norm < 225) return 180;
    if (norm >= 225 && norm < 315) return 270;
    return 0;
  };

  const demuxMp4 = (buffer: ArrayBuffer): DemuxResult => {
    const view = new DataView(buffer);
    const u8 = new Uint8Array(buffer);
    const len = buffer.byteLength;

    interface TrexDefault {
      defaultSampleDuration: number;
      defaultSampleSize: number;
      defaultSampleFlags: number;
    }

    interface ParsedTrackRaw {
      trackId: number;
      handlerType: string;
      timescale: number;
      durationTicks: number;
      rotation: 0 | 90 | 180 | 270;
      codec: string;
      codecFamily: 'avc' | 'hevc' | 'vp9' | 'av1' | 'other';
      width: number;
      height: number;
      description?: Uint8Array;
      colorPrimaries?: number;
      transferCharacteristics?: number;
      matrixCoefficients?: number;
      fullRange?: boolean;
      audioChannels: number;
      audioSampleRate: number;
      audioMuxerCodec: 'aac' | 'opus' | null;
      stts: Array<{ count: number; delta: number }>;
      ctts: Array<{ count: number; offset: number }>;
      stsc: Array<{ firstChunk: number; samplesPerChunk: number }>;
      stszConstant: number;
      stszSizes: number[];
      chunkOffsets: number[];
      syncSamples: Set<number> | null;
      samples: DemuxedSample[];
    }

    const trexMap = new Map<number, TrexDefault>();
    const tracks: ParsedTrackRaw[] = [];
    const moofPositions: Array<{ moofStart: number; bodyStart: number; boxEnd: number }> = [];

    const parseStbl = (track: ParsedTrackRaw, stblStart: number, stblEnd: number): void => {
      iterateBoxes(view, stblStart, stblEnd, (type, _bs, bodyStart, boxEnd) => {
        if (type === 'stsd') {
          if (bodyStart + 8 > boxEnd) return;
          const entryCount = view.getUint32(bodyStart + 4);
          if (entryCount < 1) return;
          const entryPos = bodyStart + 8;
          if (entryPos + 8 > boxEnd) return;
          const entrySize = view.getUint32(entryPos);
          const entryType = readFourCC(view, entryPos + 4);
          const entryEnd = Math.min(boxEnd, entryPos + entrySize);

          if (track.handlerType === 'vide' && entryPos + 86 <= entryEnd) {
            track.width = view.getUint16(entryPos + 32);
            track.height = view.getUint16(entryPos + 34);
            iterateBoxes(view, entryPos + 86, entryEnd, (cType, _cbs, cBody, cEnd) => {
              const payload = u8.slice(cBody, cEnd);
              if (cType === 'avcC' && (entryType === 'avc1' || entryType === 'avc3')) {
                track.description = payload;
                track.codec = buildAvcCodecString(entryType, payload);
                track.codecFamily = 'avc';
              } else if (cType === 'hvcC' && (entryType === 'hvc1' || entryType === 'hev1')) {
                track.description = payload;
                track.codec = buildHevcCodecString(entryType, payload);
                track.codecFamily = 'hevc';
              } else if (cType === 'vpcC' && entryType === 'vp09') {
                track.description = payload;
                if (payload.length >= 7) {
                  const prof = payload[4].toString().padStart(2, '0');
                  const lvl = payload[5].toString().padStart(2, '0');
                  const bits = ((payload[6] >> 4) & 0x0f).toString().padStart(2, '0');
                  track.codec = `vp09.${prof}.${lvl}.${bits}`;
                } else {
                  track.codec = 'vp09.00.10.08';
                }
                track.codecFamily = 'vp9';
              } else if (cType === 'av1C' && entryType === 'av01') {
                track.description = payload;
                if (payload.length >= 4) {
                  const seqProfile = (payload[1] >> 5) & 0x07;
                  const seqLevel = (payload[1] & 0x1f).toString().padStart(2, '0');
                  const tier = (payload[2] & 0x80) !== 0 ? 'H' : 'M';
                  const highBit = (payload[2] & 0x40) !== 0;
                  const twelveBit = (payload[2] & 0x20) !== 0;
                  const bitDepth = highBit ? (twelveBit ? '12' : '10') : '08';
                  track.codec = `av01.${seqProfile}.${seqLevel}${tier}.${bitDepth}`;
                } else {
                  track.codec = 'av01.0.08M.08';
                }
                track.codecFamily = 'av1';
              } else if (cType === 'colr' && cBody + 11 <= cEnd) {
                const colrType = readFourCC(view, cBody);
                if (colrType === 'nclx') {
                  track.colorPrimaries = view.getUint16(cBody + 4);
                  track.transferCharacteristics = view.getUint16(cBody + 6);
                  track.matrixCoefficients = view.getUint16(cBody + 8);
                  track.fullRange = (view.getUint8(cBody + 10) & 0x80) !== 0;
                }
              }
            });
          } else if (track.handlerType === 'soun' && entryPos + 36 <= entryEnd) {
            const version = view.getUint16(entryPos + 16);
            track.audioChannels = view.getUint16(entryPos + 24);
            track.audioSampleRate = view.getUint32(entryPos + 32) >>> 16;
            const childStart =
              entryPos + (version === 1 ? 52 : version === 2 ? 72 : 36);

            if (entryType === 'mp4a') {
              track.audioMuxerCodec = 'aac';
              track.codec = 'mp4a.40.2';
              if (childStart < entryEnd) {
                iterateBoxes(view, childStart, entryEnd, (cType, _cbs, cBody, cEnd) => {
                  if (cType === 'esds') {
                    const parsed = parseEsdsAudioSpecificConfig(u8.slice(cBody, cEnd));
                    if (parsed) {
                      track.codec = `mp4a.40.${parsed.objectType}`;
                      track.description = parsed.asc;
                      if (parsed.sampleRate && track.audioSampleRate === 0) {
                        track.audioSampleRate = parsed.sampleRate;
                      }
                      if (parsed.channels && track.audioChannels === 0) {
                        track.audioChannels = parsed.channels;
                      }
                    }
                  }
                });
              }
            } else if (entryType === 'Opus') {
              track.audioMuxerCodec = 'opus';
              track.codec = 'opus';
              if (childStart < entryEnd) {
                iterateBoxes(view, childStart, entryEnd, (cType, _cbs, cBody, cEnd) => {
                  if (cType === 'dOps') {
                    track.description = u8.slice(cBody, cEnd);
                  }
                });
              }
            } else {
              track.codec = entryType;
              track.audioMuxerCodec = null;
            }
          }
        } else if (type === 'stts' && bodyStart + 8 <= boxEnd) {
          const count = view.getUint32(bodyStart + 4);
          let p = bodyStart + 8;
          for (let i = 0; i < count && p + 8 <= boxEnd; i++, p += 8) {
            track.stts.push({ count: view.getUint32(p), delta: view.getUint32(p + 4) });
          }
        } else if (type === 'ctts' && bodyStart + 8 <= boxEnd) {
          const version = view.getUint8(bodyStart);
          const count = view.getUint32(bodyStart + 4);
          let p = bodyStart + 8;
          for (let i = 0; i < count && p + 8 <= boxEnd; i++, p += 8) {
            const c = view.getUint32(p);
            const off = version === 1 ? view.getInt32(p + 4) : view.getUint32(p + 4);
            track.ctts.push({ count: c, offset: off });
          }
        } else if (type === 'stsc' && bodyStart + 8 <= boxEnd) {
          const count = view.getUint32(bodyStart + 4);
          let p = bodyStart + 8;
          for (let i = 0; i < count && p + 12 <= boxEnd; i++, p += 12) {
            track.stsc.push({
              firstChunk: view.getUint32(p),
              samplesPerChunk: view.getUint32(p + 4),
            });
          }
        } else if (type === 'stsz' && bodyStart + 12 <= boxEnd) {
          track.stszConstant = view.getUint32(bodyStart + 4);
          const sampleCount = view.getUint32(bodyStart + 8);
          if (track.stszConstant === 0) {
            let p = bodyStart + 12;
            for (let i = 0; i < sampleCount && p + 4 <= boxEnd; i++, p += 4) {
              track.stszSizes.push(view.getUint32(p));
            }
          } else {
            for (let i = 0; i < sampleCount; i++) {
              track.stszSizes.push(track.stszConstant);
            }
          }
        } else if (type === 'stco' && bodyStart + 8 <= boxEnd) {
          const count = view.getUint32(bodyStart + 4);
          let p = bodyStart + 8;
          for (let i = 0; i < count && p + 4 <= boxEnd; i++, p += 4) {
            track.chunkOffsets.push(view.getUint32(p));
          }
        } else if (type === 'co64' && bodyStart + 8 <= boxEnd) {
          const count = view.getUint32(bodyStart + 4);
          let p = bodyStart + 8;
          for (let i = 0; i < count && p + 8 <= boxEnd; i++, p += 8) {
            track.chunkOffsets.push(readUint64AsNumber(view, p));
          }
        } else if (type === 'stss' && bodyStart + 8 <= boxEnd) {
          const count = view.getUint32(bodyStart + 4);
          const set = new Set<number>();
          let p = bodyStart + 8;
          for (let i = 0; i < count && p + 4 <= boxEnd; i++, p += 4) {
            set.add(view.getUint32(p));
          }
          track.syncSamples = set;
        }
      });
    };

    const parseTrak = (trakStart: number, trakEnd: number): void => {
      const track: ParsedTrackRaw = {
        trackId: 0,
        handlerType: '',
        timescale: 1,
        durationTicks: 0,
        rotation: 0,
        codec: '',
        codecFamily: 'other',
        width: 0,
        height: 0,
        audioChannels: 0,
        audioSampleRate: 0,
        audioMuxerCodec: null,
        stts: [],
        ctts: [],
        stsc: [],
        stszConstant: 0,
        stszSizes: [],
        chunkOffsets: [],
        syncSamples: null,
        samples: [],
      };

      iterateBoxes(view, trakStart, trakEnd, (type, _bs, bodyStart, boxEnd) => {
        if (type === 'tkhd' && bodyStart + 8 <= boxEnd) {
          const version = view.getUint8(bodyStart);
          if (version === 0 && bodyStart + 84 <= boxEnd) {
            track.trackId = view.getUint32(bodyStart + 12);
            track.rotation = parseRotationFromTkhdMatrix(view, bodyStart + 40);
          } else if (version === 1 && bodyStart + 96 <= boxEnd) {
            track.trackId = view.getUint32(bodyStart + 20);
            track.rotation = parseRotationFromTkhdMatrix(view, bodyStart + 52);
          }
        } else if (type === 'mdia') {
          iterateBoxes(view, bodyStart, boxEnd, (mType, _mbs, mBody, mEnd) => {
            if (mType === 'mdhd' && mBody + 20 <= mEnd) {
              const version = view.getUint8(mBody);
              if (version === 0 && mBody + 20 <= mEnd) {
                track.timescale = view.getUint32(mBody + 12);
                track.durationTicks = view.getUint32(mBody + 16);
              } else if (version === 1 && mBody + 32 <= mEnd) {
                track.timescale = view.getUint32(mBody + 20);
                track.durationTicks = readUint64AsNumber(view, mBody + 24);
              }
            } else if (mType === 'hdlr' && mBody + 12 <= mEnd) {
              track.handlerType = readFourCC(view, mBody + 8);
            } else if (mType === 'minf') {
              iterateBoxes(view, mBody, mEnd, (minfType, _nbs, minfBody, minfEnd) => {
                if (minfType === 'stbl') {
                  parseStbl(track, minfBody, minfEnd);
                }
              });
            }
          });
        }
      });

      if (track.trackId > 0 && (track.handlerType === 'vide' || track.handlerType === 'soun')) {
        tracks.push(track);
      }
    };

    // Varredura top-level
    iterateBoxes(view, 0, len, (type, boxStart, bodyStart, boxEnd) => {
      if (type === 'moov') {
        iterateBoxes(view, bodyStart, boxEnd, (mType, _mbs, mBody, mEnd) => {
          if (mType === 'trak') {
            parseTrak(mBody, mEnd);
          } else if (mType === 'mvex') {
            iterateBoxes(view, mBody, mEnd, (xType, _xbs, xBody, xEnd) => {
              if (xType === 'trex' && xBody + 24 <= xEnd) {
                const trackId = view.getUint32(xBody + 4);
                trexMap.set(trackId, {
                  defaultSampleDuration: view.getUint32(xBody + 12),
                  defaultSampleSize: view.getUint32(xBody + 16),
                  defaultSampleFlags: view.getUint32(xBody + 20),
                });
              }
            });
          }
        });
      } else if (type === 'moof') {
        moofPositions.push({ moofStart: boxStart, bodyStart, boxEnd });
      }
    });

    // Monta amostras a partir de stbl (MP4 clássico)
    for (const track of tracks) {
      if (track.stszSizes.length > 0 && track.chunkOffsets.length > 0) {
        const totalSamples = track.stszSizes.length;
        const deltas: number[] = new Array(totalSamples);
        let sIdx = 0;
        for (const entry of track.stts) {
          for (let i = 0; i < entry.count && sIdx < totalSamples; i++) {
            deltas[sIdx++] = entry.delta;
          }
        }
        const prevDelta = sIdx > 0 ? deltas[sIdx - 1] : 1;
        while (sIdx < totalSamples) deltas[sIdx++] = prevDelta || 1;

        const ctos: number[] = new Array(totalSamples).fill(0);
        if (track.ctts.length > 0) {
          let cIdx = 0;
          for (const entry of track.ctts) {
            for (let i = 0; i < entry.count && cIdx < totalSamples; i++) {
              ctos[cIdx++] = entry.offset;
            }
          }
        }

        const chunkCount = track.chunkOffsets.length;
        const samplesPerChunk = new Array<number>(chunkCount).fill(1);
        for (let i = 0; i < track.stsc.length; i++) {
          const cur = track.stsc[i];
          const nextFirst =
            i + 1 < track.stsc.length ? track.stsc[i + 1].firstChunk - 1 : chunkCount;
          for (let c = cur.firstChunk - 1; c < nextFirst && c < chunkCount; c++) {
            samplesPerChunk[c] = cur.samplesPerChunk;
          }
        }

        const ts = Math.max(1, track.timescale);
        let sampleNo = 0;
        let dtsTicks = 0;

        for (let c = 0; c < chunkCount && sampleNo < totalSamples; c++) {
          let offset = track.chunkOffsets[c];
          const spc = samplesPerChunk[c];
          for (let j = 0; j < spc && sampleNo < totalSamples; j++) {
            const size = track.stszSizes[sampleNo];
            const delta = deltas[sampleNo];
            const ptsTicks = dtsTicks + ctos[sampleNo];
            const isKey =
              track.syncSamples === null ? true : track.syncSamples.has(sampleNo + 1);

            track.samples.push({
              offset,
              size,
              dtsUs: Math.round((dtsTicks * 1_000_000) / ts),
              ptsUs: Math.round((ptsTicks * 1_000_000) / ts),
              durationUs: Math.max(1, Math.round((delta * 1_000_000) / ts)),
              isKey,
            });

            offset += size;
            dtsTicks += delta;
            sampleNo++;
          }
        }
      }
    }

    // Se for MP4 fragmentado (moof + mdat), extrai amostras dos fragmentos
    if (moofPositions.length > 0) {
      const trackById = new Map<number, ParsedTrackRaw>();
      for (const t of tracks) trackById.set(t.trackId, t);

      for (const { moofStart, bodyStart, boxEnd } of moofPositions) {
        iterateBoxes(view, bodyStart, boxEnd, (type, _bs, trafBody, trafEnd) => {
          if (type !== 'traf') return;

          let trackId = 0;
          let baseDataOffset = moofStart;
          let defaultDuration = 0;
          let defaultSize = 0;
          let defaultFlags = 0;
          let baseDecodeTime = 0;

          const truns: Array<{ bodyStart: number; boxEnd: number }> = [];

          iterateBoxes(view, trafBody, trafEnd, (tType, _tbs, tBody, tEnd) => {
            if (tType === 'tfhd' && tBody + 8 <= tEnd) {
              const flags = view.getUint32(tBody) & 0x00ffffff;
              trackId = view.getUint32(tBody + 4);
              const trex = trexMap.get(trackId);
              if (trex) {
                defaultDuration = trex.defaultSampleDuration;
                defaultSize = trex.defaultSampleSize;
                defaultFlags = trex.defaultSampleFlags;
              }
              let p = tBody + 8;
              if ((flags & 0x000001) !== 0 && p + 8 <= tEnd) {
                baseDataOffset = readUint64AsNumber(view, p);
                p += 8;
              }
              if ((flags & 0x000002) !== 0) p += 4;
              if ((flags & 0x000008) !== 0 && p + 4 <= tEnd) {
                defaultDuration = view.getUint32(p);
                p += 4;
              }
              if ((flags & 0x000010) !== 0 && p + 4 <= tEnd) {
                defaultSize = view.getUint32(p);
                p += 4;
              }
              if ((flags & 0x000020) !== 0 && p + 4 <= tEnd) {
                defaultFlags = view.getUint32(p);
              }
            } else if (tType === 'tfdt' && tBody + 8 <= tEnd) {
              const version = view.getUint8(tBody);
              baseDecodeTime =
                version === 1 && tBody + 12 <= tEnd
                  ? readUint64AsNumber(view, tBody + 4)
                  : view.getUint32(tBody + 4);
            } else if (tType === 'trun') {
              truns.push({ bodyStart: tBody, boxEnd: tEnd });
            }
          });

          const track = trackById.get(trackId);
          if (!track || track.samples.length > 0 && truns.length === 0) return;
          const ts = Math.max(1, track.timescale);
          let cursorDts = baseDecodeTime;

          for (const trun of truns) {
            if (trun.bodyStart + 8 > trun.boxEnd) continue;
            const version = view.getUint8(trun.bodyStart);
            const flags = view.getUint32(trun.bodyStart) & 0x00ffffff;
            const sampleCount = view.getUint32(trun.bodyStart + 4);
            let p = trun.bodyStart + 8;

            let dataOffset = baseDataOffset;
            if ((flags & 0x000001) !== 0 && p + 4 <= trun.boxEnd) {
              dataOffset = baseDataOffset + view.getInt32(p);
              p += 4;
            }
            let firstSampleFlags = defaultFlags;
            if ((flags & 0x000004) !== 0 && p + 4 <= trun.boxEnd) {
              firstSampleFlags = view.getUint32(p);
              p += 4;
            }

            let curOffset = dataOffset;
            for (let i = 0; i < sampleCount; i++) {
              let dur = defaultDuration;
              let sz = defaultSize;
              let sFlags = i === 0 && (flags & 0x000004) !== 0 ? firstSampleFlags : defaultFlags;
              let cto = 0;

              if ((flags & 0x000100) !== 0 && p + 4 <= trun.boxEnd) {
                dur = view.getUint32(p);
                p += 4;
              }
              if ((flags & 0x000200) !== 0 && p + 4 <= trun.boxEnd) {
                sz = view.getUint32(p);
                p += 4;
              }
              if ((flags & 0x000400) !== 0 && p + 4 <= trun.boxEnd) {
                sFlags = view.getUint32(p);
                p += 4;
              }
              if ((flags & 0x000800) !== 0 && p + 4 <= trun.boxEnd) {
                cto = version === 1 ? view.getInt32(p) : view.getUint32(p);
                p += 4;
              }

              const isNonSync = (sFlags & 0x00010000) !== 0;
              track.samples.push({
                offset: curOffset,
                size: sz,
                dtsUs: Math.round((cursorDts * 1_000_000) / ts),
                ptsUs: Math.round(((cursorDts + cto) * 1_000_000) / ts),
                durationUs: Math.max(1, Math.round((dur * 1_000_000) / ts)),
                isKey: !isNonSync,
              });

              curOffset += sz;
              cursorDts += dur;
            }
          }
        });
      }
    }

    const rawVideo = tracks.find(
      (t) => t.handlerType === 'vide' && t.samples.length > 0 && t.width > 0 && t.height > 0,
    );
    const rawAudio = tracks.find((t) => t.handlerType === 'soun' && t.samples.length > 0);

    // Normaliza timeline global para >= 0 preservando sincronia A/V exata
    let minPtsUs = Number.POSITIVE_INFINITY;
    if (rawVideo) {
      for (const s of rawVideo.samples) {
        if (s.ptsUs < minPtsUs) minPtsUs = s.ptsUs;
      }
    }
    if (rawAudio) {
      for (const s of rawAudio.samples) {
        if (s.ptsUs < minPtsUs) minPtsUs = s.ptsUs;
      }
    }
    if (Number.isFinite(minPtsUs) && minPtsUs !== 0) {
      if (rawVideo) {
        for (const s of rawVideo.samples) {
          s.ptsUs = Math.max(0, s.ptsUs - minPtsUs);
          s.dtsUs = Math.max(0, s.dtsUs - minPtsUs);
        }
      }
      if (rawAudio) {
        for (const s of rawAudio.samples) {
          s.ptsUs = Math.max(0, s.ptsUs - minPtsUs);
          s.dtsUs = Math.max(0, s.dtsUs - minPtsUs);
        }
      }
    }

    let video: DemuxedVideoTrack | null = null;
    if (rawVideo) {
      let totalBytes = 0;
      let maxEndUs = 0;
      for (const s of rawVideo.samples) {
        totalBytes += s.size;
        const end = s.ptsUs + s.durationUs;
        if (end > maxEndUs) maxEndUs = end;
      }
      const durationSec = Math.max(0.001, maxEndUs / 1_000_000);
      const fps = rawVideo.samples.length / durationSec;
      const bitrateBps = Math.round((totalBytes * 8) / durationSec);

      video = {
        trackId: rawVideo.trackId,
        codec: rawVideo.codec,
        codecFamily: rawVideo.codecFamily,
        width: rawVideo.width,
        height: rawVideo.height,
        rotation: rawVideo.rotation,
        timescale: rawVideo.timescale,
        durationUs: maxEndUs,
        fps,
        bitrateBps,
        description: rawVideo.description,
        samples: rawVideo.samples,
        colorPrimaries: rawVideo.colorPrimaries,
        transferCharacteristics: rawVideo.transferCharacteristics,
        matrixCoefficients: rawVideo.matrixCoefficients,
        fullRange: rawVideo.fullRange,
      };
    }

    let audio: DemuxedAudioTrack | null = null;
    if (rawAudio) {
      audio = {
        trackId: rawAudio.trackId,
        codec: rawAudio.codec,
        muxerCodec: rawAudio.audioMuxerCodec,
        numberOfChannels: Math.max(1, rawAudio.audioChannels || 2),
        sampleRate: Math.max(8000, rawAudio.audioSampleRate || 48000),
        timescale: rawAudio.timescale,
        description: rawAudio.description,
        samples: rawAudio.samples,
      };
    }

    return { video, audio };
  };

  // ============================================================================
  // 3. Processador WebGL2 (3 passes GPU) com fallback Canvas 2D
  // ============================================================================
  interface FrameEnhancer {
    mode: 'webgl2' | 'canvas2d';
    canvas: OffscreenCanvas | HTMLCanvasElement;
    process(frame: VideoFrame): void;
    dispose(): void;
  }

  const createCanvas = (w: number, h: number): OffscreenCanvas | HTMLCanvasElement => {
    if (typeof OffscreenCanvas !== 'undefined') {
      return new OffscreenCanvas(w, h);
    }
    const el = document.createElement('canvas');
    el.width = w;
    el.height = h;
    return el;
  };

  const createFrameEnhancer = (
    srcW: number,
    srcH: number,
    dstW: number,
    dstH: number,
    params: {
      denoise: number;
      deblock: number;
      sharpen: number;
      deblur: number;
      deband: number;
      microContrast: number;
      clarity: number;
    },
  ): FrameEnhancer | null => {
    const outCanvas = createCanvas(dstW, dstH);

    // Tentativa 1: WebGL2 multi-pass (edge-preserving denoise+deblock -> Lanczos-2 -> CAS sharpen+dither)
    const gl = outCanvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    }) as WebGL2RenderingContext | null;

    // Renderizador de software (SwiftShader/llvmpipe) arrasta em
    // WebGL; nesses aparelhos o Canvas2D é o caminho honesto.
    let glUtil = gl;
    if (gl) {
      try {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const nome = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
        if (/swiftshader|llvmpipe|software/i.test(nome)) glUtil = null;
      } catch { /* mantém WebGL */ }
    }
    if (gl && glUtil) {
      const compileShader = (type: number, source: string): WebGLShader => {
        const shader = gl.createShader(type);
        if (!shader) throw new Error('Falha ao criar shader WebGL2');
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          const log = gl.getShaderInfoLog(shader) || 'Erro de compilação GLSL';
          gl.deleteShader(shader);
          throw new Error(log);
        }
        return shader;
      };

      const createProgram = (vsSrc: string, fsSrc: string): WebGLProgram => {
        const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
        const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
        const prog = gl.createProgram();
        if (!prog) throw new Error('Falha ao criar WebGLProgram');
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          const log = gl.getProgramInfoLog(prog) || 'Erro ao linkar shader';
          gl.deleteProgram(prog);
          throw new Error(log);
        }
        return prog;
      };

      const createTex = (w: number, h: number, linear: boolean): WebGLTexture => {
        const tex = gl.createTexture();
        if (!tex) throw new Error('Falha ao criar WebGLTexture');
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(
          gl.TEXTURE_2D,
          gl.TEXTURE_MIN_FILTER,
          linear ? gl.LINEAR : gl.NEAREST,
        );
        gl.texParameteri(
          gl.TEXTURE_2D,
          gl.TEXTURE_MAG_FILTER,
          linear ? gl.LINEAR : gl.NEAREST,
        );
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        return tex;
      };

      const createFbo = (tex: WebGLTexture): WebGLFramebuffer => {
        const fbo = gl.createFramebuffer();
        if (!fbo) throw new Error('Falha ao criar WebGLFramebuffer');
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        return fbo;
      };

      // Vertex shader Pass 1: inverte Y na leitura direta do VideoFrame para FBO
      const vsFlipSrc = `#version 300 es
        in vec2 aPos;
        out vec2 vUv;
        void main() {
          vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
          gl_Position = vec4(aPos, 0.0, 1.0);
        }
      `;

      // Vertex shader Pass 2 e 3: UV padrão FBO -> FBO/Canvas
      const vsNormSrc = `#version 300 es
        in vec2 aPos;
        out vec2 vUv;
        void main() {
          vUv = aPos * 0.5 + 0.5;
          gl_Position = vec4(aPos, 0.0, 1.0);
        }
      `;

      // Pass 1: Bilateral Denoise (5x5) + Deblocking adaptativo por gradiente local
      const fsPass1Src = `#version 300 es
        precision highp float;
        uniform sampler2D uTex;
        uniform vec2 uTexelSize;
        uniform float uDenoise;
        uniform float uDeblock;
        in vec2 vUv;
        out vec4 fragColor;

        float luma(vec3 c) {
          return dot(c, vec3(0.2126, 0.7152, 0.0722));
        }

        void main() {
          vec3 center = texture(uTex, vUv).rgb;
          float yc = luma(center);

          // Mede gradiente local 3x3 para distinguir áreas planas/blocadas de bordas reais
          vec3 n = texture(uTex, vUv + vec2(0.0, -uTexelSize.y)).rgb;
          vec3 s = texture(uTex, vUv + vec2(0.0,  uTexelSize.y)).rgb;
          vec3 e = texture(uTex, vUv + vec2( uTexelSize.x, 0.0)).rgb;
          vec3 w = texture(uTex, vUv + vec2(-uTexelSize.x, 0.0)).rgb;
          float localGrad = max(
            max(abs(luma(n) - yc), abs(luma(s) - yc)),
            max(abs(luma(e) - yc), abs(luma(w) - yc))
          );

          // Em áreas planas (gradiente pequeno), suaviza degraus de quantização HEVC (deblock).
          // Em bordas nítidas (gradiente alto), mantém sigmaR bem apertado para preservar nitidez.
          float flatFactor = smoothstep(0.09, 0.012, localGrad);
          float sigmaR = mix(0.025, 0.085, uDenoise) * (1.0 + uDeblock * 1.3 * flatFactor);
          float invTwoSigmaR2 = 1.0 / max(1e-5, 2.0 * sigmaR * sigmaR);
          float invTwoSigmaS2 = 1.0 / (2.0 * 1.35 * 1.35);

          vec3 accum = vec3(0.0);
          float wSum = 0.0;

          for (int dy = -2; dy <= 2; dy++) {
            for (int dx = -2; dx <= 2; dx++) {
              vec2 offset = vec2(float(dx), float(dy)) * uTexelSize;
              vec3 sampleCol = texture(uTex, vUv + offset).rgb;
              vec3 diff = sampleCol - center;

              // Peso maior para diferença de luminância + componente cromático
              float dyLuma = luma(diff);
              // Peso de chroma maior: com 0,28 o bilateral misturava
              // através de borda de letra colorida e apagava a cor.
              float dist2 = dyLuma * dyLuma * 0.5 + dot(diff, diff) * 0.5;

              float ws = exp(-float(dx * dx + dy * dy) * invTwoSigmaS2);
              float wr = exp(-dist2 * invTwoSigmaR2);
              float weight = ws * wr;

              accum += sampleCol * weight;
              wSum += weight;
            }
          }

          vec3 denoised = accum / max(wSum, 1e-5);
          // Mistura forte só em área plana (bloco some); em detalhe,
          // teto baixo pra nunca plastificar pele/texto.
          // Gradiente largo: interior de traço de letra parece plano
          // no 3x3, mas a ±3 texels está o fundo — não suavizar ali.
          float gradAmplo = max(
            max(abs(luma(texture(uTex, vUv + vec2(0.0, -3.0 * uTexelSize.y)).rgb) - yc),
                abs(luma(texture(uTex, vUv + vec2(0.0,  3.0 * uTexelSize.y)).rgb) - yc)),
            max(abs(luma(texture(uTex, vUv + vec2( 3.0 * uTexelSize.x, 0.0)).rgb) - yc),
                abs(luma(texture(uTex, vUv + vec2(-3.0 * uTexelSize.x, 0.0)).rgb) - yc))
          );
          float mixAmt = clamp(uDenoise * 0.55 + uDeblock * 0.55 * flatFactor, 0.0, 0.85)
            * mix(0.45, 1.0, flatFactor) * (1.0 - smoothstep(0.18, 0.42, max(localGrad, gradAmplo * 0.85)));
          fragColor = vec4(mix(center, denoised, mixAmt), 1.0);
        }
      `;

      // Pass 2: Upscale Lanczos-2 (4x4 = 16 taps via texelFetch) com anti-ringing clamping
      const fsPass2Src = `#version 300 es
        precision highp float;
        uniform sampler2D uTex;
        uniform vec2 uSrcSize;
        uniform float uEnableLanczos;
        in vec2 vUv;
        out vec4 fragColor;

        const float PI = 3.14159265359;

        float lanczos2(float x) {
          float ax = abs(x);
          if (ax < 1e-4) return 1.0;
          if (ax >= 2.0) return 0.0;
          float px = PI * x;
          return (sin(px) * sin(px * 0.5)) / (px * px * 0.5);
        }

        void main() {
          if (uEnableLanczos < 0.5) {
            fragColor = texture(uTex, vUv);
            return;
          }

          vec2 pos = vUv * uSrcSize - 0.5;
          vec2 f = fract(pos);
          ivec2 base = ivec2(floor(pos));
          ivec2 maxCoord = ivec2(uSrcSize) - 1;

          float wx[4];
          float wy[4];
          for (int i = 0; i < 4; i++) {
            float d = float(i - 1);
            wx[i] = lanczos2(d - f.x);
            wy[i] = lanczos2(d - f.y);
          }

          vec3 sum = vec3(0.0);
          float wTotal = 0.0;

          vec3 c00 = texelFetch(uTex, clamp(base + ivec2(0, 0), ivec2(0), maxCoord), 0).rgb;
          vec3 c10 = texelFetch(uTex, clamp(base + ivec2(1, 0), ivec2(0), maxCoord), 0).rgb;
          vec3 c01 = texelFetch(uTex, clamp(base + ivec2(0, 1), ivec2(0), maxCoord), 0).rgb;
          vec3 c11 = texelFetch(uTex, clamp(base + ivec2(1, 1), ivec2(0), maxCoord), 0).rgb;
          vec3 minN = min(min(c00, c10), min(c01, c11));
          vec3 maxN = max(max(c00, c10), max(c01, c11));

          for (int j = 0; j < 4; j++) {
            for (int i = 0; i < 4; i++) {
              ivec2 coord = clamp(base + ivec2(i - 1, j - 1), ivec2(0), maxCoord);
              vec3 s = texelFetch(uTex, coord, 0).rgb;
              float w = wx[i] * wy[j];
              sum += s * w;
              wTotal += w;
            }
          }

          vec3 lanczosCol = sum / max(wTotal, 1e-5);
          // Anti-ringing clamp suave baseado na vizinhança 2x2 central
          vec3 clampedCol = clamp(lanczosCol, minN, maxN);
          vec3 finalCol = mix(lanczosCol, clampedCol, 0.85);
          fragColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
        }
      `;

      // Pass 3: Contrast-Adaptive Sharpen (CAS) + Deblur Multi-Escala + Micro-Contraste + IGN Dither
      const fsPass3Src = `#version 300 es
        precision highp float;
        uniform sampler2D uTex;
        uniform vec2 uDstTexelSize;
        uniform float uSharpen;
        uniform float uDeblur;
        uniform float uDeband;
        uniform float uMicroContrast;
        uniform float uClarity;
        in vec2 vUv;
        out vec4 fragColor;

        float luma(vec3 c) {
          return dot(c, vec3(0.2126, 0.7152, 0.0722));
        }

        // Interleaved Gradient Noise para eliminar banding de 8 bits
        float ign(vec2 p) {
          vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
          return fract(magic.z * fract(dot(p, magic.xy)));
        }

        void main() {
          vec3 c = texture(uTex, vUv).rgb;
          vec3 n = texture(uTex, vUv + vec2(0.0, -uDstTexelSize.y)).rgb;
          vec3 s = texture(uTex, vUv + vec2(0.0,  uDstTexelSize.y)).rgb;
          vec3 e = texture(uTex, vUv + vec2( uDstTexelSize.x, 0.0)).rgb;
          vec3 w = texture(uTex, vUv + vec2(-uDstTexelSize.x, 0.0)).rgb;

          vec3 nw = texture(uTex, vUv + vec2(-uDstTexelSize.x, -uDstTexelSize.y)).rgb;
          vec3 ne = texture(uTex, vUv + vec2( uDstTexelSize.x, -uDstTexelSize.y)).rgb;
          vec3 sw = texture(uTex, vUv + vec2(-uDstTexelSize.x,  uDstTexelSize.y)).rgb;
          vec3 se = texture(uTex, vUv + vec2( uDstTexelSize.x,  uDstTexelSize.y)).rgb;

          // CAS: calcula faixa dinâmica local 3x3
          vec3 mn = min(c, min(min(n, s), min(e, w)));
          vec3 mx = max(c, max(max(n, s), max(e, w)));
          vec3 mn2 = min(mn, min(min(nw, ne), min(sw, se)));
          vec3 mx2 = max(mx, max(max(nw, ne), max(sw, se)));
          vec3 minRGB = (mn + mn2) * 0.5;
          vec3 maxRGB = (mx + mx2) * 0.5;

          // Peso adaptativo: piso suave protege cenas escuras borradas sem clipar altas luzes
          vec3 amp = clamp(min(minRGB + 0.03, 1.0 - maxRGB + 0.01) / max(maxRGB + 0.03, vec3(0.04)), 0.0, 1.0);
          amp = sqrt(amp);
          float peak = -1.0 / mix(8.0, 4.7, clamp(uSharpen, 0.0, 1.0));
          vec3 weight = amp * peak;

          // Convolução em cruz + coring suave (não mata borda borrada)
          vec3 sharpened = (c + (n + s + e + w) * weight) / max(vec3(0.1), 1.0 + 4.0 * weight);
          float coring = mix(0.008, 0.003, clamp(uDeblur, 0.0, 1.0));
          float ganhoLuma = luma(sharpened - c);
          ganhoLuma = sign(ganhoLuma) * max(abs(ganhoLuma) - coring, 0.0);
          sharpened = clamp(c + vec3(ganhoLuma), minRGB * 0.985, maxRGB * 1.015 + 0.002);

          // Em vídeos borrados, reduz o limiar da máscara para recuperar bordas suaves
          float contrastSpan = luma(maxRGB - minRGB);
          // Proteção de texto pela vizinhança LARGA: o interior do
          // traço da letra tem contraste 3x3 baixo (parece área
          // plana) e recebia deblur/clarity/deband cheios, que
          // enxergam o fundo branco a ±4px e esvaziavam a letra
          // (preto virava contorno oco, caso 576x576 a 349 kbps).
          vec3 nW = texture(uTex, vUv + vec2(0.0, -4.0 * uDstTexelSize.y)).rgb;
          vec3 sW = texture(uTex, vUv + vec2(0.0,  4.0 * uDstTexelSize.y)).rgb;
          vec3 eW = texture(uTex, vUv + vec2( 4.0 * uDstTexelSize.x, 0.0)).rgb;
          vec3 wW = texture(uTex, vUv + vec2(-4.0 * uDstTexelSize.x, 0.0)).rgb;
          vec3 maxW = max(c, max(max(nW, sW), max(eW, wW)));
          vec3 minW = min(c, min(min(nW, sW), min(eW, wW)));
          float faixaAmpla = luma(maxW - minW);
          float protecaoTexto = 1.0 - smoothstep(0.18, 0.42, max(contrastSpan, faixaAmpla * 0.85));
          float maskLo = mix(0.008, 0.003, clamp(uDeblur, 0.0, 1.0));
          float maskHi = mix(0.045, 0.025, clamp(uDeblur, 0.0, 1.0));
          float detailMask = smoothstep(maskLo, maskHi, contrastSpan) * protecaoTexto;
          vec3 col = mix(c, sharpened, detailMask * clamp(uSharpen * 1.12, 0.0, 1.0));

          // Deblur multi-escala (médio 2px + largo 4px) com anti-halo via tanh
          if (uDeblur > 0.01) {
            vec3 n2 = texture(uTex, vUv + vec2(0.0, -2.0 * uDstTexelSize.y)).rgb;
            vec3 s2 = texture(uTex, vUv + vec2(0.0,  2.0 * uDstTexelSize.y)).rgb;
            vec3 e2 = texture(uTex, vUv + vec2( 2.0 * uDstTexelSize.x, 0.0)).rgb;
            vec3 w2 = texture(uTex, vUv + vec2(-2.0 * uDstTexelSize.x, 0.0)).rgb;
            vec3 media2 = (n2 + s2 + e2 + w2) * 0.25;

            vec3 n4 = texture(uTex, vUv + vec2(0.0, -4.0 * uDstTexelSize.y)).rgb;
            vec3 s4 = texture(uTex, vUv + vec2(0.0,  4.0 * uDstTexelSize.y)).rgb;
            vec3 e4 = texture(uTex, vUv + vec2( 4.0 * uDstTexelSize.x, 0.0)).rgb;
            vec3 w4 = texture(uTex, vUv + vec2(-4.0 * uDstTexelSize.x, 0.0)).rgb;
            vec3 media4 = (n4 + s4 + e4 + w4) * 0.25;

            float dMid = luma(col - media2);
            float dWide = luma(col - media4);
            float boost = (0.20 * tanh(dMid * 6.5) + 0.14 * tanh(dWide * 5.0)) * uDeblur * protecaoTexto;
            float antiHalo = mix(0.65, 1.0, detailMask);
            vec3 deblurred = col + boost * antiHalo;
            // Faixa inclui o centro: sem isso o clamp podia levantar
            // um centro escuro cercado de vizinhos claros (letra
            // fina) até o mínimo dos vizinhos — letra oca.
            vec3 faixaLarga = max(c, max(max(max(n2, s2), max(e2, w2)), max(max(n4, s4), max(e4, w4))));
            vec3 minLargo = min(c, min(min(min(n2, s2), min(e2, w2)), min(min(n4, s4), min(e4, w4))));
            vec3 margem = (faixaLarga - minLargo) * 0.18 + 0.015;
            col = clamp(deblurred, minLargo - margem, faixaLarga + margem);
          }

          // Clarity: contraste local largo só na luma, teto baixo via tanh
          if (uClarity > 0.001) {
            vec3 n2 = texture(uTex, vUv + vec2(0.0, -2.0 * uDstTexelSize.y)).rgb;
            vec3 s2 = texture(uTex, vUv + vec2(0.0,  2.0 * uDstTexelSize.y)).rgb;
            vec3 e2 = texture(uTex, vUv + vec2( 2.0 * uDstTexelSize.x, 0.0)).rgb;
            vec3 w2 = texture(uTex, vUv + vec2(-2.0 * uDstTexelSize.x, 0.0)).rgb;
            float mediaLarga = (luma(n2) + luma(s2) + luma(e2) + luma(w2)) * 0.25;
            col += vec3(uClarity * 0.16 * protecaoTexto * tanh((luma(c) - mediaLarga) * 5.0) * detailMask);
          }

          // Micro-contraste sutil (S-curve suave + vibrância protegida)
          if (uMicroContrast > 0.001) {
            float y = luma(col);
            float sCurve = y * y * (3.0 - 2.0 * y);
            float targetY = mix(y, sCurve, uMicroContrast * protecaoTexto);
            col *= targetY / max(y, 1e-4);

            float mxC = max(col.r, max(col.g, col.b));
            float mnC = min(col.r, min(col.g, col.b));
            float sat = mxC - mnC;
            float apagada = 1.0 - clamp(sat * 2.4, 0.0, 1.0);
            float vibBoost = uMicroContrast * 0.9 * apagada * apagada * protecaoTexto;
            col = mix(vec3(luma(col)), col, 1.0 + vibBoost);
          }

          // Deband só quando explicitamente ativo (evita borrar vídeo desfocado)
          float plana = 1.0 - detailMask;
          if (uDeband > 0.01) {
            vec3 mediaViz = (n + s + e + w) * 0.25;
            col = mix(col, mediaViz, plana * protecaoTexto * clamp(uDeband, 0.0, 1.0) * 0.18);
          }
          // Lift de sombra leve + grão triangular fino anti-banding
          float yFinal = luma(col);
          // sem lift: levantar a sombra lavava o texto escuro
          float grao = (ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy + 31.0) - 1.0)
            / 255.0 * mix(0.4, 1.0, plana);
          col = clamp(col + grao, 0.0, 1.0);
          col = mix(c, col, protecaoTexto); fragColor = vec4(col, 1.0);
        }
      `;

      let prog1: WebGLProgram | null = null;
      let prog2: WebGLProgram | null = null;
      let prog3: WebGLProgram | null = null;
      let texSrc: WebGLTexture | null = null;
      let texPass1: WebGLTexture | null = null;
      let texPass2: WebGLTexture | null = null;
      let fbo1: WebGLFramebuffer | null = null;
      let fbo2: WebGLFramebuffer | null = null;
      let quadBuf: WebGLBuffer | null = null;
      let vao: WebGLVertexArrayObject | null = null;

      try {
        prog1 = createProgram(vsFlipSrc, fsPass1Src);
        prog2 = createProgram(vsNormSrc, fsPass2Src);
        prog3 = createProgram(vsNormSrc, fsPass3Src);

        texSrc = createTex(srcW, srcH, true);
        texPass1 = createTex(srcW, srcH, true);
        texPass2 = createTex(dstW, dstH, true);
        fbo1 = createFbo(texPass1);
        fbo2 = createFbo(texPass2);

        vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        quadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
          gl.STATIC_DRAW,
        );

        const bindAttrib = (prog: WebGLProgram) => {
          const loc = gl.getAttribLocation(prog, 'aPos');
          if (loc >= 0) {
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
          }
        };
        bindAttrib(prog1);
        bindAttrib(prog2);
        bindAttrib(prog3);

        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        // Conversão de cor do VideoFrame (YUV BT.709/601 limited ou
        // full) pra RGB do canvas é do navegador; declarar o padrão
        // evita driver que interpreta o frame cru e esverdeia.
        try {
          gl.pixelStorei(
            (gl as any).UNPACK_COLORSPACE_CONVERSION_WEBGL,
            (gl as any).BROWSER_DEFAULT_WEBGL,
          );
        } catch { /* padrão do navegador já é esse */ }
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);

        const u1Tex = gl.getUniformLocation(prog1, 'uTex');
        const u1Texel = gl.getUniformLocation(prog1, 'uTexelSize');
        const u1Denoise = gl.getUniformLocation(prog1, 'uDenoise');
        const u1Deblock = gl.getUniformLocation(prog1, 'uDeblock');

        const u2Tex = gl.getUniformLocation(prog2, 'uTex');
        const u2SrcSize = gl.getUniformLocation(prog2, 'uSrcSize');
        const u2Lanczos = gl.getUniformLocation(prog2, 'uEnableLanczos');

        const u3Tex = gl.getUniformLocation(prog3, 'uTex');
        const u3DstTexel = gl.getUniformLocation(prog3, 'uDstTexelSize');
        const u3Sharpen = gl.getUniformLocation(prog3, 'uSharpen');
        const u3Deblur = gl.getUniformLocation(prog3, 'uDeblur');
        const u3Deband = gl.getUniformLocation(prog3, 'uDeband');
        const u3Micro = gl.getUniformLocation(prog3, 'uMicroContrast');
        const u3Clarity = gl.getUniformLocation(prog3, 'uClarity');

        const enableLanczos = dstW !== srcW || dstH !== srcH ? 1.0 : 0.0;

        return {
          mode: 'webgl2',
          canvas: outCanvas,
          process(frame: VideoFrame): void {
            gl.bindVertexArray(vao);

            // Upload frame direto na GPU
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, texSrc);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);

            // Pass 1: Denoise + Deblock @ srcW x srcH
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo1);
            gl.viewport(0, 0, srcW, srcH);
            gl.useProgram(prog1);
            gl.uniform1i(u1Tex, 0);
            gl.uniform2f(u1Texel, 1 / srcW, 1 / srcH);
            gl.uniform1f(u1Denoise, params.denoise);
            gl.uniform1f(u1Deblock, params.deblock);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

            // Pass 2: Clamped Lanczos-2 Upscale @ dstW x dstH
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo2);
            gl.viewport(0, 0, dstW, dstH);
            gl.bindTexture(gl.TEXTURE_2D, texPass1);
            gl.useProgram(prog2);
            gl.uniform1i(u2Tex, 0);
            gl.uniform2f(u2SrcSize, srcW, srcH);
            gl.uniform1f(u2Lanczos, enableLanczos);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

            // Pass 3: CAS Sharpen + Deblur Multi-Escala + Micro-Contraste + Dither -> Canvas final
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, dstW, dstH);
            gl.bindTexture(gl.TEXTURE_2D, texPass2);
            gl.useProgram(prog3);
            gl.uniform1i(u3Tex, 0);
            gl.uniform2f(u3DstTexel, 1 / dstW, 1 / dstH);
            gl.uniform1f(u3Sharpen, params.sharpen);
            gl.uniform1f(u3Deblur, params.deblur);
            gl.uniform1f(u3Deband, params.deband);
            gl.uniform1f(u3Micro, params.microContrast);
            gl.uniform1f(u3Clarity, params.clarity);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          },
          dispose(): void {
            try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* */ }
            if (fbo1) gl.deleteFramebuffer(fbo1);
            if (fbo2) gl.deleteFramebuffer(fbo2);
            if (texSrc) gl.deleteTexture(texSrc);
            if (texPass1) gl.deleteTexture(texPass1);
            if (texPass2) gl.deleteTexture(texPass2);
            if (quadBuf) gl.deleteBuffer(quadBuf);
            if (vao) gl.deleteVertexArray(vao);
            if (prog1) gl.deleteProgram(prog1);
            if (prog2) gl.deleteProgram(prog2);
            if (prog3) gl.deleteProgram(prog3);
          },
        };
      } catch {
        // Limpa recursos parciais e tenta Canvas 2D fallback
        if (fbo1) gl.deleteFramebuffer(fbo1);
        if (fbo2) gl.deleteFramebuffer(fbo2);
        if (texSrc) gl.deleteTexture(texSrc);
        if (texPass1) gl.deleteTexture(texPass1);
        if (texPass2) gl.deleteTexture(texPass2);
        if (quadBuf) gl.deleteBuffer(quadBuf);
        if (vao) gl.deleteVertexArray(vao);
        if (prog1) gl.deleteProgram(prog1);
        if (prog2) gl.deleteProgram(prog2);
        if (prog3) gl.deleteProgram(prog3);
      }
    }

    // Tentativa 2: Canvas 2D fallback (caso WebGL2 falhe)
    const canvas2d = createCanvas(dstW, dstH);
    const ctx2d = canvas2d.getContext('2d', {
      alpha: false,
      willReadFrequently: true,
      colorSpace: 'srgb',
    } as CanvasRenderingContext2DSettings) as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;

    if (!ctx2d) return null;
    ctx2d.imageSmoothingEnabled = true;
    ctx2d.imageSmoothingQuality = 'high';

    return {
      mode: 'canvas2d',
      canvas: canvas2d,
      process(frame: VideoFrame): void {
        ctx2d.filter =
          params.microContrast > 0.05
            ? `contrast(${(1 + params.microContrast * 0.45).toFixed(3)}) saturate(${(
                1 +
                params.microContrast * 0.35
              ).toFixed(3)})`
            : 'none';
        ctx2d.drawImage(frame, 0, 0, dstW, dstH);
        ctx2d.filter = 'none';

        // Convolução unsharp leve em CPU somente se sharpen > 0
        if (params.sharpen > 0.05) {
          const img = ctx2d.getImageData(0, 0, dstW, dstH);
          const d = img.data;
          const copy = new Uint8ClampedArray(d);
          const amt = params.sharpen * 0.38;
          const stride = dstW * 4;
          for (let y = 1; y < dstH - 1; y++) {
            const row = y * stride;
            for (let x = 1; x < dstW - 1; x++) {
              const i = row + x * 4;
              for (let c = 0; c < 3; c++) {
                const center = copy[i + c];
                const avg =
                  (copy[i - 4 + c] +
                    copy[i + 4 + c] +
                    copy[i - stride + c] +
                    copy[i + stride + c]) *
                  0.25;
                const val = center + (center - avg) * amt;
                d[i + c] = val < 0 ? 0 : val > 255 ? 255 : val;
              }
            }
          }
          ctx2d.putImageData(img, 0, 0);
        }
      },
      dispose(): void {
        // Sem recursos nativos extras para liberar
      },
    };
  };

  // ============================================================================
  // 4. Demuxing + Decisão adaptativa de qualidade
  // ============================================================================
  let buffer: ArrayBuffer;
  try {
    emitProgress({
      stage: 'demuxing',
      progress: 0.03,
      currentFrame: 0,
      totalFrames: 0,
      processingFps: 0,
      etaSeconds: null,
      message: 'Analisando container e fluxo de vídeo...',
    });
    buffer = await originalBlob.arrayBuffer();
  } catch (err) {
    return fallbackResult(
      `Falha ao ler bytes do vídeo: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const abortAfterRead = handleAbortIfNeeded();
  if (abortAfterRead) return abortAfterRead;

  let demuxed: DemuxResult;
  try {
    demuxed = demuxMp4(buffer);
  } catch (err) {
    return fallbackResult(
      `Falha ao fazer demux MP4: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const videoTrack = demuxed.video;
  if (!videoTrack || !videoTrack.codec || videoTrack.samples.length === 0) {
    return fallbackResult('Container sem trilha de vídeo MP4 compatível');
  }

  // HDR/BT.2020: o colr era lido e nunca usado. Passar PQ/HLG pelo
  // canvas sRGB e carimbar BT.709 limited lava a cor (e pode
  // esverdear) sem tone mapping de verdade. Melhor entregar o
  // original rotulado do que um "melhorado" com a cor destruída.
  if (videoTrack.colorPrimaries === 9
    || videoTrack.transferCharacteristics === 16
    || videoTrack.transferCharacteristics === 18) {
    return fallbackResult('Vídeo HDR/BT.2020 mantido original pra não lavar a cor', {
      inputWidth: videoTrack.width,
      inputHeight: videoTrack.height,
      fps: videoTrack.fps,
      totalFrames: videoTrack.samples.length,
      inputBitrateBps: videoTrack.bitrateBps,
      inputCodec: videoTrack.codec,
    });
  }

  // Memória: entrada inteira em ArrayBuffer + saída inteira no muxer
  // em memória + Blob. Arquivo gigante estoura a aba no celular e
  // leva o download junto; original rotulado é o caminho seguro.
  if (originalBlob.size > 400_000_000) {
    return fallbackResult('Arquivo grande demais pra melhorar no aparelho', {
      inputWidth: videoTrack.width,
      inputHeight: videoTrack.height,
      fps: videoTrack.fps,
      totalFrames: videoTrack.samples.length,
      inputBitrateBps: videoTrack.bitrateBps,
      inputCodec: videoTrack.codec,
    });
  }

  // Se houver áudio que não seja AAC/Opus compatível com mp4-muxer, evita perder áudio no download
  const audioTrack = demuxed.audio;
  if (audioTrack && audioTrack.muxerCodec === null) {
    return fallbackResult(`Codec de áudio "${audioTrack.codec}" não suportado para passthrough MP4`, {
      inputWidth: videoTrack.width,
      inputHeight: videoTrack.height,
      fps: videoTrack.fps,
      totalFrames: videoTrack.samples.length,
      inputBitrateBps: videoTrack.bitrateBps,
      inputCodec: videoTrack.codec,
    });
  }

  const decoderConfig: VideoDecoderConfig = {
    codec: videoTrack.codec,
    codedWidth: videoTrack.width,
    codedHeight: videoTrack.height,
    description: videoTrack.description,
    hardwareAcceleration: options.hardwareAcceleration ?? 'prefer-hardware',
  };

  // Sem GPU (headless, aparelho fraco) 'prefer-hardware' pode vir
  // unsupported mesmo com decoder de software disponível: tenta as
  // três preferências antes de desistir.
  let decodeSupport: VideoDecoderSupport = { supported: false, config: decoderConfig };
  const preferencias: HardwareAcceleration[] = [
    options.hardwareAcceleration ?? 'prefer-hardware', 'no-preference', 'prefer-software',
  ];
  for (const pref of [...new Set(preferencias)]) {
    try {
      const tentativa = { ...decoderConfig, hardwareAcceleration: pref };
      const suporte = await VideoDecoder.isConfigSupported(tentativa);
      if (suporte.supported) {
        decoderConfig.hardwareAcceleration = pref;
        decodeSupport = suporte;
        break;
      }
    } catch { /* tenta a próxima */ }
  }

  if (!decodeSupport.supported) {
    return fallbackResult(`Decoder WebCodecs indisponível para "${videoTrack.codec}"`, {
      inputWidth: videoTrack.width,
      inputHeight: videoTrack.height,
      fps: videoTrack.fps,
      totalFrames: videoTrack.samples.length,
      inputBitrateBps: videoTrack.bitrateBps,
      inputCodec: videoTrack.codec,
    });
  }

  // Calcula bits por pixel efetivo usando a mesma tabela do planejador
  const pixelsPerSecond = Math.max(1, videoTrack.width * videoTrack.height * videoTrack.fps);
  const rawBpp = videoTrack.bitrateBps / pixelsPerSecond;
  const codecKey = (videoTrack.codec || '').toLowerCase().split('.')[0];
  const efCodec =
    EFICIENCIA[codecKey] ??
    (videoTrack.codecFamily === 'av1' ? 1.9
      : videoTrack.codecFamily === 'hevc' ? 1.6
      : videoTrack.codecFamily === 'vp9' ? 1.4
      : 1.0);
  const effectiveBpp = rawBpp * efCodec;

  const isLowBitrate = effectiveBpp < 0.055;
  const isMediumBitrate = effectiveBpp >= 0.055 && effectiveBpp < 0.12;

  const maiorLado = Math.max(videoTrack.width, videoTrack.height);
  const autoUpscale = maiorLado <= 1280 ? 1.25 : 1.0;

  const desiredScale = options.upscaleFactor ?? autoUpscale;
  // Antes: maxDim = max(largura, altura, 2560) — o teto nunca era
  // menor que a fonte nem que 2560, ou seja, não teto nenhum.
  const maxDim = options.maxOutputDimension ?? 2560;

  const denoiseStrength =
    options.denoiseStrength ?? (isLowBitrate ? 0.32 : isMediumBitrate ? 0.26 : 0.14);
  const deblockStrength =
    options.deblockStrength ?? (isLowBitrate ? 0.46 : isMediumBitrate ? 0.36 : 0.14);
  const sharpenStrength =
    options.sharpenStrength ?? (isLowBitrate ? 0.52 : isMediumBitrate ? 0.50 : 0.40);
  const deblurStrength = Math.min(1, Math.max(0,
    options.deblurStrength ?? (isLowBitrate ? 0.55 : isMediumBitrate ? 0.38 : 0.20)));
  const debandStrength = Math.min(1, Math.max(0,
    options.debandStrength ?? (isLowBitrate ? 0.18 : isMediumBitrate ? 0.08 : 0)));
  const microContrast =
    options.microContrast ?? (isLowBitrate ? 0.11 : isMediumBitrate ? 0.10 : 0.06);
  const clarityStrength = Math.min(0.25, Math.max(0,
    options.clarityStrength ?? (isLowBitrate ? 0.12 : isMediumBitrate ? 0.10 : 0.06)));

  // ============================================================================
  // 5. Probe do VideoEncoder (escolhe maior resolução Lanczos + perfil H.264 suportado)
  // ============================================================================
  const toEven = (n: number): number => Math.max(2, Math.round(n) & ~1);

  const scaleCandidates = Array.from(
    new Set(
      [desiredScale, Math.min(desiredScale, 1.3333), Math.min(desiredScale, 1.25), 1.0].filter(
        (s) => s >= 1.0,
      ),
    ),
  ).sort((a, b) => b - a);

  const codecCandidates = [
    'avc1.640033', // High Profile Level 5.1 (suporta 1620x1650@60fps+)
    'avc1.640032', // High Profile Level 5.0
    'avc1.64002a', // High Profile Level 4.2
    'avc1.4d0033', // Main Profile Level 5.1
    'avc1.4d002a', // Main Profile Level 4.2
    'avc1.42002a', // Baseline Level 4.2
  ];

  let chosenEncoderConfig: VideoEncoderConfig | null = null;
  let dstWidth = videoTrack.width;
  let dstHeight = videoTrack.height;
  let outputBitrate = 8_000_000;

  const dimsTentadas = new Set<string>();
  for (const scale of scaleCandidates) {
    if (signal?.aborted) break;
    // Teto de pixels de saída (~2,6 Mpx): upscale não pode transformar
    // o quadro em algo que a GPU/encoder do celular não segura.
    // Nunca reduz abaixo de 1x (saída menor que a fonte é rejeitada
    // por quem chama; aqui só limita o quanto amplia).
    const tetoPixels = Math.sqrt(2_600_000 / Math.max(1, videoTrack.width * videoTrack.height));
    const rawScaleCap = Math.max(
      Math.min(1, scale),
      Math.min(
        scale,
        maxDim / Math.max(videoTrack.width, videoTrack.height),
        tetoPixels,
      ),
    );
    const candW = toEven(videoTrack.width * rawScaleCap);
    const candH = toEven(videoTrack.height * rawScaleCap);
    const chaveDims = candW + 'x' + candH;
    if (dimsTentadas.has(chaveDims)) continue;
    dimsTentadas.add(chaveDims);

    // Bitrate de saída ~0,095 bpp, ancorado na fonte: fonte já rica
    // (ex.: 15 Mbps) reencodada a 5,9 Mbps saía pior e só era
    // rejeitada depois do processamento inteiro. Piso de 4 Mbps
    // também caiu: 720x1280 de fonte a 229 kbps não precisa de
    // 4 Mbps (arquivo 17x a fonte sem ganho visual).
    const calcBitrate = Math.min(
      20_000_000,
      Math.max(
        1_800_000,
        Math.round(candW * candH * videoTrack.fps * 0.095),
        Math.round(videoTrack.bitrateBps * 1.25),
      ),
    );
    const candBitrate = options.targetBitrate ?? calcBitrate;

    for (const codec of codecCandidates) {
      // Igual ao decoder: sem GPU, prefer-hardware falha e o software salva.
      for (const pref of [...new Set<HardwareAcceleration>([
        options.hardwareAcceleration ?? 'prefer-hardware', 'no-preference', 'prefer-software',
      ])]) {
        const cfg: VideoEncoderConfig = {
          codec,
          width: candW,
          height: candH,
          bitrate: candBitrate,
          framerate: Math.max(1, Math.min(120, Math.round(videoTrack.fps))),
          latencyMode: 'quality',
          bitrateMode: 'variable',
          hardwareAcceleration: pref,
        };
        try {
          const res = await VideoEncoder.isConfigSupported(cfg);
          if (res.supported) {
            chosenEncoderConfig = res.config ?? cfg;
            dstWidth = candW;
            dstHeight = candH;
            outputBitrate = candBitrate;
            break;
          }
        } catch {
          // Tenta próxima preferência/perfil/resolução
        }
      }
      if (chosenEncoderConfig) break;
    }
    if (chosenEncoderConfig) break;
  }

  if (!chosenEncoderConfig) {
    return fallbackResult('VideoEncoder H.264 não suportado para esta resolução/fps', {
      inputWidth: videoTrack.width,
      inputHeight: videoTrack.height,
      fps: videoTrack.fps,
      totalFrames: videoTrack.samples.length,
      inputBitrateBps: videoTrack.bitrateBps,
      inputCodec: videoTrack.codec,
    });
  }

  const abortBeforeGpu = handleAbortIfNeeded();
  if (abortBeforeGpu) return abortBeforeGpu;

  // ============================================================================
  // 6. Inicializa Enhancer (WebGL2/Canvas2D), Muxer e Pipeline Decoder -> Encoder
  // ============================================================================
  const enhancer = createFrameEnhancer(videoTrack.width, videoTrack.height, dstWidth, dstHeight, {
    denoise: denoiseStrength,
    deblock: deblockStrength,
    sharpen: sharpenStrength,
    deblur: deblurStrength,
    deband: debandStrength,
    microContrast,
    clarity: clarityStrength,
  });

  if (!enhancer) {
    return fallbackResult('Contexto gráfico WebGL2/Canvas2D indisponível', {
      inputWidth: videoTrack.width,
      inputHeight: videoTrack.height,
      fps: videoTrack.fps,
      totalFrames: videoTrack.samples.length,
      inputBitrateBps: videoTrack.bitrateBps,
      inputCodec: videoTrack.codec,
    });
  }

  const target = new ArrayBufferTarget();
  const muxerFps = Math.max(1, Math.round(videoTrack.fps));
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: dstWidth,
      height: dstHeight,
      frameRate: muxerFps,
      rotation: videoTrack.rotation,
    },
    ...(audioTrack && audioTrack.muxerCodec
      ? {
          audio: {
            codec: audioTrack.muxerCodec,
            numberOfChannels: audioTrack.numberOfChannels,
            sampleRate: audioTrack.sampleRate,
          },
        }
      : {}),
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  const u8Input = new Uint8Array(buffer);
  let audioIdx = 0;
  const audioSamples = audioTrack?.samples ?? [];

  const emitAudioUpTo = (timestampUs: number): void => {
    if (!audioTrack || !audioTrack.muxerCodec) return;
    while (audioIdx < audioSamples.length && audioSamples[audioIdx].ptsUs <= timestampUs) {
      const s = audioSamples[audioIdx];
      audioIdx++;
      if (s.offset < 0 || s.size <= 0 || s.offset + s.size > u8Input.byteLength) continue;
      const chunkBytes = u8Input.subarray(s.offset, s.offset + s.size);
      const meta: EncodedAudioChunkMetadata | undefined =
        audioIdx === 1
          ? {
              decoderConfig: {
                codec: audioTrack.codec,
                sampleRate: audioTrack.sampleRate,
                numberOfChannels: audioTrack.numberOfChannels,
                description: audioTrack.description,
              },
            }
          : undefined;
      muxer.addAudioChunkRaw(chunkBytes, 'key', s.ptsUs, s.durationUs, meta);
    }
  };

  let fatalError: unknown = null;
  const decodedQueue: VideoFrame[] = [];
  let decodingDone = false;
  let wakeConsumer: (() => void) | null = null;

  const notifyConsumer = (): void => {
    if (wakeConsumer) {
      const fn = wakeConsumer;
      wakeConsumer = null;
      fn();
    }
  };

  const waitForFrameOrDone = (): Promise<void> =>
    new Promise((resolve) => {
      if (decodedQueue.length > 0 || decodingDone || fatalError !== null || signal?.aborted) {
        resolve();
        return;
      }
      // Decoder que para de entregar quadro sem disparar erro
      // pendurava a melhoria (e o download) pra sempre.
      const timer = setTimeout(() => {
        if (decodedQueue.length === 0 && !decodingDone && fatalError === null && !signal?.aborted) {
          fatalError = new Error('decoder parou de entregar quadros na melhoria');
        }
        wakeConsumer = null;
        resolve();
      }, 20_000);
      wakeConsumer = () => { clearTimeout(timer); resolve(); };
    });

  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

  let decoder: VideoDecoder | null = null;
  let encoder: VideoEncoder | null = null;

  const onAbortListener = (): void => {
    notifyConsumer();
  };
  signal?.addEventListener('abort', onAbortListener, { once: true });

  try {
    encoder = new VideoEncoder({
      output: (chunk, meta) => {
        try {
          emitAudioUpTo(chunk.timestamp);
          muxer.addVideoChunk(chunk, meta);
        } catch (err) {
          fatalError = err;
          notifyConsumer();
        }
      },
      error: (err) => {
        fatalError = err;
        notifyConsumer();
      },
    });
    encoder.configure(chosenEncoderConfig);

    decoder = new VideoDecoder({
      output: (frame) => {
        if (fatalError !== null || signal?.aborted) {
          frame.close();
          notifyConsumer();
          return;
        }
        decodedQueue.push(frame);
        notifyConsumer();
      },
      error: (err) => {
        fatalError = err;
        notifyConsumer();
      },
    });
    decoder.configure(decoderConfig);

    const totalFrames = videoTrack.samples.length;
    const defaultDurUs = Math.max(1, Math.round(1_000_000 / Math.max(1, videoTrack.fps)));
    const keyframeInterval = Math.max(15, Math.round(videoTrack.fps * 2));
    let processedFrames = 0;
    let lastProgressUpdate = 0;
    const enhanceStartedAt = performance.now();

    // Consumer loop: lê frames decodificados em ordem de exibição (PTS), aplica GPU shaders e envia ao encoder
    const consumerPromise = (async () => {
      while (true) {
        if (signal?.aborted || fatalError !== null) break;

        if (decodedQueue.length === 0) {
          if (decodingDone) break;
          await waitForFrameOrDone();
          continue;
        }

        const inFrame = decodedQueue.shift()!;
        try {
          if (signal?.aborted || fatalError !== null) break;

          // Backpressure para o VideoEncoder não acumular memória de GPU
          while (
            encoder &&
            encoder.state === 'configured' &&
            encoder.encodeQueueSize >= 4 &&
            !signal?.aborted &&
            fatalError === null
          ) {
            await sleep(2);
          }
          if (signal?.aborted || fatalError !== null) break;

          enhancer.process(inFrame);

          // Cor: canvas é sRGB full-range; sem colorSpace o encoder
          // carimba pc/sRGB e player Android lê como limited -> mancha
          // verde/lavado (medido 30/12/2026, fonte tv/bt709 virou
          // pc/iec61966). Declarar BT.709 limited faz o encoder
          // converter RGB->YUV no range que todo player espera.
          const outFrame = new VideoFrame(enhancer.canvas, {
            timestamp: inFrame.timestamp,
            duration: inFrame.duration ?? defaultDurUs,
            colorSpace: {
              primaries: 'bt709',
              transfer: 'bt709',
              matrix: 'bt709',
              fullRange: false,
            },
          } as VideoFrameInit);
          try {
            const isKey = processedFrames === 0 || processedFrames % keyframeInterval === 0;
            encoder!.encode(outFrame, { keyFrame: isKey });
          } finally {
            outFrame.close();
          }

          processedFrames++;

          const now = performance.now();
          if (now - lastProgressUpdate >= 100 || processedFrames === totalFrames) {
            lastProgressUpdate = now;
            const elapsedSec = Math.max(0.001, (now - enhanceStartedAt) / 1000);
            const curFps = processedFrames / elapsedSec;
            const remaining = Math.max(0, totalFrames - processedFrames);
            const eta = curFps > 0.1 ? remaining / curFps : null;
            // Guarda de velocidade: aparelho sem aceleração levaria
            // dezenas de minutos; desiste cedo pro próximo caminho
            // (player do aparelho/original) em vez de travar a pessoa.
            // Teto padrão 300s (antes 600) e a guarda vale até metade
            // dos quadros: aparelho que esquenta e desacelera depois
            // de 10% escapava da guarda e prendia a pessoa por
            // dezenas de minutos.
            if (elapsedSec > 6 && eta !== null && eta > (options.limiteEtaSeg ?? 300) && processedFrames < totalFrames * 0.5) {
              fatalError = new Error('melhoria lenta demais neste aparelho');
              notifyConsumer();
            }
            emitProgress({
              stage: 'enhancing',
              progress: Math.min(0.94, 0.05 + (processedFrames / totalFrames) * 0.89),
              currentFrame: processedFrames,
              totalFrames,
              processingFps: Math.round(curFps * 10) / 10,
              etaSeconds: eta !== null ? Math.round(eta) : null,
              message: `Aprimorando vídeo frame a frame (${processedFrames}/${totalFrames})...`,
            });
          }
        } finally {
          inFrame.close();
        }
      }
    })();

    // Producer loop: alimenta chunks codificados com backpressure para não estourar VRAM
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted || fatalError !== null) break;

      while (
        (decoder.decodeQueueSize >= 6 || decodedQueue.length >= 6) &&
        !signal?.aborted &&
        fatalError === null
      ) {
        await sleep(2);
      }
      if (signal?.aborted || fatalError !== null) break;

      const s = videoTrack.samples[i];
      if (s.offset < 0 || s.size <= 0 || s.offset + s.size > u8Input.byteLength) continue;
      const data = u8Input.subarray(s.offset, s.offset + s.size);
      decoder.decode(
        new EncodedVideoChunk({
          type: s.isKey ? 'key' : 'delta',
          timestamp: s.ptsUs,
          duration: s.durationUs,
          data,
        }),
      );
    }

    const comTimeout = async (p: Promise<void>, ms: number, rotulo: string): Promise<void> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          p,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(rotulo)), ms);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };
    if (!signal?.aborted && fatalError === null && decoder.state === 'configured') {
      await comTimeout(decoder.flush(), 30_000, 'decoder travou ao finalizar a melhoria');
    }
    decodingDone = true;
    notifyConsumer();
    await consumerPromise;

    const abortedDuringLoop = handleAbortIfNeeded();
    if (abortedDuringLoop) return abortedDuringLoop;

    if (fatalError !== null) {
      throw fatalError;
    }
    // Duração real: decoder que entrega menos quadros gera vídeo
    // truncado (19s -> 12s). Sem ~todos os quadros, rejeita e quem
    // chama cai pro próximo caminho/original completo.
    if (processedFrames < totalFrames * 0.98) {
      throw new Error(`melhoria truncada: ${processedFrames}/${totalFrames} quadros`);
    }

    emitProgress({
      stage: 'finalizing',
      progress: 0.96,
      currentFrame: processedFrames,
      totalFrames,
      processingFps: 0,
      etaSeconds: 1,
      message: 'Finalizando MP4 e sincronizando áudio...',
    });

    if (encoder.state === 'configured') {
      await comTimeout(encoder.flush(), 30_000, 'encoder travou ao finalizar a melhoria');
    }

    // Drena eventuais chunks de áudio restantes após o último frame de vídeo
    emitAudioUpTo(Number.POSITIVE_INFINITY);

    muxer.finalize();
    const enhancedBlob = new Blob([target.buffer], { type: 'video/mp4' }); const frameValidado = await validarFrameEnhanced(originalBlob, enhancedBlob); if (!frameValidado.ok) return fallbackResult(frameValidado.motivo);

    emitProgress({
      stage: 'done',
      progress: 1,
      currentFrame: totalFrames,
      totalFrames,
      processingFps: 0,
      etaSeconds: 0,
      message: 'Vídeo aprimorado com sucesso!',
    });

    return {
      blob: enhancedBlob,
      enhanced: true,
      cancelled: false,
      stats: {
        inputWidth: videoTrack.width,
        inputHeight: videoTrack.height,
        outputWidth: dstWidth,
        outputHeight: dstHeight,
        fps: Math.round(videoTrack.fps * 100) / 100,
        totalFrames,
        inputBitrateBps: videoTrack.bitrateBps,
        // Medido do arquivo real (inclui áudio), não o alvo pedido
        // ao encoder — VBR pode entregar bem abaixo do alvo.
        outputBitrateBps: videoTrack.durationUs > 0
          ? Math.round((enhancedBlob.size * 8) / (videoTrack.durationUs / 1_000_000))
          : outputBitrate,
        inputCodec: videoTrack.codec,
        outputCodec: chosenEncoderConfig.codec,
        renderer: enhancer.mode,
        elapsedMs: Math.round(performance.now() - startedAt),
      },
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return fallbackResult(
      `Erro durante reprocessamento WebCodecs: ${err instanceof Error ? err.message : String(err)}`,
      {
        inputWidth: videoTrack.width,
        inputHeight: videoTrack.height,
        outputWidth: dstWidth,
        outputHeight: dstHeight,
        fps: videoTrack.fps,
        totalFrames: videoTrack.samples.length,
        inputBitrateBps: videoTrack.bitrateBps,
        inputCodec: videoTrack.codec,
        renderer: enhancer.mode,
      },
    );
  } finally {
    signal?.removeEventListener('abort', onAbortListener);
    while (decodedQueue.length > 0) {
      decodedQueue.shift()?.close();
    }
    try {
      if (decoder && decoder.state !== 'closed') decoder.close();
    } catch {
      // Ignora erro de cleanup
    }
    try {
      if (encoder && encoder.state !== 'closed') encoder.close();
    } catch {
      // Ignora erro de cleanup
    }
    enhancer.dispose();
  }
}
