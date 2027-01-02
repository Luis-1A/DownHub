import { registrarDownloadGlobal } from './contadorDownloads';
// Motor download-pega-tudo: quadro da foto/slideshow 9:16.
// Helpers puros (sem estado/hooks), movidos do App sem mudar comportamento.

export const quadroSequencia = (tempoSeg: number, duracaoSeg: number, totalFotos: number) => {
  const porFoto = duracaoSeg / Math.max(1, totalFotos);
  const idx = Math.min(totalFotos - 1, Math.floor(tempoSeg / porFoto));
  const fade = Math.min(0.4, porFoto * 0.25);
  const resto = tempoSeg - idx * porFoto;
  const alpha = idx < totalFotos - 1 && resto > porFoto - fade
    ? (resto - (porFoto - fade)) / fade : 0;
  return { idx, alpha: Math.max(0, Math.min(1, alpha)) };
};
export const desenharFoto9x16 = (ctx: CanvasRenderingContext2D, img: any, largura: number, altura: number) => {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const escalaFundo = Math.max(largura / iw, altura / ih) * 1.1;
  ctx.filter = 'blur(40px) brightness(0.7)';
  ctx.drawImage(img, (largura - iw * escalaFundo) / 2, (altura - ih * escalaFundo) / 2, iw * escalaFundo, ih * escalaFundo);
  ctx.filter = 'none';
  const escalaFoto = Math.min(largura / iw, altura / ih);
  ctx.drawImage(img, (largura - iw * escalaFoto) / 2, (altura - ih * escalaFoto) / 2, iw * escalaFoto, ih * escalaFoto);
};

// Tier do aparelho e estimativa de tempo do video da foto (puros, sem estado).
export const tierDoAparelho = () => {
  const nav = typeof navigator !== 'undefined' ? navigator as any : {};
  const mem = Number(nav.deviceMemory || 0);
  const nucleos = Number(nav.hardwareConcurrency || 0);
  const temWebCodecs = typeof window !== 'undefined' && Boolean((window as any).VideoEncoder);
  if (!temWebCodecs || (mem && mem <= 2) || (nucleos && nucleos <= 4)) return 'fraco' as const;
  if ((mem && mem <= 4) || (nucleos && nucleos <= 6)) return 'medio' as const;
  return 'forte' as const;
};
export const estimativaVideoFotoTexto = (tierAparelho: 'fraco' | 'medio' | 'forte', duracaoVideoFoto: number) => {
  const dur = Math.max(1, Math.min(60, duracaoVideoFoto));
  if (tierAparelho === 'fraco' && !(window as any).VideoEncoder) return `monta no aparelho em tempo real (~${dur}s)`;
  const fator = tierAparelho === 'fraco' ? 0.8 : tierAparelho === 'medio' ? 0.45 : 0.25;
  return `monta no aparelho • leva ~${Math.max(2, Math.round(dur * fator))}s`;
};

// Resolucao do som do video da foto (pura, sem estado): mesma logica que estava no App.
export const resolverSomVideoFoto = (fonteSom: string, audioEnviado: { url: string; nome?: string } | null | undefined, musicaPublicacao: string) => {
  const somVideoFoto = fonteSom === 'nenhum' ? '' : fonteSom === 'enviado' ? (audioEnviado?.url || '') : fonteSom === 'publicacao' ? musicaPublicacao : (audioEnviado?.url || musicaPublicacao);
  const rotuloSomVideoFoto = !somVideoFoto ? 'sem som' : audioEnviado && somVideoFoto === audioEnviado.url ? '\u{1F3B5} ' + (audioEnviado.nome || 'audio enviado') : '\u{1F3B5} Música da publicacao';
  return { somVideoFoto, rotuloSomVideoFoto };
};

// Baixa o video da foto pronto e entrega a URL pra previa (mesma logica do App).
export const baixarVideoFotoPronto = (blob: Blob, ext: string, titulo: string | undefined, aoPronto: (url: string) => void) => {
  const url = URL.createObjectURL(blob);
  aoPronto(url);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(titulo || 'foto').replace(/["\r\n/\\]/g, '_')}-video.${ext}`;
  document.body.appendChild(a); a.click(); a.remove();
  registrarDownloadGlobal();
};

// Ultimo recurso: canvas + MediaRecorder em tempo real (mesma logica do App, deps explicitas).
export const construirVideoFotoMediaRecorder = async (deps: { podeMontar: boolean; fotosPublicacao: string[]; duracaoVideoFoto: number; somVideoFoto: string; setConstruindoVideo: (v: boolean) => void; setErroVideoFoto: (v: string | null) => void; setVideoFotoUrl: (v: string | null) => void; setProgressoVideoFoto: (v: number) => void; setVideoFotoExt: (v: 'mp4' | 'webm') => void; dispararHumor: (...args: any[]) => void; baixarVideoFotoProntoLocal: (blob: Blob, ext: string) => void }) => {
  const { fotosPublicacao, duracaoVideoFoto, somVideoFoto, setConstruindoVideo, setErroVideoFoto, setVideoFotoUrl, setProgressoVideoFoto, setVideoFotoExt, dispararHumor, baixarVideoFotoProntoLocal } = deps;
  if (!deps.podeMontar) return;
  setConstruindoVideo(true);
  setErroVideoFoto(null);
  setVideoFotoUrl(null);
  setProgressoVideoFoto(0);
  dispararHumor('pensando', 'Montando seu vídeo das fotos… 🎬');
  try {
    const imgs = await Promise.all(fotosPublicacao.map((src) => new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Não consegui carregar uma foto pra montar o vídeo.'));
      img.src = src;
    })));
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1280;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Seu navegador não deixou montar o vídeo.');
    const durSegTotal = Math.min(60, Math.max(1, duracaoVideoFoto));
    const desenhar = (tempoSeg = 0) => {
      const { idx, alpha } = quadroSequencia(tempoSeg, durSegTotal, imgs.length);
      desenharFoto9x16(ctx, imgs[idx], canvas.width, canvas.height);
      if (alpha > 0 && imgs[idx + 1]) {
        ctx.globalAlpha = alpha;
        desenharFoto9x16(ctx, imgs[idx + 1], canvas.width, canvas.height);
        ctx.globalAlpha = 1;
      }
    };
    desenhar(0);

    const stream = (canvas as any).captureStream(30) as MediaStream;
    let audioCtx: AudioContext | null = null;
    let fonteAudio: AudioBufferSourceNode | null = null;
    if (somVideoFoto) {
      try {
        const resp = await fetch(somVideoFoto);
        if (!resp.ok) throw new Error('audio fetch');
        const buf = await resp.arrayBuffer();
        audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const audioBuf = await audioCtx.decodeAudioData(buf);
        const destino = audioCtx.createMediaStreamDestination();
        const ganho = audioCtx.createGain();
        fonteAudio = audioCtx.createBufferSource();
        fonteAudio.buffer = audioBuf;
        fonteAudio.loop = true; // som curto repete até o tempo escolhido
        fonteAudio.connect(ganho);
        ganho.connect(destino);
        // fade-out de 1s no fim
        const durSeg = Math.min(60, Math.max(1, duracaoVideoFoto));
        ganho.gain.setValueAtTime(1, audioCtx.currentTime + Math.max(0, durSeg - 1));
        ganho.gain.linearRampToValueAtTime(0, audioCtx.currentTime + durSeg);
        destino.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      } catch {
        audioCtx = null;
        fonteAudio = null;
      }
    }

    const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
      .find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || '';
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 5_000_000 } : undefined);
    const pedacos: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size > 0) pedacos.push(e.data); };
    const terminado = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });

    const duracaoMs = Math.min(60, Math.max(1, duracaoVideoFoto)) * 1000;
    recorder.start(250);
    fonteAudio?.start();
    const inicio = performance.now();
    await new Promise<void>((resolve) => {
      const tick = () => {
        const decorrido = performance.now() - inicio;
        desenhar(decorrido / 1000);
        setProgressoVideoFoto(Math.min(100, Math.round((decorrido / duracaoMs) * 100)));
        if (decorrido >= duracaoMs) resolve();
        else requestAnimationFrame(tick);
      };
      tick();
    });
    try { fonteAudio?.stop(); } catch {}
    recorder.stop();
    await terminado;
    if (audioCtx) audioCtx.close().catch(() => {});

    const blob = new Blob(pedacos, { type: mime || 'video/webm' });
    setVideoFotoExt(ext as 'mp4' | 'webm');
    baixarVideoFotoProntoLocal(blob, ext);
    setProgressoVideoFoto(100);
    dispararHumor('festa', somVideoFoto && fonteAudio ? 'Vídeo montado com som! 🎬🎵' : 'Vídeo montado! 🎬', 4000);
  } catch (err: any) {
    setErroVideoFoto(err?.message || 'Não consegui montar o vídeo neste navegador.');
    dispararHumor('triste', 'Ops… não consegui montar o vídeo 😢', 4000);
  } finally {
    setConstruindoVideo(false);
  }
};

// Camada 2: ffmpeg.wasm (mesma logica do App, deps explicitas).
export const construirVideoFotoFfmpeg = async (deps: { podeMontar: boolean; fotosPublicacao: string[]; duracaoVideoFoto: number; somVideoFoto: string; tierAparelho: 'fraco' | 'medio' | 'forte'; setConstruindoVideo: (v: boolean) => void; setErroVideoFoto: (v: string | null) => void; setVideoFotoUrl: (v: string | null) => void; setProgressoVideoFoto: (v: number) => void; setVideoFotoExt: (v: 'mp4' | 'webm') => void; dispararHumor: (...args: any[]) => void; baixarVideoFotoProntoLocal: (blob: Blob, ext: string) => void }): Promise<boolean> => {
  const { fotosPublicacao, duracaoVideoFoto, somVideoFoto, tierAparelho, setConstruindoVideo, setErroVideoFoto, setVideoFotoUrl, setProgressoVideoFoto, setVideoFotoExt, dispararHumor, baixarVideoFotoProntoLocal } = deps;
  if (!deps.podeMontar) return false;
  setConstruindoVideo(true);
  setErroVideoFoto(null);
  setVideoFotoUrl(null);
  setProgressoVideoFoto(0);
  dispararHumor('pensando', 'Montando seu vídeo das fotos… 🎬');
  try {
    const fotos = await Promise.all(fotosPublicacao.map(async (src) => {
      const r = await fetch(src);
      if (!r.ok) throw new Error('foto');
      return r.blob();
    }));
    let audio: Blob | null = null;
    if (somVideoFoto) {
      const r = await fetch(somVideoFoto);
      if (!r.ok) throw new Error('audio'); // nunca mudo fingindo musica
      audio = await r.blob();
    }
    const { montarFotoFfmpeg } = await import('./montarFotoFfmpeg');
    const blob = await montarFotoFfmpeg({
      fotos,
      audio,
      duracaoSeg: Math.max(1, Math.min(60, duracaoVideoFoto)),
      largura: tierAparelho === 'fraco' ? 540 : 720,
      altura: tierAparelho === 'fraco' ? 960 : 1280,
      fps: tierAparelho === 'fraco' ? 15 : tierAparelho === 'medio' ? 24 : 30,
      aoProgresso: (pct, etapa) => {
        if (etapa === 'baixando-motor') dispararHumor('pensando', 'Baixando o motor de montagem (só na primeira vez)… 🎬');
        else setProgressoVideoFoto(pct);
      },
    });
    setVideoFotoExt('mp4');
    baixarVideoFotoProntoLocal(blob, 'mp4');
    setProgressoVideoFoto(100);
    dispararHumor('festa', audio ? 'Vídeo montado com som! 🎬🎵' : 'Vídeo montado! 🎬', 4000);
    return true;
  } catch {
    return false;
  } finally {
    setConstruindoVideo(false);
  }
};

// Caminho principal WebCodecs + Mediabunny (mesma logica do App, deps explicitas).
export const construirVideoFoto = async (deps: { podeMontar: boolean; fotosPublicacao: string[]; duracaoVideoFoto: number; somVideoFoto: string; tierAparelho: 'fraco' | 'medio' | 'forte'; setConstruindoVideo: (v: boolean) => void; setErroVideoFoto: (v: string | null) => void; setVideoFotoUrl: (v: string | null) => void; setProgressoVideoFoto: (v: number) => void; setVideoFotoExt: (v: 'mp4' | 'webm') => void; dispararHumor: (...args: any[]) => void; baixarVideoFotoProntoLocal: (blob: Blob, ext: string) => void; construirVideoFotoFfmpeg: () => Promise<boolean>; construirVideoFotoMediaRecorder: () => Promise<void> }) => {
  const { fotosPublicacao, duracaoVideoFoto, somVideoFoto, tierAparelho, setConstruindoVideo, setErroVideoFoto, setVideoFotoUrl, setProgressoVideoFoto, setVideoFotoExt, dispararHumor, baixarVideoFotoProntoLocal, construirVideoFotoFfmpeg, construirVideoFotoMediaRecorder } = deps;
  if (!deps.podeMontar) return;
  const W = window as any;
  if (!W.VideoEncoder || !W.VideoFrame) {
    if (!(await construirVideoFotoFfmpeg())) await construirVideoFotoMediaRecorder();
    return;
  }
  setConstruindoVideo(true);
  setErroVideoFoto(null);
  setVideoFotoUrl(null);
  setProgressoVideoFoto(0);
  dispararHumor('pensando', 'Montando seu vídeo das fotos… 🎬');
  try {
    // Todas as fotos via proxy do site (sem CORS), como ImageBitmap
    const bitmaps = await Promise.all(fotosPublicacao.map(async (src) => {
      const r = await fetch(src);
      if (!r.ok) throw new Error('Não consegui carregar uma foto pra montar o vídeo.');
      return createImageBitmap(await r.blob());
    }));

    // Som escolhido (enviado pela pessoa ou música da publicação),
    // decodificado pra cortar/repetir/fade
    let audioBuf: AudioBuffer | null = null;
    if (somVideoFoto) {
      try {
        const resp = await fetch(somVideoFoto);
        if (resp.ok) {
          const actx = new (window.AudioContext || (window as any).webkitAudioContext)();
          audioBuf = await actx.decodeAudioData(await resp.arrayBuffer());
          actx.close().catch(() => {});
        }
      } catch { audioBuf = null; }
    }

    const duracaoSeg = Math.max(1, Math.min(60, duracaoVideoFoto)); // som curto repete em loop

    // 9:16, fundo desfocado + foto inteira no meio; cai pra 540x960 se preciso
    const desenharQuadro = (largura: number, altura: number, bitmap: ImageBitmap) => {
      const canvas = document.createElement('canvas');
      canvas.width = largura;
      canvas.height = altura;
      desenharFoto9x16(canvas.getContext('2d')!, bitmap, largura, altura);
      return canvas;
    };

    const fpsTier = tierAparelho === 'fraco' ? 15 : tierAparelho === 'medio' ? 24 : 30;
    const tamanhos = tierAparelho === 'fraco' ? [[540, 960], [360, 640]] as const : [[720, 1280], [540, 960]] as const;
    let largura: number = tamanhos[0][0];
    let altura: number = tamanhos[0][1];
    let configVideo: any = null;
    for (const [w, h] of tamanhos) {
      for (const codec of ['avc1.640028', 'avc1.4D4028', 'avc1.42001f']) {
        const cfg = { codec, width: w, height: h, bitrate: w >= 720 ? 4_000_000 : 2_000_000, framerate: fpsTier };
        try {
          const suporte = await W.VideoEncoder.isConfigSupported(cfg);
          if (suporte?.supported) { largura = w; altura = h; configVideo = cfg; break; }
        } catch {}
      }
      if (configVideo) break;
    }
    if (!configVideo) throw new Error('sem-webcodecs');

    // AAC nativo falta em alguns navegadores (Firefox): registra o
    // encoder AAC extra (WASM pequeno, so no clique) antes de desistir.
    const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, canEncodeAudio } = await import('mediabunny');
    if (audioBuf && !(await canEncodeAudio('aac').catch(() => false))) {
      const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
      registerAacEncoder();
      if (!(await canEncodeAudio('aac').catch(() => false))) audioBuf = null;
    }
    // Som escolhido mas nao decodificou/AAC indisponivel: nunca
    // entregar mudo fingindo que tem musica. Proxima camada tenta.
    if (somVideoFoto && !audioBuf) throw new Error('audio-sem-suporte');
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new BufferTarget(),
    });
    const canvas = document.createElement('canvas');
    canvas.width = largura;
    canvas.height = altura;
    const ctxQuadro = canvas.getContext('2d')!;
    const videoSource = new CanvasSource(canvas, {
      codec: 'avc',
      bitrate: largura >= 720 ? 4_000_000 : 2_000_000,
      keyFrameInterval: 2,
    });
    output.addVideoTrack(videoSource, { frameRate: fpsTier });
    let audioSource: any = null;
    if (audioBuf) {
      audioSource = new AudioBufferSource({ codec: 'aac', bitrate: 128_000 });
      output.addAudioTrack(audioSource);
    }
    await output.start();
    const quadros = bitmaps.map((b) => desenharQuadro(largura, altura, b));
    const fps = fpsTier;
    const totalFrames = Math.round(duracaoSeg * fps);
    for (let i = 0; i < totalFrames; i++) {
      const { idx, alpha } = quadroSequencia(i / fps, duracaoSeg, quadros.length);
      ctxQuadro.globalAlpha = 1;
      ctxQuadro.drawImage(quadros[idx], 0, 0);
      if (alpha > 0 && quadros[idx + 1]) {
        ctxQuadro.globalAlpha = alpha;
        ctxQuadro.drawImage(quadros[idx + 1], 0, 0);
        ctxQuadro.globalAlpha = 1;
      }
      await videoSource.add(i / fps, 1 / fps);
      if (i % 15 === 0) setProgressoVideoFoto(Math.round((i / totalFrames) * (audioBuf ? 80 : 95)));
    }
    if (audioBuf && audioSource) {
      // Audio cortado/loop/fade na duracao exata do video
      const canais = Math.min(2, audioBuf.numberOfChannels);
      const totalAmostras = Math.floor(duracaoSeg * audioBuf.sampleRate);
      const fadeAmostras = Math.min(audioBuf.sampleRate, totalAmostras);
      const actx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const cortado = actx.createBuffer(canais, totalAmostras, audioBuf.sampleRate);
      for (let c = 0; c < canais; c++) {
        const origem = audioBuf.getChannelData(c);
        const destino = cortado.getChannelData(c);
        for (let i = 0; i < totalAmostras; i++) {
          const ganho = i > totalAmostras - fadeAmostras ? (totalAmostras - i) / fadeAmostras : 1;
          destino[i] = origem[i % audioBuf.length] * ganho;
        }
      }
      actx.close().catch(() => {});
      await audioSource.add(cortado);
    }
    await output.finalize();
    const blob = new Blob([(output.target as any).buffer], { type: 'video/mp4' });
    setVideoFotoExt('mp4');
    baixarVideoFotoProntoLocal(blob, 'mp4');
    setProgressoVideoFoto(100);
    dispararHumor('festa', audioBuf ? 'Vídeo montado com som! 🎬🎵' : 'Vídeo montado! 🎬', 4000);
  } catch (err: any) {
    // Fallback honesto em camadas: ffmpeg.wasm, depois MediaRecorder
    setConstruindoVideo(false);
    if (!(await construirVideoFotoFfmpeg())) await construirVideoFotoMediaRecorder();
    return;
  } finally {
    setConstruindoVideo(false);
  }
};

// Foto em qualidade maxima (mesma logica do App, deps explicitas).
export const baixarFotoMaxima = async (deps: { pode: boolean; fotoAtual: string; titulo: string | undefined; setFotoMaximaPct: (v: number) => void; cancelarFotoRef: { current: AbortController | null }; dispararHumor: (...args: any[]) => void }) => {
  const { fotoAtual, setFotoMaximaPct, cancelarFotoRef, dispararHumor } = deps;
  if (!media || !fotoAtual || fotoMaximaPct) return;
  const controle = new AbortController();
  cancelarFotoRef.current = controle;
  setFotoMaximaPct(1);
  dispararHumor('pensando', 'Melhorando a foto em qualidade máxima… ✨');
  try {
    const resp = await fetch(fotoAtual, { signal: controle.signal });
    if (!resp.ok) throw new Error('foto não baixou');
    const original = await resp.blob();
    const { melhorarFotoMaxima } = await import('./melhorarFotoMaxima');
    const r = await melhorarFotoMaxima(original, {
      signal: controle.signal,
      onProgress: (pct) => setFotoMaximaPct(Math.min(99, Math.max(1, pct))),
    });
    const url = URL.createObjectURL(r.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(deps.titulo || 'foto').replace(/["\r\n/\\]/g, '_')}-qualidade-maxima.jpg`;
    document.body.appendChild(a); a.click(); a.remove();
    registrarDownloadGlobal();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    dispararHumor('festa', r.modo === 'maxima' ? 'Foto em qualidade máxima baixando! ✨' : 'Foto melhorada baixando! ✨', 4000);
  } catch {
    if (!controle.signal.aborted) { registrarDownloadGlobal(); window.location.href = fotoAtual; } // nunca impedir de baixar
    else dispararHumor('triste', 'Cancelado — a foto original continua aí 😢', 4000);
  } finally { setFotoMaximaPct(0); cancelarFotoRef.current = null; }
};
