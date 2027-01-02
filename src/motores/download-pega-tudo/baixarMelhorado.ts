export async function baixarMelhoradoDe(deps: any, ...args: any[]) {
  const { setPlanoAparelho, registrarDownloadGlobal, url, media, dispararHumor, setMelhorando, setRelatorioMelhoria, bestVideoUrl, modoMelhoria, cancelarMelhoriaRef, melhorando, qualidadesSemMarca, duration, dispararDownloadBlob, lerRelatorioHeader, sondarDimensoes, dimensoesOk, duracaoOk } = deps;
    if (!media || !bestVideoUrl || melhorando) return;
    const controle = new AbortController();
    cancelarMelhoriaRef.current = controle;
    setMelhorando(2);
    setRelatorioMelhoria(null);
    import('./capacidade').then(async ({ planejarDispositivo, formatarEstimativa }) => {
      const planoDisp = await planejarDispositivo(
        { largura: media.width, altura: media.height, duracaoSeg: media.duration, fps: media.fps },
        controle.signal).catch(() => null);
      if (planoDisp && !controle.signal.aborted) {
        setPlanoAparelho({ rotulo: planoDisp.rotulo, estimativa: formatarEstimativa(planoDisp.estimativaVideoSeg) });
      }
    }).catch(() => {});
    dispararHumor('pensando', modoMelhoria === 'desborrado'
      ? 'Analisando desfoque e recuperando foco do vídeo… ✨'
      : 'Melhorando a qualidade do vídeo… ✨');
    const baixarBlob = (blob: Blob, ext: string, sufixo = 'melhorado') =>
      dispararDownloadBlob(blob, media.title || 'video', ext, sufixo);
    try {
      const qs = qualidadesSemMarca(media.qualities)
        .sort((a, b) => (parseInt(String(b.quality).match(/(\d{3,4})/)?.[1] || '0', 10))
          - (parseInt(String(a.quality).match(/(\d{3,4})/)?.[1] || '0', 10))
          || (b.videoBitrateKbps || 0) - (a.videoBitrateKbps || 0));
      const fontePrincipal = qs[0]?.proxyUrl || qs[0]?.url || bestVideoUrl;

      // 0) Núcleo FFmpeg no servidor (diagnostica desfoque real, aplica deblock +
      //    denoise + Lanczos + desborrado multi-escala + CAS e verifica antes/depois).
      const urlDiretaServidor = (qs[0]?.url && /^https?:\/\//i.test(qs[0].url))
        ? qs[0].url
        : (media.directVideoUrl && /^https?:\/\//i.test(media.directVideoUrl) ? media.directVideoUrl : '');
      if (urlDiretaServidor && !controle.signal.aborted) {
        try {
          setMelhorando(15);
          const respSrv = await fetch('/api/enhance', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: urlDiretaServidor,
              mode: modoMelhoria,
              upscale: 'auto',
              filename: `${(media.title || 'video').replace(/["\r\n/\\]/g, '_')}-melhorado.mp4`,
            }),
            signal: controle.signal,
          });
          if (respSrv.ok) {
            setMelhorando(90);
            const stats = lerRelatorioHeader(respSrv);
            const blobSrv = await respSrv.blob();
            const sondaSrv = await sondarDimensoes(blobSrv);
          if (blobSrv.size > 10_000
            && dimensoesOk(sondaSrv, media.width || stats?.larguraAntes || 0, media.height || stats?.alturaAntes || 0)
            && duracaoOk(sondaSrv.dur, media.duration || 0)) {
              if (stats) setRelatorioMelhoria(stats);
              baixarBlob(blobSrv, 'mp4', modoMelhoria === 'desborrado' ? 'desborrado' : 'melhorado');
              const ganhoTxt = stats && typeof stats.ganhoNitidezPct === 'number' && stats.ganhoNitidezPct > 0
                ? ` (nitidez +${stats.ganhoNitidezPct}%)`
                : '';
              dispararHumor('festa', `Vídeo melhorado baixando${ganhoTxt}! ✨`, 5000);
              return;
            }
          }
        } catch {
          if (controle.signal.aborted) {
            // Cancelou a melhoria: entrega o original, sem perda.
            registrarDownloadGlobal();
            dispararHumor('triste', 'Cancelado — baixando o original, sem perda 😢', 5000);
            window.location.href = bestVideoUrl;
            return;
          }
          // Cai pro pipeline local do navegador (WebCodecs / WebGL2)
        }
      }

      const [{ enhanceVideoQuality }, { planejarMelhoria }] = await Promise.all([
        import('./enhanceVideoQuality'), import('./melhorarQualidade')]);
      const planoBase = planejarMelhoria({
        width: media.width,
        height: media.height,
        fps: media.fps,
        videoKbps: media.videoBitrateKbps,
        codec: media.vcodec,
        modo: modoMelhoria,
      });
      const durVideo = media.duration || 0;
      const maiorLadoFonte = Math.max(media.width || 0, media.height || 0);
      const tetoEscala = durVideo > 45
        ? (maiorLadoFonte <= 1024 ? 1.25 : 1)
        : durVideo > 25 ? 1.25 : 1.5;
      const plano = { ...planoBase, escala: Math.min(planoBase.escala, tetoEscala) };
      const opcoes = {
        denoiseStrength: plano.denoise,
        deblockStrength: plano.deblock,
        sharpenStrength: plano.sharpen,
        deblurStrength: plano.deblur,
        debandStrength: plano.deband,
        microContrast: plano.micro,
        upscaleFactor: plano.escala,
        clarityStrength: plano.clarity,
        onProgress: (p: any) => setMelhorando(Math.min(99, Math.max(1, Math.round((p.progress || 0) * 100)))),
        signal: controle.signal,
      };
      const resp = await fetch(fontePrincipal);
      if (!resp.ok) throw new Error('download falhou');
      const original = await resp.blob();

      const alturaSaida = Math.round((media.height || 720) * plano.escala);
      const pisoKbps = Math.max(
        (media.videoBitrateKbps || 0) * 1.15,
        alturaSaida >= 1080 ? 2200 : alturaSaida >= 720 ? 1400 : 900);
      const sondarBlob = (blob: Blob) => new Promise<{dur:number;w:number;h:number}>((resolve) => {
        const v = document.createElement('video');
        const u = URL.createObjectURL(blob);
        let feito = false;
        const fim = (r:{dur:number;w:number;h:number}) => { if (!feito) { feito = true; URL.revokeObjectURL(u); resolve(r); } };
        setTimeout(() => fim({dur:0,w:0,h:0}), 5000);
        v.onloadedmetadata = () => fim({dur:v.duration||0, w:v.videoWidth||0, h:v.videoHeight||0});
        v.onerror = () => fim({dur:0,w:0,h:0});
        v.src = u;
      });
      const sondaFonte = await sondarBlob(original);
      const durFonteReal = sondaFonte.dur > 0 && isFinite(sondaFonte.dur) ? sondaFonte.dur : (media.duration || 0);
      const validarBitrate = async (blob: Blob): Promise<boolean> => {
        const sonda = await sondarBlob(blob);
        if (!sonda.dur || !isFinite(sonda.dur) || sonda.dur <= 0) return false;
        if (!dimensoesOk(sonda, sondaFonte.w || media.width || 0, sondaFonte.h || media.height || 0)) return false;
        if (durFonteReal > 0 && Math.abs(sonda.dur - durFonteReal) > Math.max(1, durFonteReal * 0.05)) return false;
        const kbpsReal = (blob.size * 8) / sonda.dur / 1000;
        return kbpsReal >= pisoKbps;
      };

      // Correção de bug: server.ts sempre cria proxyAudioUrl mesmo em vídeo mudo;
      // só exige trilha de áudio quando hasAudio não for explicitamente false.
      const temAudioReal = media.hasAudio === true
        || (media.hasAudio === undefined && Boolean(media.precisaMuxAudio || media.audioUrl));

      let blobFinal: Blob | null = null;
      let extFinal = 'mp4';

      // 1) WebCodecs frame a frame com desborrado multi-escala
      const hevcLongo = /hvc|hev/i.test(media.vcodec || '') && durVideo > 30;
      if (!hevcLongo) {
        const r1 = await enhanceVideoQuality(original, opcoes).catch(() => null);
        if (r1?.enhanced && await validarBitrate(r1.blob)) {
          blobFinal = r1.blob;
          setRelatorioMelhoria({
            motor: 'navegador',
            modo: modoMelhoria,
            larguraAntes: r1.stats.inputWidth,
            alturaAntes: r1.stats.inputHeight,
            larguraSaida: r1.stats.outputWidth,
            alturaSaida: r1.stats.outputHeight,
            etapas: ['WebCodecs', 'Deblock', 'Lanczos-2', 'Deblur + CAS'],
          });
        }
      }

      // 2) Fallback: player do aparelho + WebGL2 com desborrado
      if (!blobFinal && !controle.signal.aborted) {
        try {
          const { melhorarViaElementoVideo } = await import('./melhorarViaVideo');
          const r2 = await melhorarViaElementoVideo(original, {
            denoise: plano.denoise,
            deblock: plano.deblock,
            sharpen: plano.sharpen,
            deblur: plano.deblur,
            deband: plano.deband,
            micro: plano.micro,
            escala: plano.escala,
            temporal: plano.temporal,
            clarity: plano.clarity,
            fps: media.fps,
            temAudio: temAudioReal,
            audioSeparado: Boolean(media.precisaMuxAudio && (media.proxyAudioUrl || media.audioUrl)),
            onProgress: (pct) => setMelhorando(Math.min(99, Math.max(1, pct))),
            signal: controle.signal,
          });
          if (await validarBitrate(r2.blob)) {
            blobFinal = r2.blob;
            extFinal = r2.ext;
            setRelatorioMelhoria({
              motor: 'navegador',
              modo: modoMelhoria,
              etapas: ['WebGL2', 'Deblock', 'Deblur + CAS'],
            });
          }
        } catch { /* próximo caminho */ }
      }

      // 3) Candidato menor em H.264 ampliado + desborrado
      if (!blobFinal && qs.length > 1 && !controle.signal.aborted) {
        try {
          const menor = qs[qs.length - 1];
          const alturaMenor = parseInt(String(menor.quality).match(/(\d{3,4})/)?.[1] || '0', 10);
          const respMenor = await fetch(menor.proxyUrl || menor.url || '');
          if (respMenor.ok) {
            const fator = media.height && alturaMenor
              ? Math.min(2, Math.max(1, media.height / alturaMenor)) : 1.5;
            const r3 = await enhanceVideoQuality(await respMenor.blob(), { ...opcoes, upscaleFactor: fator });
            if (r3.enhanced && await validarBitrate(r3.blob)) blobFinal = r3.blob;
          }
        } catch { /* original abaixo */ }
      }

      if (!blobFinal) {
        baixarBlob(original, 'mp4', 'original');
        dispararHumor('triste', controle.signal.aborted
          ? 'Cancelado — baixando o original, sem perda 😢'
          : 'Não deu pra melhorar neste navegador — baixando o original, sem melhoria 😢', 5000);
        return;
      }

      if (media.precisaMuxAudio && extFinal === 'mp4') {
        try {
          const audioFonte = media.proxyAudioUrl || media.audioUrl || '';
          if (audioFonte) {
            const { remuxarComAudioMelhor } = await import('./remuxAudio');
            const urlTmp = URL.createObjectURL(blobFinal);
            try {
              const remontado = await Promise.race([
                remuxarComAudioMelhor(urlTmp, audioFonte),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error('remux timeout')), 20000)),
              ]);
              const sondaRemux = await sondarBlob(remontado);
              if (sondaRemux.dur > 0 && durFonteReal > 0
                  && Math.abs(sondaRemux.dur - durFonteReal) <= Math.max(1, durFonteReal * 0.05)
              && dimensoesOk(sondaRemux, sondaFonte.w || media.width || 0, sondaFonte.h || media.height || 0)) {
                blobFinal = remontado;
              }
            }
            finally { URL.revokeObjectURL(urlTmp); }
          }
        } catch { /* fica o áudio embutido do melhorado */ }
      }
      baixarBlob(blobFinal, extFinal);
      dispararHumor('festa', 'Vídeo melhorado baixando! ✨', 4000);
    } catch {
      registrarDownloadGlobal();
      window.location.href = bestVideoUrl;
    } finally { setMelhorando(0); cancelarMelhoriaRef.current = null; }
}
