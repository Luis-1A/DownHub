export const handleColarDe = async (deps: any) => {
  const { setUrl, olharParaInput, dispararHumor, setError, acordarTeddy, setCopied, isYouTubeUrl, setMostrarAvisoYouTube, YOUTUBE_AVISO_URSO, detectarRede, falarContexto, plataformaUrso, ContextoFala } = deps;
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        const clean = text.trim();
        setUrl(clean);
        setError(null);
        olharParaInput();
        if (/^https?:\/\//i.test(clean)) acordarTeddy();
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);

        if (isYouTubeUrl(clean)) {
          setMostrarAvisoYouTube(true);
          dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
        } else setMostrarAvisoYouTube(false);
        const rede = detectarRede(clean);
        if (rede) {
          falarContexto(`plataformaDetectada:${plataformaUrso(rede)}` as ContextoFala, 8000);
        } else {
          falarContexto('colouLink', 8000);
        }
      }
    } catch {
      setError('Não foi possível acessar a área de transferência. Cole o link manualmente no campo.');
      dispararHumor('confuso', 'Toque no campo e cole o link', 6000);
    }
};
