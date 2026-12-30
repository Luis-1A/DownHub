// Remux no servidor: melhor vídeo + melhor áudio, cópia de bytes.
//
// Por que: o TikTok entrega o vídeo "HD" com AAC embutido de 32-51 kbps,
// mas a faixa separada (music) vem em MP3 de ~128 kbps do mesmo corte.
// Trocar de candidato piora vídeo e áudio; o ganho é juntar o melhor par.
// Aqui nada é recodificado: as amostras de vídeo são copiadas como estão
// e as do áudio separado viram uma trilha nova (trak de áudio do MP4/M4A
// quando o áudio já é MP4; frames MP3 viram amostras de uma trilha mp4a
// com esds objectType 0x6B, o mesmo formato que o ffmpeg gera).
// O arquivo sai com faststart (ftyp + moov + mdat) e chunks de ~1s
// intercalados por tempo. Se qualquer etapa falhar — duração incompatível,
// ganho de áudio pequeno, formato estranho — quem chama entrega o vídeo
// normal: o sistema nunca impede de baixar.

interface Caixa { tipo: string; inicio: number; fim: number; dados: number }

function caixas(buf: Buffer, inicio: number, fim: number): Caixa[] {
  const out: Caixa[] = [];
  let pos = inicio;
  while (pos + 8 <= fim && pos + 8 <= buf.length) {
    let tamanho = buf.readUInt32BE(pos);
    const tipo = buf.toString('latin1', pos + 4, pos + 8);
    let cabecalho = 8;
    if (tamanho === 1) {
      if (pos + 16 > buf.length) break;
      tamanho = Number(buf.readBigUInt64BE(pos + 8));
      cabecalho = 16;
    } else if (tamanho === 0) {
      tamanho = fim - pos;
    }
    if (tamanho < cabecalho) break;
    out.push({ tipo, inicio: pos, fim: Math.min(pos + tamanho, fim), dados: pos + cabecalho });
    if (pos + tamanho > fim) break;
    pos += tamanho;
  }
  return out;
}
const achar = (buf: Buffer, i: number, f: number, t: string) =>
  caixas(buf, i, f).find((c) => c.tipo === t);

function caixa(tipo: string, ...partes: Buffer[]): Buffer {
  const corpo = Buffer.concat(partes);
  const cab = Buffer.alloc(8);
  cab.writeUInt32BE(corpo.length + 8, 0);
  cab.write(tipo, 4, 'latin1');
  return Buffer.concat([cab, corpo]);
}
const u32 = (v: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0, 0); return b; };
const u16 = (v: number) => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff, 0); return b; };

interface Trilha {
  handler: string;
  timescale: number;
  duracaoSec: number;
  tamanhos: number[];
  duracoesSec: number[]; // por amostra
  offsets: number[]; // por amostra, no arquivo de origem
  trak?: Caixa; // caixa original (quando veio de MP4)
  codec?: string;
}

function lerTrilha(buf: Buffer, trak: Caixa): Trilha | null {
  const mdia = achar(buf, trak.dados, trak.fim, 'mdia');
  if (!mdia) return null;
  const hdlr = achar(buf, mdia.dados, mdia.fim, 'hdlr');
  if (!hdlr || hdlr.dados + 12 > buf.length) return null;
  const handler = buf.toString('latin1', hdlr.dados + 8, hdlr.dados + 12);

  const mdhd = achar(buf, mdia.dados, mdia.fim, 'mdhd');
  if (!mdhd) return null;
  const versao = buf[mdhd.dados];
  const timescale = versao === 1 ? buf.readUInt32BE(mdhd.dados + 20) : buf.readUInt32BE(mdhd.dados + 12);
  const durTicks = versao === 1
    ? Number(buf.readBigUInt64BE(mdhd.dados + 24))
    : buf.readUInt32BE(mdhd.dados + 16);
  if (!timescale) return null;

  const minf = achar(buf, mdia.dados, mdia.fim, 'minf');
  const stbl = minf ? achar(buf, minf.dados, minf.fim, 'stbl') : undefined;
  if (!stbl) return null;
  const stsd = achar(buf, stbl.dados, stbl.fim, 'stsd');
  const codec = stsd && stsd.dados + 16 <= buf.length
    ? buf.toString('latin1', stsd.dados + 12, stsd.dados + 16)
    : undefined;

  const stsz = achar(buf, stbl.dados, stbl.fim, 'stsz');
  if (!stsz || stsz.dados + 12 > buf.length) return null;
  const tamanhoFixo = buf.readUInt32BE(stsz.dados + 4);
  const qtd = buf.readUInt32BE(stsz.dados + 8);
  if (!qtd || qtd > 2_000_000) return null;
  const tamanhos: number[] = new Array(qtd);
  for (let i = 0; i < qtd; i++) {
    tamanhos[i] = tamanhoFixo || buf.readUInt32BE(stsz.dados + 12 + i * 4);
    if (!tamanhos[i]) return null;
  }

  const duracoesSec: number[] = new Array(qtd).fill(0);
  const stts = achar(buf, stbl.dados, stbl.fim, 'stts');
  if (stts) {
    let i = 0;
    const n = buf.readUInt32BE(stts.dados + 4);
    for (let e = 0; e < n && stts.dados + 8 + e * 8 + 8 <= buf.length; e++) {
      const count = buf.readUInt32BE(stts.dados + 8 + e * 8);
      const delta = buf.readUInt32BE(stts.dados + 12 + e * 8);
      for (let k = 0; k < count && i < qtd; k++, i++) duracoesSec[i] = delta / timescale;
    }
  }
  const duracaoSec = durTicks / timescale || duracoesSec.reduce((a, b) => a + b, 0);
  for (let i = 0; i < qtd; i++) if (!duracoesSec[i]) duracoesSec[i] = duracaoSec / qtd;

  // Offsets das amostras via stco/co64 + stsc.
  const stco = achar(buf, stbl.dados, stbl.fim, 'stco');
  const co64 = achar(buf, stbl.dados, stbl.fim, 'co64');
  const offsetsChunk: number[] = [];
  if (stco) {
    const n = buf.readUInt32BE(stco.dados + 4);
    for (let i = 0; i < n; i++) offsetsChunk.push(buf.readUInt32BE(stco.dados + 8 + i * 4));
  } else if (co64) {
    const n = buf.readUInt32BE(co64.dados + 4);
    for (let i = 0; i < n; i++) offsetsChunk.push(Number(buf.readBigUInt64BE(co64.dados + 8 + i * 8)));
  } else return null;

  const stsc = achar(buf, stbl.dados, stbl.fim, 'stsc');
  if (!stsc) return null;
  const regras: { primeiro: number; porChunk: number }[] = [];
  const nRegras = buf.readUInt32BE(stsc.dados + 4);
  for (let i = 0; i < nRegras; i++) {
    regras.push({
      primeiro: buf.readUInt32BE(stsc.dados + 8 + i * 12),
      porChunk: buf.readUInt32BE(stsc.dados + 12 + i * 12)
    });
  }
  const offsets: number[] = new Array(qtd);
  let amostra = 0;
  offsetsChunk.forEach((offsetChunk, idx) => {
    const chunk = idx + 1;
    let porChunk = regras[0]?.porChunk || 1;
    for (const r of regras) if (chunk >= r.primeiro) porChunk = r.porChunk;
    let pos = offsetChunk;
    for (let i = 0; i < porChunk && amostra < qtd; i++, amostra++) {
      offsets[amostra] = pos;
      pos += tamanhos[amostra];
    }
  });
  if (amostra < qtd) return null;
  for (let i = 0; i < qtd; i++) {
    if (offsets[i] < 0 || offsets[i] + tamanhos[i] > buf.length) return null;
  }
  return { handler, timescale, duracaoSec, tamanhos, duracoesSec, offsets, trak, codec };
}

function trilhasDoMp4(buf: Buffer): { moov: Caixa; mvhd?: Caixa; trilhas: Trilha[] } | null {
  const moov = achar(buf, 0, buf.length, 'moov');
  if (!moov) return null;
  const trilhas = caixas(buf, moov.dados, moov.fim)
    .filter((c) => c.tipo === 'trak')
    .map((t) => lerTrilha(buf, t))
    .filter((t): t is Trilha => Boolean(t));
  return { moov, mvhd: achar(buf, moov.dados, moov.fim, 'mvhd'), trilhas };
}

// --- MP3: frames viram amostras de uma trilha mp4a -------------------------
const MP3_BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MP3_BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

interface FrameMp3 { offset: number; tamanho: number; amostras: number; sampleRate: number; canais: number; kbps: number }
function lerFrameMp3(buf: Buffer, pos: number): FrameMp3 | null {
  if (pos + 4 > buf.length) return null;
  const h = buf.readUInt32BE(pos);
  if ((h >>> 21) !== 0x7ff) return null; // sync
  const versaoBits = (h >>> 19) & 3; // 3=V1, 2=V2, 0=V2.5
  const layerBits = (h >>> 17) & 3; // 1=Layer III
  if (versaoBits === 1 || layerBits !== 1) return null;
  const bitrateIdx = (h >>> 12) & 15;
  const srIdx = (h >>> 10) & 3;
  const padding = (h >>> 9) & 1;
  const canalBits = (h >>> 6) & 3;
  if (!bitrateIdx || bitrateIdx === 15 || srIdx === 3) return null;
  const kbps = (versaoBits === 3 ? MP3_BITRATES_V1 : MP3_BITRATES_V2)[bitrateIdx];
  const sampleRate = [44100, 48000, 32000][srIdx] / (versaoBits === 3 ? 1 : versaoBits === 2 ? 2 : 4);
  const tamanho = Math.floor(((versaoBits === 3 ? 144 : 72) * kbps * 1000) / sampleRate) + padding;
  if (tamanho < 24 || pos + tamanho > buf.length) return null;
  return {
    offset: pos, tamanho, kbps, sampleRate,
    amostras: versaoBits === 3 ? 1152 : 576,
    canais: canalBits === 3 ? 1 : 2
  };
}

function trilhaDeMp3(buf: Buffer): (Trilha & { sampleRate: number; canais: number; kbps: number }) | null {
  let pos = 0;
  // Pula ID3v2 (tamanho synchsafe; +10 se tiver rodapé).
  if (buf.length > 10 && buf.toString('latin1', 0, 3) === 'ID3') {
    const tamanho = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    pos = 10 + tamanho + (buf[5] & 0x10 ? 10 : 0);
  }
  const frames: FrameMp3[] = [];
  while (pos + 4 <= buf.length) {
    const f = lerFrameMp3(buf, pos);
    if (!f) { pos++; continue; } // procura o próximo sync
    // Confirma com o frame seguinte pra não aceitar sync falso.
    const prox = pos + f.tamanho;
    if (frames.length === 0 && prox + 4 <= buf.length && !lerFrameMp3(buf, prox)) { pos++; continue; }
    frames.push(f);
    pos = prox;
  }
  if (frames.length < 10) return null;
  // Frame Xing/Info/VBRI é metadado silencioso: fora.
  const primeiro = buf.toString('latin1', frames[0].offset, frames[0].offset + Math.min(200, frames[0].tamanho));
  if (/Xing|Info|VBRI/.test(primeiro)) frames.shift();
  const sampleRate = frames[0].sampleRate;
  const canais = Math.max(...frames.slice(0, 20).map((f) => f.canais));
  const bytes = frames.reduce((a, f) => a + f.tamanho, 0);
  const duracaoSec = frames.reduce((a, f) => a + f.amostras, 0) / sampleRate;
  return {
    handler: 'soun', timescale: sampleRate, duracaoSec,
    tamanhos: frames.map((f) => f.tamanho),
    duracoesSec: frames.map((f) => f.amostras / sampleRate),
    offsets: frames.map((f) => f.offset),
    codec: 'mp4a', sampleRate, canais,
    kbps: Math.round((bytes * 8) / duracaoSec / 1000)
  };
}

// --- Reconstrução das caixas ----------------------------------------------
interface Chunk { trilha: 0 | 1; inicioAmostra: number; qtdAmostras: number; tempoSec: number; bytes: number; offsetSaida?: number }

function agruparChunks(trilha: Trilha, indice: 0 | 1): Chunk[] {
  const chunks: Chunk[] = [];
  let tempo = 0;
  let i = 0;
  while (i < trilha.tamanhos.length) {
    const inicio = i;
    const tempoInicio = tempo;
    let bytes = 0;
    // ~1s por chunk (ou 2 MB), pra intercalar vídeo/áudio no mdat.
    while (i < trilha.tamanhos.length && (tempo - tempoInicio < 1 || i === inicio) && bytes < 2 * 1024 * 1024) {
      bytes += trilha.tamanhos[i];
      tempo += trilha.duracoesSec[i];
      i++;
    }
    chunks.push({ trilha: indice, inicioAmostra: inicio, qtdAmostras: i - inicio, tempoSec: tempoInicio, bytes });
  }
  return chunks;
}

function caixaStco(offsets: number[]): Buffer {
  return caixa('stco', u32(0), u32(offsets.length), ...offsets.map(u32));
}
function caixaStsc(chunks: Chunk[]): Buffer {
  // Uma regra por mudança de amostras/chunk.
  const regras: { primeiro: number; porChunk: number }[] = [];
  chunks.forEach((c, i) => {
    if (!regras.length || regras[regras.length - 1].porChunk !== c.qtdAmostras) {
      regras.push({ primeiro: i + 1, porChunk: c.qtdAmostras });
    }
  });
  return caixa('stsc', u32(0), u32(regras.length),
    ...regras.flatMap((r) => [u32(r.primeiro), u32(r.porChunk), u32(1)]));
}

const CONTAINERES = new Set(['trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf']);
interface CorteTrilha { tamanhos: number[]; duracoesSec: number[]; duracaoSec: number; timescale: number; movieTimescale: number }
function reconstruirTrak(buf: Buffer, trak: Caixa, trackId: number, chunks: Chunk[], corte?: CorteTrilha): Buffer {
  const rec = (c: Caixa): Buffer => {
    if (c.tipo === 'stco' || c.tipo === 'co64') return caixaStco(chunks.map((ch) => ch.offsetSaida || 0));
    if (c.tipo === 'stsc') return caixaStsc(chunks);
    // Auditoria área 3: áudio MP4/M4A mais longo que o vídeo era cortado
    // nas amostras, mas stsz/stts/mdhd/tkhd copiados declaravam a faixa
    // inteira — player lia além do mdat / duração errada. Com corte,
    // as tabelas são reconstruídas a partir das amostras que ficaram.
    if (corte && c.tipo === 'stsz') {
      return caixa('stsz', u32(0), u32(0), u32(corte.tamanhos.length), ...corte.tamanhos.map(u32));
    }
    if (corte && c.tipo === 'stts') {
      const regras: { count: number; delta: number }[] = [];
      for (const d of corte.duracoesSec) {
        const delta = Math.max(1, Math.round(d * corte.timescale));
        if (regras.length && regras[regras.length - 1].delta === delta) regras[regras.length - 1].count++;
        else regras.push({ count: 1, delta });
      }
      return caixa('stts', u32(0), u32(regras.length),
        ...regras.flatMap((r) => [u32(r.count), u32(r.delta)]));
    }
    if (corte && c.tipo === 'mdhd') {
      const copia = Buffer.from(buf.subarray(c.inicio, c.fim));
      const versao = copia[8];
      const ticks = Math.round(corte.duracaoSec * corte.timescale);
      if (versao === 1) copia.writeBigUInt64BE(BigInt(ticks), 8 + 24);
      else copia.writeUInt32BE(ticks >>> 0, 8 + 16);
      return copia;
    }
    if (c.tipo === 'tkhd') {
      const copia = Buffer.from(buf.subarray(c.inicio, c.fim));
      const versao = copia[8];
      copia.writeUInt32BE(trackId, versao === 1 ? 8 + 20 : 8 + 12);
      if (corte) {
        const ticks = Math.round(corte.duracaoSec * corte.movieTimescale);
        if (versao === 1) copia.writeBigUInt64BE(BigInt(ticks), 8 + 28);
        else copia.writeUInt32BE(ticks >>> 0, 8 + 20);
      }
      return copia;
    }
    if (CONTAINERES.has(c.tipo)) {
      return caixa(c.tipo, ...caixas(buf, c.dados, c.fim).map(rec));
    }
    return Buffer.from(buf.subarray(c.inicio, c.fim));
  };
  return rec(trak);
}

function trakMp3(trilha: Trilha & { sampleRate: number; canais: number; kbps: number },
                 trackId: number, movieTimescale: number, chunks: Chunk[]): Buffer {
  const duracaoTicksAudio = Math.round(trilha.duracaoSec * trilha.sampleRate);
  const duracaoTicksFilme = Math.round(trilha.duracaoSec * movieTimescale);
  const agora = Math.floor(Date.now() / 1000) + 2082844800; // época 1904
  const matriz = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000];
  const tkhd = caixa('tkhd',
    u32(0x000007), // version 0, enabled|in_movie|in_preview
    u32(agora), u32(agora), u32(trackId), u32(0), u32(duracaoTicksFilme),
    u32(0), u32(0), u16(0), u16(0), u16(0x0100), u16(0),
    ...matriz.map(u32), u32(0), u32(0));
  const mdhd = caixa('mdhd',
    u32(0), u32(agora), u32(agora), u32(trilha.sampleRate), u32(duracaoTicksAudio),
    u16(0x55c4), u16(0)); // linguagem 'und'
  const hdlr = caixa('hdlr',
    u32(0), u32(0), Buffer.from('soun', 'latin1'), u32(0), u32(0), u32(0),
    Buffer.from('SoundHandler\0', 'latin1'));
  // esds igual ao do ffmpeg pra MP3 em MP4: objectType 0x6B, streamType 0x15.
  const bps = trilha.kbps * 1000;
  const esds = caixa('esds', u32(0), Buffer.from([
    0x03, 0x15, 0x00, 0x02, 0x00,
    0x04, 0x0d, 0x6b, 0x15, 0x00, 0x00, 0x00,
    (bps >>> 24) & 255, (bps >>> 16) & 255, (bps >>> 8) & 255, bps & 255,
    (bps >>> 24) & 255, (bps >>> 16) & 255, (bps >>> 8) & 255, bps & 255,
    0x06, 0x01, 0x02
  ]));
  const mp4a = caixa('mp4a',
    u32(0), u16(0), u16(1), // reservado (6) + data_reference_index
    u32(0), u32(0), u16(trilha.canais), u16(16), u16(0), u16(0),
    u32(trilha.sampleRate << 16), esds);
  const stsd = caixa('stsd', u32(0), u32(1), mp4a);
  // stts: amostras por frame constantes (1152 ou 576).
  const delta = Math.round(trilha.duracoesSec[0] * trilha.sampleRate);
  const stts = caixa('stts', u32(0), u32(1), u32(trilha.tamanhos.length), u32(delta));
  const stsz = caixa('stsz', u32(0), u32(0), u32(trilha.tamanhos.length), ...trilha.tamanhos.map(u32));
  const stbl = caixa('stbl', stsd, stts, caixaStsc(chunks), stsz, caixaStco(chunks.map((c) => c.offsetSaida || 0)));
  const smhd = caixa('smhd', u32(0), u16(0), u16(0));
  const dinf = caixa('dinf', caixa('dref', u32(0), u32(1), caixa('url ', u32(1))));
  const minf = caixa('minf', smhd, dinf, stbl);
  return caixa('trak', tkhd, caixa('mdia', mdhd, hdlr, minf));
}

export interface ResultadoRemux {
  buffer: Buffer;
  audioKbpsAntes?: number;
  audioKbpsDepois: number;
  duracaoVideoSec: number;
  duracaoAudioSec: number;
}

/**
 * Junta o vídeo de `videoBuf` com o áudio separado de `audioBuf` (MP3 ou
 * MP4/M4A) por cópia de bytes. Lança erro quando não vale a pena ou não é
 * seguro — quem chama entrega o vídeo normal.
 */
export function remuxarVideoComAudio(videoBuf: Buffer, audioBuf: Buffer): ResultadoRemux {
  const origemVideo = trilhasDoMp4(videoBuf);
  if (!origemVideo) throw new Error('vídeo sem moov legível');
  const trilhaVideo = origemVideo.trilhas.find((t) => t.handler === 'vide');
  if (!trilhaVideo?.trak) throw new Error('vídeo sem trilha de vídeo');
  const audioEmbutido = origemVideo.trilhas.find((t) => t.handler === 'soun');
  const kbpsEmbutido = audioEmbutido && audioEmbutido.duracaoSec > 0
    ? Math.round((audioEmbutido.tamanhos.reduce((a, b) => a + b, 0) * 8) / audioEmbutido.duracaoSec / 1000)
    : undefined;

  const ehMp4 = audioBuf.length > 8 && audioBuf.toString('latin1', 4, 8) === 'ftyp';
  let trilhaAudio: Trilha;
  let audioMp3: ReturnType<typeof trilhaDeMp3> = null;
  if (ehMp4) {
    const origemAudio = trilhasDoMp4(audioBuf);
    const t = origemAudio?.trilhas.find((x) => x.handler === 'soun');
    if (!t?.trak) throw new Error('áudio MP4 sem trilha de áudio');
    trilhaAudio = t;
  } else {
    audioMp3 = trilhaDeMp3(audioBuf);
    if (!audioMp3) throw new Error('áudio separado não é MP3 nem MP4 legível');
    trilhaAudio = audioMp3;
  }

  const durVideo = trilhaVideo.duracaoSec;
  if (!(durVideo > 0)) throw new Error('duração do vídeo desconhecida');
  // Mesmo corte: áudio mais curto que o vídeo além de 1,5s é outra edição.
  if (trilhaAudio.duracaoSec < durVideo - Math.min(1.5, Math.max(0.35, durVideo * 0.08))) {
    throw new Error(`durações incompatíveis: vídeo ${durVideo.toFixed(1)}s, áudio ${trilhaAudio.duracaoSec.toFixed(1)}s`);
  }
  // Áudio mais longo (música inteira): corta nas amostras até o fim do vídeo.
  let audioCortado = false;
  if (trilhaAudio.duracaoSec > durVideo + 1.5) {
    audioCortado = true;
    let tempo = 0;
    let corte = trilhaAudio.tamanhos.length;
    for (let i = 0; i < trilhaAudio.tamanhos.length; i++) {
      tempo += trilhaAudio.duracoesSec[i];
      if (tempo >= durVideo) { corte = i + 1; break; }
    }
    trilhaAudio = {
      ...trilhaAudio,
      tamanhos: trilhaAudio.tamanhos.slice(0, corte),
      duracoesSec: trilhaAudio.duracoesSec.slice(0, corte),
      offsets: trilhaAudio.offsets.slice(0, corte),
      duracaoSec: tempo
    };
    if (audioMp3) audioMp3 = { ...audioMp3, ...trilhaAudio };
  }

  const bytesAudio = trilhaAudio.tamanhos.reduce((a, b) => a + b, 0);
  const kbpsSeparado = Math.round((bytesAudio * 8) / trilhaAudio.duracaoSec / 1000);
  // Melhor faixa obrigatória: remonta sempre que a separada é de fato
  // melhor que a embutida. O limiar antigo (≥96 kbps e ≥1,4x) entregava
  // 33 kbps tendo 90 kbps na mão. Só recusa sem ganho real (a cópia de
  // bytes não melhora nada e o MP3-em-MP4 tem custo de compatibilidade).
  if (kbpsEmbutido && kbpsSeparado <= kbpsEmbutido * 1.1) {
    throw new Error(`sem ganho: embutido ${kbpsEmbutido} kbps, separado ${kbpsSeparado} kbps`);
  }
  if (!kbpsEmbutido && kbpsSeparado < 32) {
    throw new Error(`áudio separado fraco demais (${kbpsSeparado} kbps)`);
  }

  const chunksVideo = agruparChunks(trilhaVideo, 0);
  const chunksAudio = agruparChunks(trilhaAudio, 1);
  const chunks = [...chunksVideo, ...chunksAudio].sort((a, b) => a.tempoSec - b.tempoSec || a.trilha - b.trilha);

  const mvhdOriginal = origemVideo.mvhd;
  const movieTimescale = mvhdOriginal
    ? (videoBuf[mvhdOriginal.dados] === 1
        ? videoBuf.readUInt32BE(mvhdOriginal.dados + 20)
        : videoBuf.readUInt32BE(mvhdOriginal.dados + 12))
    : 1000;

  const montarMoov = () => {
    let mvhd: Buffer;
    if (mvhdOriginal) {
      mvhd = Buffer.from(videoBuf.subarray(mvhdOriginal.inicio, mvhdOriginal.fim));
      const versao = mvhd[8];
      const durTicks = Math.round(Math.max(durVideo, trilhaAudio.duracaoSec) * movieTimescale);
      if (versao === 1) mvhd.writeBigUInt64BE(BigInt(durTicks), 8 + 24);
      else mvhd.writeUInt32BE(durTicks >>> 0, 8 + 16);
      mvhd.writeUInt32BE(3, mvhd.length - 4); // next_track_ID
    } else {
      mvhd = caixa('mvhd', u32(0), u32(0), u32(0), u32(movieTimescale),
        u32(Math.round(durVideo * movieTimescale)), u32(0x00010000), u16(0x0100), u16(0),
        u32(0), u32(0), ...[0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].map(u32),
        ...[0, 0, 0, 0, 0, 0].map(u32), u32(3));
    }
    const trakVideo = reconstruirTrak(videoBuf, trilhaVideo.trak!, 1, chunksVideo);
    const trakAudio = audioMp3
      ? trakMp3(audioMp3, 2, movieTimescale, chunksAudio)
      : reconstruirTrak(audioBuf, trilhaAudio.trak!, 2, chunksAudio,
          audioCortado ? { tamanhos: trilhaAudio.tamanhos, duracoesSec: trilhaAudio.duracoesSec,
            duracaoSec: trilhaAudio.duracaoSec, timescale: trilhaAudio.timescale, movieTimescale } : undefined);
    return caixa('moov', mvhd, trakVideo, trakAudio);
  };

  const ftypOriginal = achar(videoBuf, 0, videoBuf.length, 'ftyp');
  const ftyp = ftypOriginal
    ? Buffer.from(videoBuf.subarray(ftypOriginal.inicio, ftypOriginal.fim))
    : caixa('ftyp', Buffer.from('isom', 'latin1'), u32(512),
        Buffer.from('isomiso2avc1mp41', 'latin1'));

  // Offsets dependem do tamanho do moov, que não muda com os valores dos
  // stco (mesma quantidade de entradas): monta uma vez pra medir, depois
  // de verdade com os offsets certos. Faststart: moov antes do mdat.
  const moovMedida = montarMoov();
  const bytesMdat = chunks.reduce((a, c) => a + c.bytes, 0);
  let cursor = ftyp.length + moovMedida.length + 8; // + cabeçalho do mdat
  for (const c of chunks) { c.offsetSaida = cursor; cursor += c.bytes; }
  const moov = montarMoov();
  if (moov.length !== moovMedida.length) throw new Error('moov mudou de tamanho no remux');

  const mdatCab = Buffer.alloc(8);
  mdatCab.writeUInt32BE(bytesMdat + 8, 0);
  mdatCab.write('mdat', 4, 'latin1');
  const partes: Buffer[] = [ftyp, moov, mdatCab];
  for (const c of chunks) {
    const origem = c.trilha === 0 ? videoBuf : audioBuf;
    const trilha = c.trilha === 0 ? trilhaVideo : trilhaAudio;
    for (let i = c.inicioAmostra; i < c.inicioAmostra + c.qtdAmostras; i++) {
      partes.push(origem.subarray(trilha.offsets[i], trilha.offsets[i] + trilha.tamanhos[i]));
    }
  }
  return {
    buffer: Buffer.concat(partes),
    audioKbpsAntes: kbpsEmbutido,
    audioKbpsDepois: kbpsSeparado,
    duracaoVideoSec: durVideo,
    duracaoAudioSec: trilhaAudio.duracaoSec
  };
}

// --- Endpoint /api/remux ----------------------------------------------------
const HOSTS_PERMITIDOS = [
  '.cdninstagram.com', '.fbcdn.net', '.rapidcdn.app',
  '.tiktokcdn-us.com', '.tiktokcdn.com', '.tiktokv.com', '.tiktokv.us',
  '.tiktok.com', '.muscdn.com', '.googlevideo.com'
];
function urlPermitida(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':') || host === 'localhost') return null;
    return HOSTS_PERMITIDOS.some((s) => host.endsWith(s)) ? u : null;
  } catch { return null; }
}

async function baixar(url: URL, maxBytes: number): Promise<Buffer> {
  // Redirect manual validado salto a salto (antes redirect:'follow'
  // saía da allowlist pra qualquer host que o CDN apontasse).
  let atual = url;
  let res: Response | null = null;
  for (let salto = 0; salto <= 5; salto++) {
    if (!urlPermitida(atual.toString())) throw new Error('redirect fora da lista permitida');
    const r = await fetch(atual, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept-Encoding': 'identity',
        Referer: /instagram|fbcdn/.test(atual.hostname) ? 'https://www.instagram.com/' : 'https://www.tiktok.com/'
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(55_000)
    });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      await r.body?.cancel().catch(() => {});
      atual = new URL(r.headers.get('location') as string, atual);
      continue;
    }
    res = r;
    break;
  }
  if (!res) throw new Error('redirect demais no download');
  if (!res.ok || !res.body) throw new Error(`download falhou (${res.status})`);
  const total = Number(res.headers.get('content-length') || 0);
  if (total > maxBytes) throw new Error('arquivo grande demais pra remontar');
  const partes: Buffer[] = [];
  let lidos = 0;
  const reader = res.body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    lidos += value.length;
    if (lidos > maxBytes) { await reader.cancel().catch(() => {}); throw new Error('arquivo grande demais pra remontar'); }
    partes.push(Buffer.from(value));
  }
  return Buffer.concat(partes);
}

export function montarUrlRemux(videoUrl: string, audioUrl: string, filename: string): string {
  return `/api/remux?video=${encodeURIComponent(videoUrl)}&audio=${encodeURIComponent(audioUrl)}`
    + `&filename=${encodeURIComponent(filename)}&download=true`;
}

// Handler compatível com Vercel (api/remux.ts) e Express (server.ts).
// Qualquer falha cai no vídeo normal — nunca impede de baixar.
export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, Content-Disposition');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const q = (nome: string) => {
    const v = Array.isArray(req.query?.[nome]) ? req.query[nome][0] : req.query?.[nome];
    return typeof v === 'string' ? v.trim() : '';
  };
  const videoUrl = urlPermitida(q('video'));
  const audioUrl = urlPermitida(q('audio'));
  if (!videoUrl || !audioUrl) return res.status(400).send('URLs de vídeo/áudio necessárias.');
  const filename = (q('filename') || 'downhub_video.mp4').replace(/["\r\n/\\]/g, '_');
  const isDownload = q('download') === 'true' || q('download') === '1';

  const enviar = async (buffer: Buffer, remuxado: boolean, motivo?: string) => {
    // Tipo real pelos magic bytes: fallback com capa JPEG não sai
    // disfarçado de video/mp4.
    const ehJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8;
    const ehPng = buffer.length >= 4 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const ehWebp = buffer.length >= 12 && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP';
    const ehWebm = buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
    let nomeFinal = filename;
    let tipoFinal = 'video/mp4';
    if (ehJpeg || ehPng || ehWebp || ehWebm) {
      const extReal = ehJpeg ? '.jpg' : ehPng ? '.png' : ehWebp ? '.webp' : '.webm';
      tipoFinal = ehJpeg ? 'image/jpeg' : ehPng ? 'image/png' : ehWebp ? 'image/webp' : 'video/webm';
      nomeFinal = /\.[a-z0-9]{2,5}$/i.test(nomeFinal)
        ? nomeFinal.replace(/\.[a-z0-9]{2,5}$/i, extReal) : nomeFinal + extReal;
    }
    res.setHeader('Content-Type', tipoFinal);
    res.setHeader('Accept-Ranges', 'bytes');
    const motivoAscii = motivo?.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
    res.setHeader('X-DownHub-Remux', remuxado ? '1' : `fallback${motivoAscii ? `: ${motivoAscii}` : ''}`);
    res.setHeader('Content-Disposition',
      isDownload ? `attachment; filename="${encodeURIComponent(nomeFinal)}"; filename*=UTF-8''${encodeURIComponent(nomeFinal)}` : 'inline');
    const range = req.headers?.range as string | undefined;
    const m = range?.match(/^bytes=(\d*)-(\d*)$/);
    if (m && (m[1] || m[2])) {
      const inicio = m[1] ? Number(m[1]) : Math.max(0, buffer.length - Number(m[2]));
      const fim = m[2] && m[1] ? Math.min(Number(m[2]), buffer.length - 1) : buffer.length - 1;
      if (inicio > fim || inicio >= buffer.length) {
        res.setHeader('Content-Range', `bytes */${buffer.length}`);
        return res.status(416).end();
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${inicio}-${fim}/${buffer.length}`);
      res.setHeader('Content-Length', String(fim - inicio + 1));
      if (req.method === 'HEAD') return res.end();
      return res.end(buffer.subarray(inicio, fim + 1));
    }
    res.status(200);
    res.setHeader('Content-Length', String(buffer.length));
    if (req.method === 'HEAD') return res.end();
    // Stream em pedaços pra não segurar a resposta num write só.
    let pos = 0;
    const passo = 256 * 1024;
    while (pos < buffer.length) {
      if (!res.write(buffer.subarray(pos, Math.min(pos + passo, buffer.length)))) {
        await new Promise((r) => res.once('drain', r));
      }
      pos += passo;
    }
    return res.end();
  };

  let videoBuf: Buffer | null = null;
  let erroVideo: any = null;
  try {
    const [videoRes, audioRes] = await Promise.allSettled([
      baixar(videoUrl, 160 * 1024 * 1024),
      baixar(audioUrl, 40 * 1024 * 1024)
    ]);
    if (videoRes.status === 'fulfilled') videoBuf = videoRes.value;
    if (videoRes.status !== 'fulfilled') { erroVideo = videoRes.reason; throw videoRes.reason; }
    if (audioRes.status !== 'fulfilled') throw audioRes.reason;
    const audioBuf = audioRes.value;
    const resultado = remuxarVideoComAudio(videoRes.value, audioBuf);
    console.log('[downhub] remux', `${resultado.audioKbpsAntes ?? '?'}->${resultado.audioKbpsDepois} kbps`,
      `${(resultado.buffer.length / 1048576).toFixed(1)} MB`);
    return await enviar(resultado.buffer, true);
  } catch (err: any) {
    const motivo = String(err?.message || err).slice(0, 120);
    console.warn('[downhub] remux fallback:', motivo);
    try {
      // Vídeo já falhou por timeout/tamanho: baixar de novo somava
      // outro ciclo de 55s e a função morria sem entregar nada.
      // Direto pro redirect (original rotulado pelo header).
      if (!videoBuf && erroVideo) {
        res.setHeader('X-DownHub-Remux', 'fallback: redirect');
        if (!res.headersSent) return res.redirect(302, videoUrl.toString());
        return res.end();
      }
      if (!videoBuf) videoBuf = await baixar(videoUrl, 160 * 1024 * 1024);
      return await enviar(videoBuf, false, motivo);
    } catch (e: any) {
      console.warn('[downhub] remux fallback redirect:', e?.message || e);
      if (!res.headersSent) return res.redirect(302, videoUrl.toString());
    }
  }
}
