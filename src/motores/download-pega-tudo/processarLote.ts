export async function processarLoteDe(deps: any, ...args: any[]) {
  const { loteTexto, setError, YOUTUBE_DESATIVADO, isYouTubeUrl, setMostrarAvisoYouTube, dispararHumor, YOUTUBE_AVISO_URSO, setLoteCarregando, setLoteResultados, aguardarTeddyAcordar, urlDownloadPadrao } = deps;
    const linhas = loteTexto.split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(0, 15);
    if (linhas.length === 0) {
      setError('Cole um ou mais links, um por linha, para baixar em lote.');
      return;
    }
    const doYouTube = linhas.filter((l) => YOUTUBE_DESATIVADO && isYouTubeUrl(l));
    if (doYouTube.length > 0) {
      setMostrarAvisoYouTube(true);
      dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
    }
    setLoteCarregando(true);
    setLoteResultados([]);
    const esperaTeddyLote = aguardarTeddyAcordar();
    try {
      const res = await fetch('/api/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: linhas })
      });
      const data = await res.json();
      const itens = (data.items || []).map((it: any) => ({
        url: it.url,
        ok: Boolean(it.success && it.media),
        titulo: it.media?.title,
        plataforma: it.media?.platformLabel,
        downloadUrl: it.media ? urlDownloadPadrao(it.media) : undefined,
        erro:
          it.url && YOUTUBE_DESATIVADO && isYouTubeUrl(it.url)
            ? 'YouTube desativado no momento 🐻'
            : it.error || 'Falha ao processar link'
      }));
      await esperaTeddyLote; // entrega só depois que o Teddy acorda
      setLoteResultados(itens);
      const okCount = itens.filter((i: any) => i.ok).length;
      dispararHumor(okCount > 0 ? 'festa' : 'triste', okCount > 0 ? `Prontinho! ${okCount} de ${itens.length} link(s) resolvido(s)! 🎉` : 'Ops… nenhum link do lote deu certo 😢', 4500);
    } catch {
      await esperaTeddyLote;
      setError('Falha ao processar o lote. Tente novamente.');
    } finally {
      setLoteCarregando(false);
    }
}
