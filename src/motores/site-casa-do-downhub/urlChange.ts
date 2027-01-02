export const handleUrlChangeDe = (deps: any, val: any) => {
  const { setUrl, setError, olharParaInput, teddyRef, dispararHumor, acordarTeddy, isYouTubeUrl, setMostrarAvisoYouTube, YOUTUBE_AVISO_URSO, detectarRede, falarContexto, plataformaUrso, ContextoFala } = deps;
    setUrl(val);
    setError(null);
    olharParaInput();

    const clean = val.trim();
    if (!clean) {
      if (teddyRef.current === 'acordado') dispararHumor('feliz', 'Oi! Cole um link aqui 👇', 10000);
      return;
    }
    if (/^https?:\/\//i.test(clean)) acordarTeddy(); // acorda e baixa junto, sem travar
    // O urso avisa na hora: YouTube fora do ar, sem nem tentar baixar.
    if (isYouTubeUrl(clean)) {
      setMostrarAvisoYouTube(true);
      dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
    } else setMostrarAvisoYouTube(false);
    const rede = detectarRede(clean);
    if (rede) {
      falarContexto(`plataformaDetectada:${plataformaUrso(rede)}` as ContextoFala, 8000);
    } else if (/^https?:\/\/[^\s/]+\.[^\s/]+\/\S+/.test(clean)) {
      // Só com link completo (com caminho): durante a digitação a URL
      // parcial não faz o urso falar genérico antes da plataforma casar.
      dispararHumor('atento', 'Esse site eu posso tentar!', 8000);
    }
};
