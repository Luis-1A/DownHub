export async function baixarVideoDe(deps: any, ...args: any[]) {
  const { ehSlideshowFotos, selectedQuality, remontandoAudio, setRemontandoAudio, baixarMelhorado, url, media, dispararHumor, melhoriaAutomatica, bestVideoUrl, cancelarMelhoriaRef, melhorando } = deps;
  const [e] = args;
    // Melhoria automática: em Automática/Máxima o clique de baixar já
    // melhora sozinho (sem botão separado). Se a melhoria falhar ou a
    // pessoa cancelar, cai pro original rotulado — nunca bloqueia.
    // Qualidade específica escolhida (720p etc.) baixa o original
    // daquela qualidade, sem espera de processamento.
    // Melhoria desligada no menu: pula a melhoria de vídeo e cai no
    // caminho do original abaixo — que, com precisaMuxAudio, remonta
    // com a melhor faixa de áudio. Áudio é sempre o melhor.
    if (melhoriaAutomatica && media && bestVideoUrl && !ehSlideshowFotos(media)
      && (selectedQuality === 'auto' || selectedQuality === 'max')) {
      e.preventDefault();
      if (melhorando) { cancelarMelhoriaRef.current?.abort(); return; }
      void baixarMelhorado();
      return;
    }
    if (!media?.precisaMuxAudio || ehSlideshowFotos(media) || remontandoAudio) {
      dispararHumor('festa', 'Baixando seu vídeo MP4! 🎉', 3500);
      return;
    }
    // Remonta no navegador (vídeo copiado + áudio AAC 128 kbps) em vez
    // de baixar o remux do servidor: lá a faixa separada entra como MP3
    // dentro do MP4, e MP3-em-MP4 trava na galeria do Android (medido
    // 28/12/2026, vt.tiktok.com/ZSt6RfnL5: HEVC 1080x1920 + MP3 128k
    // travando no Galaxy A17, que decodifica HEVC 4K por hardware).
    // Se a remontagem falhar, o fallback abaixo é o remux do servidor.
    e.preventDefault();
    const audioFonte = media.proxyAudioUrl || media.audioUrl || '';
    if (!bestVideoUrl || !audioFonte) return;
    setRemontandoAudio(true);
    dispararHumor('pensando', 'Preparando seu vídeo com o melhor som… 🎧');
    try {
      const { remuxarComAudioMelhor } = await import('./remuxAudio');
      const blob = await remuxarComAudioMelhor(bestVideoUrl, audioFonte);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(media.title || 'video').replace(/["\r\n/\\]/g, '_')}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      dispararHumor('festa', 'Baixando seu vídeo MP4! 🎉', 3500);
    } catch {
      // Fallback honesto: baixa o arquivo direto, nunca bloqueia.
      const a = document.createElement('a');
      a.href = bestVideoUrl;
      a.download = `${(media.title || 'video').replace(/["\r\n/\\]/g, '_')}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      dispararHumor('festa', 'Baixando seu vídeo MP4! 🎉', 3500);
    } finally {
      setRemontandoAudio(false);
    }
}
