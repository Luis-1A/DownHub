export const copiarLinkDiretoDe = async (deps: any) => { const {media, setCopied, bestVideoUrl, bestAudioUrl, url, dispararHumor, setError, copied, setLinkCopiado} = deps;
    const alvo = bestVideoUrl || bestAudioUrl;
    if (!alvo) return;
    const absoluto = alvo.startsWith('http') ? alvo : `${window.location.origin}${alvo}`;
    try {
      await navigator.clipboard.writeText(absoluto);
      setLinkCopiado(true);
      setTimeout(() => setLinkCopiado(false), 2500);
      dispararHumor('feliz', 'Link direto copiado! 📋', 2500);
    } catch {
      setError('Não foi possível copiar o link. Copie manualmente da barra de endereços do download.');
    }
};
