export async function processarLinkDe(deps: any, ...args: any[]) {
  const { setFotoIndice, setVideoFotoUrl, setErroVideoFoto, setProgressoVideoFoto, playPromiseRef, sugestaoDoUrso, playerContainerRef, registrarErro, url, error, setError, setLoading, media, setMedia, formato, dispararHumor, falarContexto, aguardarTeddyAcordar, isYouTubeUrl, YOUTUBE_DESATIVADO, YOUTUBE_AVISO_URSO, setMostrarAvisoYouTube, salvarNoHistorico, setRecorteConteudo, setAspectRatio, setVideoDims, setCurrentTime, setIsPlaying, videoRef, teddyRef, plataformaUrso, salvarMemoriaUrso, lerMemoriaUrso, registrarDownload, history, urlDownloadPadrao, teddy, amostrasBarrasRef, setFonteSom } = deps;
  const [targetUrl] = args;
    const rawUrl = (targetUrl || url).trim();
    if (!rawUrl) {
      setError('Por favor, cole um link para processar.');
      dispararHumor('confuso', 'Hmm… cadê o link?', 6000);
      return;
    }

    if (!/^https?:\/\//i.test(rawUrl)) {
      setError('Cole um link válido começando com http:// ou https://');
      dispararHumor('confuso', 'Hmm… isso não parece um link', 6000);
      return;
    }

    // YouTube desativado: o urso avisa e o link nem chega ao servidor.
    if (YOUTUBE_DESATIVADO && isYouTubeUrl(rawUrl)) {
      setMostrarAvisoYouTube(true);
      setError(null);
      dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
      return;
    }

    const aguardouTeddy = teddyRef.current !== 'acordado';
    const esperaTeddy = aguardarTeddyAcordar();
    setLoading(true);
    setError(null);
    setMedia(null);
    setVideoDims(null);
    setAspectRatio(null);
    setRecorteConteudo(null);
    amostrasBarrasRef.current = [];
    setFotoIndice(0);
    setVideoFotoUrl(null);
    setErroVideoFoto(null);
    setFonteSom(null); // volta pro automático; áudio enviado continua disponível
    setProgressoVideoFoto(0);
    falarContexto('procurando', 0);

    try {
      const res = await fetch('/api/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: rawUrl, mode: formato === 'mp3' ? 'audio' : 'auto' })
      });

      const text = await res.text();
      let data: any;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error('O servidor respondeu com formato inesperado. Tente novamente.');
      }

      if (!res.ok || !data.success || !data.media) {
        throw new Error(data.error || 'Não foi possível encontrar a mídia para este link. Verifique se a postagem é pública.');
      }

      const item: any = data.media;

      // Vídeo só é entregue depois que a animação de acordar termina.
      await esperaTeddy;

      if (videoRef.current) {
        try {
          if (playPromiseRef.current) {
            playPromiseRef.current
              .then(() => {
                if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
              })
              .catch(() => {});
          } else {
            videoRef.current.pause();
          }
        } catch {}
      }
      setIsPlaying(false);
      setCurrentTime(0);

      setMedia(item);

      // Proporção real quando a fonte informa; senão estima pela
      // plataforma e o metadata do vídeo corrige ao carregar.
      if (item.width && item.height) {
        setVideoDims({ width: item.width, height: item.height });
        setAspectRatio(item.width / item.height);
      } else if (item.platform === 'tiktok' || rawUrl.includes('/reel/') || rawUrl.includes('/shorts/')) {
        setAspectRatio(9 / 16);
      } else {
        setAspectRatio(16 / 9);
      }

      // Add to history
      salvarNoHistorico({
        id: item.id || Date.now().toString(),
        title: item.title,
        platform: item.platform,
        platformLabel: item.platformLabel,
        thumbnail: item.thumbnail,
        url: rawUrl,
        downloadUrl: urlDownloadPadrao(item) || item.proxyImageUrl || item.imageUrl || '',
        timestamp: Date.now(),
        format: item.isPhotoMode ? 'album' : formato === 'mp3' ? 'audio' : 'video', fotos: item.isPhotoMode ? (item.proxyImages?.length ? item.proxyImages : item.images) : undefined, musicaUrl: item.isPhotoMode ? (item.audioUrl || undefined) : undefined
      });

      try {
        // Se esperou o Teddy acordar, a frase dele fica na tela (sem a
        // fala de sucesso atropelar o fim da animação).
        if (aguardouTeddy) throw new Error('teddy-frase');
        const plat = plataformaUrso(item.platformLabel || '');
        let memoria = registrarDownload(lerMemoriaUrso(), plat, formato === 'mp3' ? 'mp3' : 'mp4');
        salvarMemoriaUrso(memoria);
        const sugestao = sugestaoDoUrso(memoria);
        if (sugestao) dispararHumor('feliz', sugestao, 7000);
        else falarContexto((item.images && item.images.length > 1 ? 'sucesso:carrossel' : item.mediaType === 'image' ? 'sucesso:foto' : item.mediaType === 'audio' ? 'sucesso:audio' : 'sucesso:video') as any, 4500);
      } catch (e: any) {
        if (e?.message !== 'teddy-frase') dispararHumor('festa', 'Prontinho! 🎉', 4500);
      }

      // Scroll smoothly to player
      setTimeout(() => {
        playerContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    } catch (err: any) {
      await esperaTeddy; // erro também só aparece depois da animação
      setError(err?.message || 'Falha ao processar o link. Tente outro endereço.');
      try { salvarMemoriaUrso(registrarErro(lerMemoriaUrso())); } catch {}
      falarContexto('erro:naoEntregou', 6000);
    } finally {
      setLoading(false);
    }
}
