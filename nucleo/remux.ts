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
  // MP4 fragmentado (DASH do Reddit): amostras vêm dos moof/trun e as
  // tabelas stsz/stts/ctts/stss do moov vêm vazias — reconstruir na saída.
  fragmentado?: boolean;
  duracoesTicks?: number[];
  composicaoTicks?: number[];
  sync?: boolean[];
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
  const qtdStsz = stsz && stsz.dados + 12 <= buf.length ? buf.readUInt32BE(stsz.dados + 8) : 0;
  if (!qtdStsz) return lerTrilhaFragmentada(buf, trak, handler, timescale, codec);
  if (!stsz) return null;
  const tamanhoFixo = buf.readUInt32BE(stsz.dados + 4);
  const qtd = qtdStsz;
  if (qtd > 2_000_000) return null;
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

// Amostras de MP4 fragmentado: moof/traf/trun na ordem do arquivo, com
// os defaults do trex (mvex) quando o tfhd/trun omite duração/tamanho.
function lerTrilhaFragmentada(
  buf: Buffer, trak: Caixa, handler: string, timescale: number, codec?: string
): Trilha | null {
  const tkhd = achar(buf, trak.dados, trak.fim, 'tkhd');
  if (!tkhd) return null;
  const trackId = buf.readUInt32BE(tkhd.dados + (buf[tkhd.dados] === 1 ? 20 : 12));
  const moov = achar(buf, 0, buf.length, 'moov');
  const mvex = moov ? achar(buf, moov.dados, moov.fim, 'mvex') : undefined;
  let durPadrao = 0, tamPadrao = 0, flagsPadrao = 0;
  if (mvex) {
    for (const trex of caixas(buf, mvex.dados, mvex.fim).filter((c) => c.tipo === 'trex')) {
      if (buf.readUInt32BE(trex.dados + 4) !== trackId) continue;
      durPadrao = buf.readUInt32BE(trex.dados + 12);
      tamPadrao = buf.readUInt32BE(trex.dados + 16);
      flagsPadrao = buf.readUInt32BE(trex.dados + 20);
    }
  }
  const tamanhos: number[] = [];
  const duracoesTicks: number[] = [];
  const composicaoTicks: number[] = [];
  const sync: boolean[] = [];
  const offsets: number[] = [];
  for (const moof of caixas(buf, 0, buf.length).filter((c) => c.tipo === 'moof')) {
    for (const traf of caixas(buf, moof.dados, moof.fim).filter((c) => c.tipo === 'traf')) {
      const tfhd = achar(buf, traf.dados, traf.fim, 'tfhd');
      if (!tfhd || buf.readUInt32BE(tfhd.dados + 4) !== trackId) continue;
      const tfFlags = buf.readUInt32BE(tfhd.dados) & 0xffffff;
      let pos = tfhd.dados + 8;
      let base = moof.inicio; // default-base-is-moof ou sem base explícita
      if (tfFlags & 0x000001) { base = Number(buf.readBigUInt64BE(pos)); pos += 8; }
      if (tfFlags & 0x000002) pos += 4;
      let durTf = durPadrao, tamTf = tamPadrao, flagsTf = flagsPadrao;
      if (tfFlags & 0x000008) { durTf = buf.readUInt32BE(pos); pos += 4; }
      if (tfFlags & 0x000010) { tamTf = buf.readUInt32BE(pos); pos += 4; }
      if (tfFlags & 0x000020) { flagsTf = buf.readUInt32BE(pos); pos += 4; }
      let cursorDados = -1;
      for (const trun of caixas(buf, traf.dados, traf.fim).filter((c) => c.tipo === 'trun')) {
        const versao = buf[trun.dados];
        const trFlags = buf.readUInt32BE(trun.dados) & 0xffffff;
        const qtd = buf.readUInt32BE(trun.dados + 4);
        if (!qtd || qtd > 2_000_000) return null;
        let p = trun.dados + 8;
        if (trFlags & 0x000001) { cursorDados = base + buf.readInt32BE(p); p += 4; }
        let flagsPrimeira = -1;
        if (trFlags & 0x000004) { flagsPrimeira = buf.readUInt32BE(p); p += 4; }
        // Sem data-offset no primeiro trun, os dados vêm logo após o
        // moof; nos seguintes, o cursor continua de onde parou.
        if (cursorDados < 0) cursorDados = moof.fim;
        for (let i = 0; i < qtd; i++) {
          let dur = durTf, tam = tamTf, flags = i === 0 && flagsPrimeira >= 0 ? flagsPrimeira : flagsTf, cto = 0;
          if (trFlags & 0x000100) { dur = buf.readUInt32BE(p); p += 4; }
          if (trFlags & 0x000200) { tam = buf.readUInt32BE(p); p += 4; }
          if (trFlags & 0x000400) { flags = buf.readUInt32BE(p); p += 4; }
          if (trFlags & 0x000800) { cto = versao === 1 ? buf.readInt32BE(p) : buf.readUInt32BE(p); p += 4; }
          if (!tam || !dur || cursorDados + tam > buf.length) return null;
          tamanhos.push(tam);
          duracoesTicks.push(dur);
          composicaoTicks.push(cto);
          sync.push(((flags >>> 16) & 1) === 0);
          offsets.push(cursorDados);
          cursorDados += tam;
        }
      }
    }
  }
  if (tamanhos.length === 0 || tamanhos.length > 2_000_000) return null;
  const duracoesSec = duracoesTicks.map((d) => d / timescale);
  if (!(duracoesSec.reduce((a, b) => a + b, 0) > 0)) return null;
  return {
    handler, timescale, tamanhos, duracoesSec, offsets, trak, codec,
    duracaoSec: duracoesSec.reduce((a, b) => a + b, 0),
    fragmentado: true, duracoesTicks, composicaoTicks, sync
  };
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
function caixaStts(duracoesTicks: number[]): Buffer {
  const regras: { qtd: number; delta: number }[] = [];
  for (const d of duracoesTicks) {
    if (regras.length && regras[regras.length - 1].delta === d) regras[regras.length - 1].qtd++;
    else regras.push({ qtd: 1, delta: d });
  }
  return caixa('stts', u32(0), u32(regras.length),
    ...regras.flatMap((r) => [u32(r.qtd), u32(r.delta)]));
}
function caixaStsz(tamanhos: number[]): Buffer {
  return caixa('stsz', u32(0), u32(0), u32(tamanhos.length), ...tamanhos.map(u32));
}
function caixaCtts(composicaoTicks: number[]): Buffer {
  const regras: { qtd: number; offset: number }[] = [];
  for (const o of composicaoTicks) {
    if (regras.length && regras[regras.length - 1].offset === o) regras[regras.length - 1].qtd++;
    else regras.push({ qtd: 1, offset: o });
  }
  const versao = composicaoTicks.some((o) => o < 0) ? 1 : 0;
  return caixa('ctts', u32(versao << 24), u32(regras.length),
    ...regras.flatMap((r) => [u32(r.qtd), u32(r.offset)]));
}
function caixaStss(sync: boolean[]): Buffer {
  const numeros = sync.map((s, i) => (s ? i + 1 : 0)).filter(Boolean);
  return caixa('stss', u32(0), u32(numeros.length), ...numeros.map(u32));
}

function reconstruirTrak(
  buf: Buffer, trak: Caixa, trackId: number, chunks: Chunk[],
  trilha?: Trilha, movieTimescale = 1000
): Buffer {
  const frag = trilha?.fragmentado ? trilha : null;
  const rec = (c: Caixa): Buffer => {
    if (c.tipo === 'stco' || c.tipo === 'co64') return caixaStco(chunks.map((ch) => ch.offsetSaida || 0));
    if (c.tipo === 'stsc') return caixaStsc(chunks);
    if (frag && c.tipo === 'stts') return caixaStts(frag.duracoesTicks || []);
    if (frag && c.tipo === 'stsz') return caixaStsz(frag.tamanhos);
    if (frag && c.tipo === 'ctts') return caixaCtts(frag.composicaoTicks || []);
    if (frag && c.tipo === 'stss') return caixaStss(frag.sync || []);
    if (c.tipo === 'tkhd') {
      const copia = Buffer.from(buf.subarray(c.inicio, c.fim));
      const versao = copia[8];
      copia.writeUInt32BE(trackId, versao === 1 ? 8 + 20 : 8 + 12);
      // Fragmentado traz duração 0 no tkhd/mdhd: escreve a real.
      if (frag && trilha) {
        const durFilme = Math.round(trilha.duracaoSec * movieTimescale);
        if (versao === 1) copia.writeBigUInt64BE(BigInt(durFilme), 8 + 28);
        else copia.writeUInt32BE(durFilme >>> 0, 8 + 20);
      }
      return copia;
    }
    if (frag && trilha && c.tipo === 'elst') {
      // Fragmentado traz segment_duration 0 no elst (player lê duração
      // zero); media_time (deslocamento de apresentação) fica como está.
      const copia = Buffer.from(buf.subarray(c.inicio, c.fim));
      const versao = copia[8];
      const durFilme = Math.round(trilha.duracaoSec * movieTimescale);
      if (copia.length >= (versao === 1 ? 8 + 8 + 16 : 8 + 8 + 12)) {
        if (versao === 1) copia.writeBigUInt64BE(BigInt(durFilme), 8 + 8);
        else copia.writeUInt32BE(durFilme >>> 0, 8 + 8);
      }
      return copia;
    }
    if (frag && trilha && c.tipo === 'mdhd') {
      const copia = Buffer.from(buf.subarray(c.inicio, c.fim));
      const versao = copia[8];
      const durTicks = (trilha.duracoesTicks || []).reduce((a, b) => a + b, 0);
      if (versao === 1) copia.writeBigUInt64BE(BigInt(durTicks), 8 + 24);
      else copia.writeUInt32BE(durTicks >>> 0, 8 + 16);
      return copia;
    }
    if (frag && trilha && c.tipo === 'stbl') {
      const filhos = caixas(buf, c.dados, c.fim);
      const tipos = new Set(filhos.map((f) => f.tipo));
      const partes: Buffer[] = [];
      for (const filho of filhos) {
        partes.push(rec(filho));
        if (filho.tipo === 'stsd') {
          if (!tipos.has('stts')) partes.push(caixaStts(trilha.duracoesTicks || []));
          if (!tipos.has('stsz')) partes.push(caixaStsz(trilha.tamanhos));
          if (!tipos.has('ctts') && (trilha.composicaoTicks || []).some((o) => o !== 0)) {
            partes.push(caixaCtts(trilha.composicaoTicks || []));
          }
          if (!tipos.has('stss') && (trilha.sync || []).some((s) => !s)) {
            partes.push(caixaStss(trilha.sync || []));
          }
        }
      }
      if (!tipos.has('stco') && !tipos.has('co64')) partes.push(caixaStco(chunks.map((ch) => ch.offsetSaida || 0)));
      if (!tipos.has('stsc')) partes.push(caixaStsc(chunks));
      return caixa('stbl', ...partes);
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
  if (trilhaAudio.duracaoSec < durVideo - 1.5) {
    throw new Error(`durações incompatíveis: vídeo ${durVideo.toFixed(1)}s, áudio ${trilhaAudio.duracaoSec.toFixed(1)}s`);
  }
  // Áudio mais longo (música inteira): corta nas amostras até o fim do vídeo.
  if (trilhaAudio.duracaoSec > durVideo + 1.5) {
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
      duracoesTicks: trilhaAudio.duracoesTicks?.slice(0, corte),
      composicaoTicks: trilhaAudio.composicaoTicks?.slice(0, corte),
      sync: trilhaAudio.sync?.slice(0, corte),
      duracaoSec: tempo
    };
    if (audioMp3) audioMp3 = { ...audioMp3, ...trilhaAudio };
  }

  const bytesAudio = trilhaAudio.tamanhos.reduce((a, b) => a + b, 0);
  const kbpsSeparado = Math.round((bytesAudio * 8) / trilhaAudio.duracaoSec / 1000);
  // Só remonta com ganho claro: faixa boa e bem acima do embutido.
  if (kbpsSeparado < 96) throw new Error(`áudio separado fraco demais (${kbpsSeparado} kbps)`);
  if (kbpsEmbutido && kbpsSeparado < kbpsEmbutido * 1.4) {
    throw new Error(`ganho pequeno: embutido ${kbpsEmbutido} kbps, separado ${kbpsSeparado} kbps`);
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
    const trakVideo = reconstruirTrak(videoBuf, trilhaVideo.trak!, 1, chunksVideo, trilhaVideo, movieTimescale);
    const trakAudio = audioMp3
      ? trakMp3(audioMp3, 2, movieTimescale, chunksAudio)
      : reconstruirTrak(audioBuf, trilhaAudio.trak!, 2, chunksAudio, trilhaAudio, movieTimescale);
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
  '.tiktok.com', '.muscdn.com', '.googlevideo.com',
  // Reddit: vídeo e áudio separados do DASH (v.redd.it) pro remux.
  '.redd.it'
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

const CABECALHOS_BAIXAR = (url: URL): Record<string, string> => ({
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Accept-Encoding': 'identity',
  Referer: /instagram|fbcdn/.test(url.hostname) ? 'https://www.instagram.com/' : /redd\.it$/.test(url.hostname) ? 'https://www.reddit.com/' : 'https://www.tiktok.com/'
});

async function baixar(url: URL, maxBytes: number): Promise<Buffer> {
  // O googlevideo estrangula conexão única (medido em 30/12/2026:
  // simples ~12-45 KB/s, faixa Range ~575 KB/s; vídeo de 77 MB não
  // fechou nos 55 s, o remux caiu no fallback e o download principal
  // do YouTube saiu MUDO). Faixas Range paralelas furam o
  // estrangulamento — mesmo truque do --http-chunk-size do yt-dlp.
  // A primeira faixa já revela o tamanho total (content-range) e é
  // reaproveitada; quem não aceita Range responde 200 e o corpo é
  // lido do jeito simples. Falha nas faixas volta pro simples.
  const TAMANHO_FAIXA = 2 * 1024 * 1024;
  try {
    const primeira = await fetch(url, {
      headers: { ...CABECALHOS_BAIXAR(url), Range: `bytes=0-${TAMANHO_FAIXA - 1}` },
      redirect: 'follow',
      signal: AbortSignal.timeout(50_000)
    });
    if (primeira.status === 206) {
      const total = Number((primeira.headers.get('content-range') || '').split('/')[1] || 0);
      const primeiroPedaco = Buffer.from(await primeira.arrayBuffer());
      if (!total || total <= primeiroPedaco.length) return primeiroPedaco;
      if (total > maxBytes) throw new Error('arquivo grande demais pra remontar');
      const faixas: Array<[number, number]> = [];
      for (let i = TAMANHO_FAIXA; i < total; i += TAMANHO_FAIXA) {
        faixas.push([i, Math.min(i + TAMANHO_FAIXA, total) - 1]);
      }
      const pedacos: Buffer[] = new Array(faixas.length);
      let proxima = 0;
      const trabalhador = async () => {
        while (proxima < faixas.length) {
          const idx = proxima++;
          const [inicioFaixa, fimFaixa] = faixas[idx];
          const r = await fetch(url, {
            headers: { ...CABECALHOS_BAIXAR(url), Range: `bytes=${inicioFaixa}-${fimFaixa}` },
            redirect: 'follow',
            signal: AbortSignal.timeout(50_000)
          });
          if (r.status !== 206) throw new Error(`faixa recusada (${r.status})`);
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length !== fimFaixa - inicioFaixa + 1) throw new Error('faixa incompleta');
          pedacos[idx] = buf;
        }
      };
      await Promise.all(Array.from({ length: Math.min(8, faixas.length) }, trabalhador));
      return Buffer.concat([primeiroPedaco, ...pedacos]);
    }
    if (primeira.ok && primeira.body) {
      const total = Number(primeira.headers.get('content-length') || 0);
      if (total > maxBytes) throw new Error('arquivo grande demais pra remontar');
      const partes: Buffer[] = [];
      let lidos = 0;
      const reader = primeira.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        lidos += value.length;
        if (lidos > maxBytes) { await reader.cancel().catch(() => {}); throw new Error('arquivo grande demais pra remontar'); }
        partes.push(Buffer.from(value));
      }
      return Buffer.concat(partes);
    }
    throw new Error(`download falhou (${primeira.status})`);
  } catch (err: any) {
    if (String(err?.message || '').includes('grande demais')) throw err;
    // Última tentativa simples, sem Range.
    const res = await fetch(url, {
      headers: CABECALHOS_BAIXAR(url),
      redirect: 'follow',
      signal: AbortSignal.timeout(55_000)
    });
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

  const enviar = (buffer: Buffer, remuxado: boolean, motivo?: string) => {
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    const motivoAscii = motivo?.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
    res.setHeader('X-DownHub-Remux', remuxado ? '1' : `fallback${motivoAscii ? `: ${motivoAscii}` : ''}`);
    res.setHeader('Content-Disposition',
      isDownload ? `attachment; filename="${encodeURIComponent(filename)}"` : 'inline');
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
      res.write(buffer.subarray(pos, Math.min(pos + passo, buffer.length)));
      pos += passo;
    }
    return res.end();
  };

  let videoBuf: Buffer | null = null;
  try {
    const [videoRes, audioRes] = await Promise.allSettled([
      baixar(videoUrl, 160 * 1024 * 1024),
      baixar(audioUrl, 40 * 1024 * 1024)
    ]);
    if (videoRes.status === 'fulfilled') videoBuf = videoRes.value;
    if (videoRes.status !== 'fulfilled') throw videoRes.reason;
    if (audioRes.status !== 'fulfilled') throw audioRes.reason;
    const audioBuf = audioRes.value;
    const resultado = remuxarVideoComAudio(videoRes.value, audioBuf);
    console.log('[downhub] remux', `${resultado.audioKbpsAntes ?? '?'}->${resultado.audioKbpsDepois} kbps`,
      `${(resultado.buffer.length / 1048576).toFixed(1)} MB`);
    return enviar(resultado.buffer, true);
  } catch (err: any) {
    const motivo = String(err?.message || err).slice(0, 120);
    console.warn('[downhub] remux fallback:', motivo);
    try {
      if (!videoBuf) videoBuf = await baixar(videoUrl, 160 * 1024 * 1024);
      return enviar(videoBuf, false, motivo);
    } catch {
      if (!res.headersSent) return res.redirect(302, videoUrl.toString());
    }
  }
}
