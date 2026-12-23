// Remonta o MP4 no navegador com a melhor faixa de áudio.
//
// Por que: o TikTok entrega o vídeo "HD" com AAC de 32-80 kbps (medido:
// HEVC 1080x1920 com 50 kbps), mas a faixa de música separada vem a
// 128 kbps. Trocar hdplay por play piora vídeo E áudio. O ganho real é
// o melhor par: amostras de vídeo originais (sem recodificar) + áudio
// separado recodificado em AAC 128 kbps via WebCodecs + mp4-muxer.
// Se qualquer etapa falhar, quem chama cai no download direto — o
// sistema nunca impede de baixar.

interface Caixa { tipo: string; inicio: number; fim: number; dados: number }

function caixas(view: DataView, buf: Uint8Array, inicio: number, fim: number): Caixa[] {
  const out: Caixa[] = [];
  let pos = inicio;
  while (pos + 8 <= fim) {
    let tamanho = view.getUint32(pos);
    const tipo = String.fromCharCode(buf[pos + 4], buf[pos + 5], buf[pos + 6], buf[pos + 7]);
    let cabecalho = 8;
    if (tamanho === 1) {
      if (pos + 16 > fim) break;
      tamanho = Number(view.getBigUint64(pos + 8));
      cabecalho = 16;
    } else if (tamanho === 0) {
      tamanho = fim - pos;
    }
    if (tamanho < cabecalho || pos + tamanho > fim) break;
    out.push({ tipo, inicio: pos, fim: Math.min(pos + tamanho, fim), dados: pos + cabecalho });
    pos += tamanho;
  }
  return out;
}
const achar = (view: DataView, buf: Uint8Array, i: number, f: number, t: string) =>
  caixas(view, buf, i, f).find((c) => c.tipo === t);

export interface VideoExtraido {
  codec: 'avc' | 'hevc';
  codecString: string;
  width: number;
  height: number;
  description: Uint8Array;
  amostras: { dados: Uint8Array; key: boolean; timestampUs: number; durationUs: number; ctoUs: number }[];
  durationSec: number;
}

export function extrairVideoMp4(buffer: ArrayBuffer): VideoExtraido {
  const buf = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const moov = achar(view, buf, 0, buf.length, 'moov');
  if (!moov) throw new Error('moov não encontrado');
  for (const trak of caixas(view, buf, moov.dados, moov.fim).filter((c) => c.tipo === 'trak')) {
    const mdia = achar(view, buf, trak.dados, trak.fim, 'mdia');
    if (!mdia) continue;
    const hdlr = achar(view, buf, mdia.dados, mdia.fim, 'hdlr');
    if (!hdlr) continue;
    const handler = String.fromCharCode(buf[hdlr.dados + 8], buf[hdlr.dados + 9], buf[hdlr.dados + 10], buf[hdlr.dados + 11]);
    if (handler !== 'vide') continue;

    const mdhd = achar(view, buf, mdia.dados, mdia.fim, 'mdhd')!;
    const versao = buf[mdhd.dados];
    const timescale = versao === 1 ? view.getUint32(mdhd.dados + 20) : view.getUint32(mdhd.dados + 12);
    const duracaoTicks = versao === 1 ? Number(view.getBigUint64(mdhd.dados + 24)) : view.getUint32(mdhd.dados + 16);

    const tkhd = achar(view, buf, trak.dados, trak.fim, 'tkhd')!;
    const width = Math.round(view.getUint32(tkhd.fim - 8) / 65536);
    const height = Math.round(view.getUint32(tkhd.fim - 4) / 65536);

    const minf = achar(view, buf, mdia.dados, mdia.fim, 'minf')!;
    const stbl = achar(view, buf, minf.dados, minf.fim, 'stbl')!;
    const stsd = achar(view, buf, stbl.dados, stbl.fim, 'stsd')!;
    const entrada = stsd.dados + 8;
    const codecCaixa = String.fromCharCode(buf[entrada + 4], buf[entrada + 5], buf[entrada + 6], buf[entrada + 7]);
    const codec = codecCaixa.startsWith('avc') ? 'avc' : codecCaixa.startsWith('hvc') || codecCaixa.startsWith('hev') ? 'hevc' : null;
    if (!codec) throw new Error(`codec não suportado: ${codecCaixa}`);
    // Configuração (avcC/hvcC) fica dentro da entrada do stsd, após o
    // cabeçalho visual de 78 bytes.
    const entradaFim = entrada + view.getUint32(entrada);
    const config = caixas(view, buf, entrada + 8 + 78, entradaFim)
      .find((c) => c.tipo === 'avcC' || c.tipo === 'hvcC');
    if (!config) throw new Error('configuração do codec não encontrada');
    const description = buf.slice(config.dados, config.fim);
    const hex2 = (n: number) => n.toString(16).padStart(2, '0');
    const codecString = codec === 'avc' && description.length >= 4
      ? `avc1.${hex2(description[1])}${hex2(description[2])}${hex2(description[3])}`
      : codec === 'avc' ? 'avc1.640028' : 'hvc1.1.6.L120.90';

    const stsz = achar(view, buf, stbl.dados, stbl.fim, 'stsz')!;
    const tamanhoFixo = view.getUint32(stsz.dados + 4);
    const qtd = view.getUint32(stsz.dados + 8);
    const tamanhos: number[] = [];
    for (let i = 0; i < qtd; i++) {
      if (tamanhoFixo) {
        tamanhos.push(tamanhoFixo);
      } else {
        const p = stsz.dados + 12 + i * 4;
        if (p + 4 > stsz.fim) break;
        tamanhos.push(view.getUint32(p));
      }
    }
    const totalAmostras = tamanhos.length;

    const stco = achar(view, buf, stbl.dados, stbl.fim, 'stco');
    const co64 = achar(view, buf, stbl.dados, stbl.fim, 'co64');
    if (!stco && !co64) throw new Error('tabela de offsets (stco/co64) não encontrada');
    const offsetsChunk: number[] = [];
    if (stco) {
      const n = view.getUint32(stco.dados + 4);
      for (let i = 0; i < n && stco.dados + 8 + (i + 1) * 4 <= stco.fim; i++) {
        offsetsChunk.push(view.getUint32(stco.dados + 8 + i * 4));
      }
    } else if (co64) {
      const n = view.getUint32(co64.dados + 4);
      for (let i = 0; i < n && co64.dados + 8 + (i + 1) * 8 <= co64.fim; i++) {
        offsetsChunk.push(Number(view.getBigUint64(co64.dados + 8 + i * 8)));
      }
    }

    const stsc = achar(view, buf, stbl.dados, stbl.fim, 'stsc')!;
    const regras: { primeiroChunk: number; amostrasPorChunk: number }[] = [];
    const nRegras = view.getUint32(stsc.dados + 4);
    for (let i = 0; i < nRegras && stsc.dados + 8 + (i + 1) * 12 <= stsc.fim; i++) {
      regras.push({
        primeiroChunk: view.getUint32(stsc.dados + 8 + i * 12),
        amostrasPorChunk: view.getUint32(stsc.dados + 12 + i * 12)
      });
    }
    const offsets: number[] = [];
    let amostra = 0;
    offsetsChunk.forEach((offsetChunk, idx) => {
      const chunk = idx + 1;
      let porChunk = regras[0]?.amostrasPorChunk || 1;
      for (const r of regras) if (chunk >= r.primeiroChunk) porChunk = r.amostrasPorChunk;
      let pos = offsetChunk;
      for (let i = 0; i < porChunk && amostra < totalAmostras; i++, amostra++) {
        offsets.push(pos);
        pos += tamanhos[amostra];
      }
    });
    const validas = Math.min(totalAmostras, offsets.length);

    const duracoes: number[] = new Array(validas).fill(0);
    const stts = achar(view, buf, stbl.dados, stbl.fim, 'stts');
    if (stts) {
      let i = 0;
      const n = view.getUint32(stts.dados + 4);
      for (let e = 0; e < n && stts.dados + 8 + (e + 1) * 8 <= stts.fim; e++) {
        const count = view.getUint32(stts.dados + 8 + e * 8);
        const delta = view.getUint32(stts.dados + 12 + e * 8);
        for (let k = 0; k < count && i < validas; k++, i++) duracoes[i] = delta;
      }
    }
    const ctos: number[] = new Array(validas).fill(0);
    const ctts = achar(view, buf, stbl.dados, stbl.fim, 'ctts');
    if (ctts) {
      const cttsVersao = buf[ctts.dados];
      let i = 0;
      const n = view.getUint32(ctts.dados + 4);
      for (let e = 0; e < n && ctts.dados + 8 + (e + 1) * 8 <= ctts.fim; e++) {
        const count = view.getUint32(ctts.dados + 8 + e * 8);
        const offset = cttsVersao === 1
          ? view.getInt32(ctts.dados + 12 + e * 8)
          : view.getUint32(ctts.dados + 12 + e * 8);
        for (let k = 0; k < count && i < validas; k++, i++) ctos[i] = offset;
      }
    }
    const chaves = new Set<number>();
    const stss = achar(view, buf, stbl.dados, stbl.fim, 'stss');
    if (stss) {
      const n = view.getUint32(stss.dados + 4);
      for (let i = 0; i < n && stss.dados + 8 + (i + 1) * 4 <= stss.fim; i++) {
        chaves.add(view.getUint32(stss.dados + 8 + i * 4) - 1);
      }
    }

    const amostras: VideoExtraido['amostras'] = [];
    let tick = 0;
    for (let i = 0; i < validas; i++) {
      if (offsets[i] < 0 || offsets[i] + tamanhos[i] > buf.length) break;
      const dur = duracoes[i] || timescale / 30;
      amostras.push({
        dados: buf.subarray(offsets[i], offsets[i] + tamanhos[i]),
        key: chaves.size === 0 ? i === 0 : chaves.has(i),
        timestampUs: Math.round((tick / timescale) * 1_000_000),
        durationUs: Math.max(1, Math.round((dur / timescale) * 1_000_000)),
        ctoUs: Math.round((ctos[i] / timescale) * 1_000_000)
      });
      tick += dur;
    }
    if (amostras.length === 0) throw new Error('nenhuma amostra de vídeo válida encontrada');
    return { codec, codecString, width, height, description, amostras, durationSec: duracaoTicks > 0 ? duracaoTicks / timescale : tick / timescale };
  }
  throw new Error('trilha de vídeo não encontrada');
}

export async function remuxarComAudioMelhor(
  videoUrl: string,
  audioUrl: string,
  onProgresso?: (pct: number) => void
): Promise<Blob> {
  const W = window as any;
  if (!W.AudioEncoder || !W.AudioData) throw new Error('WebCodecs de áudio indisponível');
  const [videoBuf, audioBufBruto] = await Promise.all([
    fetch(videoUrl).then((r) => { if (!r.ok) throw new Error('fetch vídeo'); return r.arrayBuffer(); }),
    fetch(audioUrl).then((r) => { if (!r.ok) throw new Error('fetch áudio'); return r.arrayBuffer(); })
  ]);
  if (videoBuf.byteLength > 120 * 1024 * 1024) throw new Error('vídeo grande demais pra remontar no navegador');
  const video = extrairVideoMp4(videoBuf);
  onProgresso?.(30);

  const actx = new (W.AudioContext || W.webkitAudioContext)();
  let audioBuf: AudioBuffer;
  try {
    audioBuf = await actx.decodeAudioData(audioBufBruto.slice(0));
  } finally {
    actx.close().catch(() => {});
  }
  const canais = Math.min(2, audioBuf.numberOfChannels);
  const sampleRate = audioBuf.sampleRate;
  const suporte = await W.AudioEncoder.isConfigSupported({
    codec: 'mp4a.40.2', sampleRate, numberOfChannels: canais, bitrate: 128_000
  }).catch(() => null);
  if (!suporte?.supported) throw new Error('AAC não suportado neste navegador');

  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: video.codec, width: video.width, height: video.height },
    audio: { codec: 'aac', numberOfChannels: canais, sampleRate },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset'
  });
  const metaVideo = {
    decoderConfig: {
      codec: video.codecString,
      codedWidth: video.width,
      codedHeight: video.height,
      description: video.description
    }
  } as any;
  video.amostras.forEach((a, i) => {
    // mp4-muxer espera PTS no timestamp e o CTO à parte (DTS = PTS - CTO).
    muxer.addVideoChunkRaw(a.dados, a.key ? 'key' : 'delta', a.timestampUs + a.ctoUs, a.durationUs, i === 0 ? metaVideo : undefined, a.ctoUs);
  });
  onProgresso?.(55);

  // Só muxa o mesmo corte: áudio mais curto que o vídeo além de 1,5s
  // é outra edição; aborta e quem chama baixa o arquivo direto.
  if (video.durationSec && audioBuf.duration < video.durationSec - 1.5) {
    throw new Error('durações incompatíveis pra remontar');
  }
  const duracaoAlvo = Math.min(audioBuf.duration, video.durationSec || audioBuf.duration);
  const totalFrames = Math.floor(duracaoAlvo * sampleRate);
  let encoderErro: unknown = null;
  const encoder = new W.AudioEncoder({
    output: (chunk: any, meta: any) => {
      try {
        muxer.addAudioChunk(chunk, meta);
      } catch (e) {
        encoderErro = e;
      }
    },
    error: (e: any) => { encoderErro = e; }
  });
  try {
    encoder.configure({ codec: 'mp4a.40.2', sampleRate, numberOfChannels: canais, bitrate: 128_000 });
    const canaisDados = Array.from({ length: canais }, (_, c) => audioBuf.getChannelData(c));
    const passo = 1024;
    for (let inicio = 0; inicio < totalFrames; inicio += passo) {
      if (encoderErro) throw encoderErro;
      const qtd = Math.min(passo, totalFrames - inicio);
      const dados = new Float32Array(qtd * canais);
      for (let c = 0; c < canais; c++) dados.set(canaisDados[c].subarray(inicio, inicio + qtd), c * qtd);
      const audioData = new W.AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: qtd,
        numberOfChannels: canais,
        timestamp: Math.round((inicio / sampleRate) * 1_000_000),
        data: dados
      });
      encoder.encode(audioData);
      audioData.close();
      if (inicio % (passo * 200) === 0) {
        onProgresso?.(55 + Math.round((inicio / totalFrames) * 40));
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    if (encoderErro) throw encoderErro;
    await encoder.flush();
    if (encoderErro) throw encoderErro;
  } finally {
    try { if (encoder.state !== 'closed') encoder.close(); } catch { /* ignore */ }
  }
  muxer.finalize();
  onProgresso?.(100);
  return new Blob([(muxer.target as any).buffer], { type: 'video/mp4' });
}
