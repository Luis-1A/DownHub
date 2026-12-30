// Remonta o MP4 no navegador com a melhor faixa de áudio.
//
// Por que: o TikTok entrega o vídeo "HD" com AAC de 32-80 kbps (medido:
// HEVC 1080x1920 com 50 kbps), mas a faixa de música separada vem a
// 128 kbps. Trocar hdplay por play piora vídeo E áudio. O ganho real é
// o melhor par: amostras de vídeo originais (sem recodificar) + áudio
// separado recodificado em AAC 160 kbps via WebCodecs + mp4-muxer.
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
  rotation: 0 | 90 | 180 | 270;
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
    // Matriz do tkhd (9 x int32 16.16, antes de width/height): sem ela,
    // vídeo gravado deitado (story/celular) sai rotacionado no remux.
    const mA = view.getInt32(tkhd.fim - 44) / 65536;
    const mB = view.getInt32(tkhd.fim - 40) / 65536;
    const rotation = (Math.abs(mA) < 0.5 && mB > 0.5 ? 90
      : Math.abs(mA) < 0.5 && mB < -0.5 ? 270
      : mA < -0.5 ? 180 : 0) as 0 | 90 | 180 | 270;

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
    const durAmostras = tick / timescale;
    return { codec, codecString, width, height, description, amostras, rotation,
      // mdhd pode mentir (0 ou maior que as amostras): o corte do áudio
      // usa a duração real das amostras quando ela existe.
      durationSec: durAmostras > 0 ? durAmostras : duracaoTicks / timescale };
  }
  throw new Error('trilha de vídeo não encontrada');
}


// --- Auditoria área 3 (30/12/2026) + correção desktop × celular -------
//
// Correções da área 3 sobre a rodada 3: caminho único de decode
// (OfflineAudioContext), cross-track-offset, compensação de priming
// AAC, downmix >2 canais, escada de bitrate, tetos/backpressure,
// rejeição de áudio silencioso, tolerância proporcional, fade-out.
//
// Correção desktop (30/12/2026, melhoria de vídeo pausada — remux é o
// caminho principal): no celular (Chrome Android) o remux saía AAC
// 160 kbps; no navegador desktop de teste (Chromium Linux) caía sempre
// no fallback. Causa provável, com evidência no DIAGNOSTICO.md ao
// lado: AAC via WebCodecs (mp4a.40.2) NÃO existe no Chromium desktop
// Linux (codec proprietário; existe em Chrome Windows/macOS/Android/
// ChromeOS) — isConfigSupported recusava e o remux morria em
// 'AAC não suportado neste navegador', sem log de etapa. O projeto já
// tinha o encoder AAC WASM (@mediabunny/aac-encoder, usado no vídeo
// de foto), mas o remux nunca o usava. Agora a cadeia é:
//   1) AudioEncoder nativo (escada de bitrate × sample rate, com
//      resample 48k<->44,1k se a taxa for o problema);
//   2) mediabunny + @mediabunny/aac-encoder (WASM): amostras de vídeo
//      copiadas via EncodedVideoPacketSource, áudio via
//      AudioBufferSource — vídeo continua sem re-encodar;
//   3) só então quem chama cai no fallback rotulado.
// Fetch ganha leitura em fluxo com retomada por Range e validação de
// tamanho (content-length × recebido); decode tenta Offline 48k,
// Offline 44,1k e AudioContext (com resume, já houve clique); toda
// falha sai com etapa nomeada no console e no erro (RemuxErro.etapa).

const TETO_BYTES_AUDIO = 64 * 1024 * 1024;
const TETO_BYTES_VIDEO = 160 * 1024 * 1024;
const PRIMING_AAC_AMOSTRAS = 1024;

export class RemuxErro extends Error {
  etapa: string;
  constructor(etapa: string, mensagem: string) {
    super(mensagem);
    this.name = 'RemuxErro';
    this.etapa = etapa;
  }
}
const logRemux = (etapa: string, detalhe?: unknown) =>
  console.info('[DownHub][remux]', etapa, detalhe ?? '');
const erroDe = (etapa: string, e: unknown) =>
  e instanceof RemuxErro ? e
    : new RemuxErro(etapa, e instanceof Error ? `${e.name}: ${e.message}` : String(e));

// Sonda rápida do ambiente (pra console do navegador de teste e pra
// decidir a rota sem gastar fetch/decode à toa).
export async function diagnosticarAmbienteRemux(): Promise<Record<string, unknown>> {
  const W = window as any;
  const sonda: Record<string, unknown> = {
    userAgent: navigator.userAgent,
    secureContext: window.isSecureContext,
    audioEncoder: typeof W.AudioEncoder,
    audioData: typeof W.AudioData,
    offlineAudioContext: typeof (W.OfflineAudioContext || W.webkitOfflineAudioContext),
    audioContext: typeof (W.AudioContext || W.webkitAudioContext),
  };
  if (W.AudioEncoder?.isConfigSupported) {
    for (const sampleRate of [48000, 44100]) {
      for (const bitrate of [160_000, 128_000]) {
        const r = await W.AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2', sampleRate, numberOfChannels: 2, bitrate
        }).catch((e: unknown) => ({ supported: false, erro: String(e) }));
        sonda[`aac_${sampleRate}_${bitrate}`] = Boolean((r as any)?.supported);
      }
    }
  }
  logRemux('ambiente', sonda);
  return sonda;
}

// Fetch em fluxo: se a leitura cair no meio (proxy truncando era
// hipótese real na rodada 3), retoma com Range de onde parou e só
// aceita o arquivo se o total bater com o declarado. Servidor que
// ignora Range (200 em vez de 206) reinicia do zero, sem duplicar.
async function fetchComTimeout(url: string, tetoBytes: number, ms = 45000): Promise<ArrayBuffer> {
  let partes: Uint8Array[] = [];
  let recebido = 0;
  let totalDeclarado = 0;
  let ultimoErro: unknown = null;
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), ms);
    try {
      const headers: Record<string, string> = {};
      if (recebido > 0) headers['Range'] = `bytes=${recebido}-`;
      const resp = await fetch(url, { signal: controle.signal, headers });
      if (resp.status === 416 && totalDeclarado > 0 && recebido >= totalDeclarado) break;
      if (!resp.ok && resp.status !== 206) throw new RemuxErro('fetch', `fetch HTTP ${resp.status}`);
      if (recebido > 0 && resp.status === 200) { partes = []; recebido = 0; }
      const faixa = resp.headers.get('content-range');
      const totalFaixa = faixa ? Number(faixa.split('/')[1]) : 0;
      const declarado = Number(resp.headers.get('content-length') || 0);
      if (totalFaixa > 0) totalDeclarado = totalFaixa;
      else if (declarado > 0 && resp.status === 200) totalDeclarado = declarado;
      else if (declarado > 0 && resp.status === 206 && !totalDeclarado) totalDeclarado = recebido + declarado;
      if (totalDeclarado > tetoBytes) throw new RemuxErro('fetch', 'arquivo grande demais pra remontar no navegador');
      if (!resp.body) {
        const buf = await resp.arrayBuffer();
        partes = [new Uint8Array(buf)]; recebido = buf.byteLength;
      } else {
        const leitor = resp.body.getReader();
        for (;;) {
          const { done, value } = await leitor.read();
          if (done) break;
          if (value?.length) { partes.push(value); recebido += value.length; }
          if (recebido > tetoBytes) throw new RemuxErro('fetch', 'arquivo grande demais pra remontar no navegador');
        }
      }
      if (totalDeclarado > 0 && recebido < totalDeclarado) {
        throw new RemuxErro('fetch', `leitura truncada: ${recebido} de ${totalDeclarado} bytes`);
      }
      break; // completo (ou sem total declarado e fluxo encerrado limpo)
    } catch (e) {
      ultimoErro = e;
      logRemux('fetch-tentativa-falhou', { tentativa, recebido, totalDeclarado, erro: String(e) });
      if (e instanceof RemuxErro && /grande demais/.test(e.message)) throw e;
      if (tentativa === 2) throw erroDe('fetch', ultimoErro);
      await new Promise((r) => setTimeout(r, 400 * (tentativa + 1)));
    } finally { clearTimeout(timer); }
  }
  const junto = new Uint8Array(recebido);
  let pos = 0;
  for (const p of partes) { junto.set(p, pos); pos += p.length; }
  return junto.buffer;
}

// Decode com rotas alternativas: Offline 48k (não rebaixa fonte 48k),
// Offline 44,1k (taxa da faixa do TikTok e a mais aceita por encoder
// AAC), AudioContext comum com resume (já houve clique do usuário).
// Sempre cópia do buffer: decodeAudioData desanexa o ArrayBuffer.
async function decodificarAudio(bruto: ArrayBuffer): Promise<AudioBuffer> {
  const W = window as any;
  const Offline = W.OfflineAudioContext || W.webkitOfflineAudioContext;
  const rotas: { nome: string; abrir: () => Promise<AudioBuffer> }[] = [];
  if (Offline) {
    for (const taxa of [48000, 44100]) {
      rotas.push({
        nome: `offline-${taxa}`,
        abrir: () => new Offline(2, taxa, taxa).decodeAudioData(bruto.slice(0))
      });
    }
  }
  const Comum = W.AudioContext || W.webkitAudioContext;
  if (Comum) {
    rotas.push({
      nome: 'audiocontext',
      abrir: async () => {
        const ctx = new Comum();
        try {
          if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
          return await ctx.decodeAudioData(bruto.slice(0));
        } finally { ctx.close().catch(() => {}); }
      }
    });
  }
  if (rotas.length === 0) throw new RemuxErro('decode', 'nenhum AudioContext disponível');
  let ultimoErro: unknown = null;
  for (const rota of rotas) {
    try {
      const decodificado = await rota.abrir();
      if (!decodificado || decodificado.duration <= 0) throw new Error('áudio decodificado vazio');
      logRemux('decode-ok', { rota: rota.nome, duracao: decodificado.duration, sampleRate: decodificado.sampleRate, canais: decodificado.numberOfChannels });
      return decodificado;
    } catch (e) {
      ultimoErro = e;
      logRemux('decode-rota-falhou', { rota: rota.nome, erro: String(e) });
    }
  }
  throw erroDe('decode', ultimoErro);
}

export async function baixarEDecodificarAudioMelhor(fontes: string[]): Promise<AudioBuffer> {
  let ultimoErro: unknown = null;
  for (const fonte of fontes.filter(Boolean)) {
    try {
      const bruto = await fetchComTimeout(fonte, TETO_BYTES_AUDIO, 30000);
      if (bruto.byteLength < 8192) throw new RemuxErro('fetch', 'áudio baixado pequeno demais');
      const decodificado = await decodificarAudio(bruto);
      // Nunca entregar mudo fingindo música: pico amostrado ~0 = fonte
      // silenciosa/errada, tenta a próxima fonte.
      let pico = 0;
      for (let c = 0; c < decodificado.numberOfChannels && pico < 0.001; c++) {
        const dados = decodificado.getChannelData(c);
        const passo = Math.max(1, Math.floor(dados.length / 20000));
        for (let i = 0; i < dados.length; i += passo) {
          const v = Math.abs(dados[i]);
          if (v > pico) pico = v;
          if (pico >= 0.001) break;
        }
      }
      if (pico < 0.001) throw new RemuxErro('decode', 'áudio decodificado silencioso');
      return decodificado;
    } catch (e) {
      ultimoErro = e;
      console.warn('[DownHub][remux] fonte de áudio falhou, tentando a próxima:', e);
    }
  }
  throw erroDe('audio', ultimoErro ?? new Error('nenhuma fonte de áudio funcionou'));
}

// Canais de saída: mono fica mono; estéreo fica estéreo; >2 vira downmix.
function canaisDeSaida(audioBuf: AudioBuffer): { canais: number; dados: Float32Array[] } {
  const n = audioBuf.numberOfChannels;
  if (n <= 2) {
    return { canais: n, dados: Array.from({ length: n }, (_, c) => audioBuf.getChannelData(c)) };
  }
  const len = audioBuf.length;
  const esq = new Float32Array(len);
  const dir = new Float32Array(len);
  const origem = Array.from({ length: n }, (_, c) => audioBuf.getChannelData(c));
  // Ordem usual 5.1: L R C LFE Ls Rs. Centro e surrounds a -3 dB, LFE fora.
  for (let i = 0; i < len; i++) {
    const centro = (origem[2]?.[i] || 0) * 0.707;
    esq[i] = origem[0][i] + centro + (origem[4]?.[i] || 0) * 0.707;
    dir[i] = origem[1][i] + centro + (origem[5]?.[i] || 0) * 0.707;
    if (esq[i] > 1) esq[i] = 1; else if (esq[i] < -1) esq[i] = -1;
    if (dir[i] > 1) dir[i] = 1; else if (dir[i] < -1) dir[i] = -1;
  }
  return { canais: 2, dados: [esq, dir] };
}

// Resample via OfflineAudioContext (pra quando o encoder só aceita a
// outra taxa: 48k recusado em alguns aparelhos, 44,1k quase sempre ok).
async function resampleAudio(audioBuf: AudioBuffer, taxaAlvo: number): Promise<AudioBuffer> {
  if (audioBuf.sampleRate === taxaAlvo) return audioBuf;
  const W = window as any;
  const Offline = W.OfflineAudioContext || W.webkitOfflineAudioContext;
  if (!Offline) throw new RemuxErro('resample', 'OfflineAudioContext indisponível');
  const frames = Math.max(1, Math.ceil(audioBuf.duration * taxaAlvo));
  const ctx = new Offline(Math.min(2, audioBuf.numberOfChannels), frames, taxaAlvo);
  const fonte = ctx.createBufferSource();
  fonte.buffer = audioBuf;
  fonte.connect(ctx.destination);
  fonte.start();
  return ctx.startRendering();
}

// Buffer cortado na duração do vídeo, com fade-out de 30 ms quando o
// corte é no meio da música (rota mediabunny recebe buffer pronto).
async function cortarAudio(audioBuf: AudioBuffer, duracaoAlvo: number): Promise<AudioBuffer> {
  const { canais, dados } = canaisDeSaida(audioBuf);
  const sampleRate = audioBuf.sampleRate;
  const totalFrames = Math.max(1, Math.floor(duracaoAlvo * sampleRate));
  const W = window as any;
  const Offline = W.OfflineAudioContext || W.webkitOfflineAudioContext;
  const ctx = new Offline(canais, totalFrames, sampleRate);
  const cortado: AudioBuffer = ctx.createBuffer(canais, totalFrames, sampleRate);
  const fadeFrames = Math.min(Math.floor(sampleRate * 0.03), totalFrames);
  const cortaNoMeio = audioBuf.duration > duracaoAlvo + 0.05;
  for (let c = 0; c < canais; c++) {
    const destino = cortado.getChannelData(c);
    destino.set(dados[c].subarray(0, Math.min(totalFrames, dados[c].length)));
    if (cortaNoMeio) {
      for (let i = Math.max(0, totalFrames - fadeFrames); i < totalFrames; i++) {
        destino[i] *= (totalFrames - i) / fadeFrames;
      }
    }
  }
  return cortado;
}

interface PlanoRemux { video: VideoExtraido; duracaoAlvo: number }

function planejar(video: VideoExtraido, audioBuf: AudioBuffer): PlanoRemux {
  // Só muxa o mesmo corte: áudio mais curto além da tolerância
  // proporcional é outra edição; aborta e quem chama baixa o original
  // rotulado. Áudio mais longo (música inteira, ex.: 43 s pra vídeo de
  // 14,5 s) corta no alvo — mesmo ponto de partida do embutido.
  const tolerancia = Math.min(1.5, Math.max(0.35, video.durationSec * 0.08));
  if (video.durationSec && audioBuf.duration < video.durationSec - tolerancia) {
    throw new RemuxErro('duracao', `durações incompatíveis pra remontar: áudio ${audioBuf.duration.toFixed(2)}s × vídeo ${video.durationSec.toFixed(2)}s`);
  }
  return { video, duracaoAlvo: Math.min(audioBuf.duration, video.durationSec || audioBuf.duration) };
}

// Rota 1: AudioEncoder nativo + mp4-muxer (celular/Chrome com AAC).
// Sonda bitrate × taxa; se a taxa atual for recusada, resampleia.
async function remuxNativo(
  plano: PlanoRemux, audioBufOriginal: AudioBuffer,
  onProgresso?: (pct: number) => void
): Promise<Blob> {
  const W = window as any;
  if (!W.AudioEncoder || !W.AudioData) throw new RemuxErro('encoder-nativo', 'WebCodecs de áudio indisponível');
  const { video, duracaoAlvo } = plano;
  const canaisTeste = Math.min(2, audioBufOriginal.numberOfChannels);
  const escada = canaisTeste === 1 ? [96_000, 64_000] : [160_000, 128_000, 96_000];
  const taxas = [audioBufOriginal.sampleRate, audioBufOriginal.sampleRate === 48000 ? 44100 : 48000];
  let escolhido: { taxa: number; bitrate: number } | null = null;
  for (const taxa of taxas) {
    for (const bitrate of escada) {
      const suporte = await W.AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2', sampleRate: taxa, numberOfChannels: canaisTeste, bitrate
      }).catch(() => null);
      logRemux('sonda-aac-nativo', { taxa, bitrate, canais: canaisTeste, suportado: Boolean(suporte?.supported) });
      if (suporte?.supported) { escolhido = { taxa, bitrate }; break; }
    }
    if (escolhido) break;
  }
  if (!escolhido) throw new RemuxErro('encoder-nativo', 'AAC não suportado neste navegador');
  const audioBuf = await resampleAudio(audioBufOriginal, escolhido.taxa);
  const { canais, dados: canaisDados } = canaisDeSaida(audioBuf);
  const sampleRate = audioBuf.sampleRate;
  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: video.codec, width: video.width, height: video.height, rotation: video.rotation },
    audio: { codec: 'aac', numberOfChannels: canais, sampleRate },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'cross-track-offset'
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
  const totalFrames = Math.floor(duracaoAlvo * sampleRate);
  const fadeFrames = Math.min(Math.floor(sampleRate * 0.03), totalFrames);
  const deslocamentoUs = -Math.round((PRIMING_AAC_AMOSTRAS / sampleRate) * 1_000_000);
  let encoderErro: unknown = null;
  let chunksAudio = 0;
  const encoder = new W.AudioEncoder({
    output: (chunk: any, meta: any) => {
      try { muxer.addAudioChunk(chunk, meta); chunksAudio++; } catch (e) { encoderErro = e; }
    },
    error: (e: any) => { encoderErro = e; }
  });
  try {
    encoder.configure({ codec: 'mp4a.40.2', sampleRate, numberOfChannels: canais, bitrate: escolhido.bitrate });
    const passo = 1024;
    for (let inicio = 0; inicio < totalFrames; inicio += passo) {
      if (encoderErro) throw encoderErro;
      while (encoder.encodeQueueSize > 50) {
        if (encoderErro) throw encoderErro;
        await new Promise((r) => setTimeout(r, 5));
      }
      const qtd = Math.min(passo, totalFrames - inicio);
      const dados = new Float32Array(qtd * canais);
      for (let c = 0; c < canais; c++) {
        const origem = canaisDados[c];
        const destino = dados.subarray(c * qtd, (c + 1) * qtd);
        destino.set(origem.subarray(inicio, inicio + qtd));
        if (audioBuf.duration > duracaoAlvo + 0.05) {
          for (let i = 0; i < qtd; i++) {
            const pos = inicio + i;
            if (pos > totalFrames - fadeFrames) destino[i] *= (totalFrames - pos) / fadeFrames;
          }
        }
      }
      const audioData = new W.AudioData({
        format: 'f32-planar', sampleRate, numberOfFrames: qtd,
        numberOfChannels: canais,
        timestamp: deslocamentoUs + Math.round((inicio / sampleRate) * 1_000_000),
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
    // Flush com teto: encoder travado não pode segurar o download —
    // estoura aqui e a rota WASM assume, sem vazar o encoder.
    await Promise.race([
      encoder.flush(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('flush do encoder AAC estourou 45s')), 45000))
    ]);
    if (encoderErro) throw encoderErro;
    if (chunksAudio === 0) throw new Error('encoder AAC não produziu áudio');
  } catch (e) {
    throw erroDe('encoder-nativo', e);
  } finally {
    try { if (encoder.state !== 'closed') encoder.close(); } catch { /* ignore */ }
  }
  muxer.finalize();
  logRemux('rota-nativa-ok', { bitrate: escolhido.bitrate, sampleRate, chunksAudio });
  return new Blob([(muxer.target as any).buffer], { type: 'video/mp4' });
}

// Rota 2: mediabunny + encoder AAC WASM (Chromium Linux, Firefox —
// onde o WebCodecs não tem AAC). Vídeo copiado pacote a pacote, sem
// re-encodar; só o áudio é codificado, em AAC 160 kbps (96 mono).
let aacWasmRegistrado = false;
async function remuxMediabunny(
  plano: PlanoRemux, audioBuf: AudioBuffer,
  onProgresso?: (pct: number) => void
): Promise<Blob> {
  const { video, duracaoAlvo } = plano;
  try {
    const mb: any = await import('mediabunny');
    if (!aacWasmRegistrado) {
      const nativoOk = await mb.canEncodeAudio('aac').catch(() => false);
      if (!nativoOk) {
        const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
        registerAacEncoder();
      }
      aacWasmRegistrado = true;
      logRemux('aac-wasm', { nativoOk });
    }
    const cortado = await cortarAudio(audioBuf, duracaoAlvo);
    const bitrate = cortado.numberOfChannels === 1 ? 96_000 : 160_000;
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new mb.BufferTarget()
    });
    const videoSource = new mb.EncodedVideoPacketSource(video.codec);
    const audioSource = new mb.AudioBufferSource({
      codec: 'aac',
      quality: new mb.Quality({ bitrate })
    });
    output.addVideoTrack(videoSource, { rotation: video.rotation });
    output.addAudioTrack(audioSource);
    await output.start();
    const metaVideo = {
      decoderConfig: {
        codec: video.codecString,
        codedWidth: video.width,
        codedHeight: video.height,
        description: video.description
      }
    };
    // Pacotes em ordem de decode, PTS em segundos (B-frames: a ordem
    // de entrada é a de decode; o PTS vai no pacote).
    const alimentarVideo = (async () => {
      for (let i = 0; i < video.amostras.length; i++) {
        const a = video.amostras[i];
        const pacote = new mb.EncodedPacket(
          a.dados, a.key ? 'key' : 'delta',
          (a.timestampUs + a.ctoUs) / 1_000_000, a.durationUs / 1_000_000, i
        );
        await videoSource.add(pacote, i === 0 ? metaVideo : undefined);
        if (i % 200 === 0) onProgresso?.(55 + Math.round((i / video.amostras.length) * 30));
      }
      videoSource.close();
    })();
    const alimentarAudio = (async () => {
      await audioSource.add(cortado);
      audioSource.close();
    })();
    await Promise.all([alimentarVideo, alimentarAudio]);
    await output.finalize();
    const buffer = output.target.buffer as ArrayBuffer;
    if (!buffer || buffer.byteLength === 0) throw new Error('mediabunny não produziu arquivo');
    logRemux('rota-mediabunny-ok', { bitrate, bytes: buffer.byteLength });
    return new Blob([buffer], { type: 'video/mp4' });
  } catch (e) {
    throw erroDe('encoder-wasm', e);
  }
}

export async function remuxarBlobComAudioBuffer(
  videoBlob: Blob,
  audioBuf: AudioBuffer,
  onProgresso?: (pct: number) => void
): Promise<Blob> {
  if (videoBlob.size > TETO_BYTES_VIDEO) throw new RemuxErro('video', 'vídeo grande demais pra remontar no navegador');
  const videoBuf = await videoBlob.arrayBuffer();
  let video: VideoExtraido;
  try {
    video = extrairVideoMp4(videoBuf);
  } catch (e) {
    throw erroDe('extrair-video', e);
  }
  logRemux('video-extraido', { codec: video.codec, width: video.width, height: video.height, amostras: video.amostras.length, duracao: video.durationSec });
  onProgresso?.(30);
  const plano = planejar(video, audioBuf);
  const rotas: { nome: string; rodar: () => Promise<Blob> }[] = [
    { nome: 'nativa', rodar: () => remuxNativo(plano, audioBuf, onProgresso) },
    { nome: 'mediabunny-wasm', rodar: () => remuxMediabunny(plano, audioBuf, onProgresso) }
  ];
  let ultimoErro: unknown = null;
  for (const rota of rotas) {
    try {
      const blob = await rota.rodar();
      // Validação interna: sem trilha AAC em taxa decente e duração
      // compatível, a rota não conta — tenta a próxima em vez de
      // entregar arquivo errado rotulado de melhor áudio.
      const sonda = await sondarAudioMp4(blob);
      logRemux('validacao', { rota: rota.nome, ...sonda, bytes: blob.size });
      if (sonda.kbps < 64) throw new RemuxErro('validacao', `remux sem trilha de áudio válida (${sonda.kbps} kbps)`);
      if (video.durationSec > 0 && sonda.duracaoSec > 0
          && Math.abs(sonda.duracaoSec - video.durationSec) > Math.max(1.5, video.durationSec * 0.05)) {
        throw new RemuxErro('validacao', `duração do áudio remontado fora do esperado: ${sonda.duracaoSec.toFixed(2)}s × vídeo ${video.durationSec.toFixed(2)}s`);
      }
      onProgresso?.(100);
      return blob;
    } catch (e) {
      ultimoErro = e;
      console.warn(`[DownHub][remux] rota ${rota.nome} falhou:`, e);
    }
  }
  throw erroDe('remux', ultimoErro ?? new Error('nenhuma rota de remux funcionou'));
}

// Download direto / qualidade específica / caminho principal sem
// melhoria de vídeo: vídeo cru (proxy/direto, NÃO /api/remux) +
// melhor áudio, remontados aqui.
export async function remuxarComAudioMelhor(
  videoUrl: string,
  audioFontes: string | string[],
  onProgresso?: (pct: number) => void
): Promise<Blob> {
  const fontes = Array.isArray(audioFontes) ? audioFontes : [audioFontes];
  const [videoBuf, audioBuf] = await Promise.all([
    fetchComTimeout(videoUrl, TETO_BYTES_VIDEO),
    baixarEDecodificarAudioMelhor(fontes)
  ]);
  onProgresso?.(30);
  return remuxarBlobComAudioBuffer(new Blob([videoBuf], { type: 'video/mp4' }), audioBuf, onProgresso);
}
// Sonda a trilha de áudio de um MP4 pronto (validação pós-remux e do
// arquivo local melhorado): sem trilha, kbps 0. Quem chama NÃO pode
// rotular "melhor áudio" sem isto passar — duração/dimensão não provam
// que há som, nem a que taxa.
export async function sondarAudioMp4(blob: Blob): Promise<{ kbps: number; canais: number; sampleRate: number; duracaoSec: number }> {
  const vazio = { kbps: 0, canais: 0, sampleRate: 0, duracaoSec: 0 };
  try {
    const buffer = await blob.arrayBuffer();
    const buf = new Uint8Array(buffer);
    const view = new DataView(buffer);
    const moov = achar(view, buf, 0, buf.length, 'moov');
    if (!moov) return vazio;
    for (const trak of caixas(view, buf, moov.dados, moov.fim).filter((c) => c.tipo === 'trak')) {
      const mdia = achar(view, buf, trak.dados, trak.fim, 'mdia');
      if (!mdia) continue;
      const hdlr = achar(view, buf, mdia.dados, mdia.fim, 'hdlr');
      if (!hdlr) continue;
      const handler = String.fromCharCode(buf[hdlr.dados + 8], buf[hdlr.dados + 9], buf[hdlr.dados + 10], buf[hdlr.dados + 11]);
      if (handler !== 'soun') continue;
      const mdhd = achar(view, buf, mdia.dados, mdia.fim, 'mdhd');
      const minf = achar(view, buf, mdia.dados, mdia.fim, 'minf');
      const stbl = minf ? achar(view, buf, minf.dados, minf.fim, 'stbl') : undefined;
      if (!mdhd || !stbl) return vazio;
      const versao = buf[mdhd.dados];
      const timescale = versao === 1 ? view.getUint32(mdhd.dados + 20) : view.getUint32(mdhd.dados + 12);
      const durTicks = versao === 1 ? Number(view.getBigUint64(mdhd.dados + 24)) : view.getUint32(mdhd.dados + 16);
      const duracaoSec = timescale ? durTicks / timescale : 0;
      const stsz = achar(view, buf, stbl.dados, stbl.fim, 'stsz');
      if (!stsz || !duracaoSec) return vazio;
      const tamanhoFixo = view.getUint32(stsz.dados + 4);
      const qtd = view.getUint32(stsz.dados + 8);
      let bytes = 0;
      for (let i = 0; i < qtd; i++) {
        bytes += tamanhoFixo || (stsz.dados + 12 + i * 4 + 4 <= stsz.fim ? view.getUint32(stsz.dados + 12 + i * 4) : 0);
      }
      let canais = 0;
      let sampleRate = timescale;
      const stsd = achar(view, buf, stbl.dados, stbl.fim, 'stsd');
      if (stsd && stsd.dados + 8 + 36 <= stsd.fim) {
        const entrada = stsd.dados + 8;
        canais = view.getUint16(entrada + 24);
        const sr = view.getUint32(entrada + 32) >>> 16;
        if (sr) sampleRate = sr;
      }
      return { kbps: Math.round((bytes * 8) / duracaoSec / 1000), canais, sampleRate, duracaoSec };
    }
    return vazio;
  } catch { return vazio; }
}
