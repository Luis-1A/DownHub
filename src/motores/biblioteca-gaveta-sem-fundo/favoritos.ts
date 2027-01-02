export const ehFavoritoDe = (favoritos: { url: string }[], url: string) => favoritos.some((f) => f.url === url);
export const alternarFavoritoDe = (deps: any, item: any) => {
  const { ehFavorito, setFavoritos, setHistory, salvarRegistro, setErroBiblioteca, salvarMemoriaUrso, registrarFavorito, lerMemoriaUrso, falarContexto, dispararHumor } = deps;
    const vaiFavoritar = !ehFavorito(item.url);
    const atualizado = { ...item, favorito: vaiFavoritar };
    setFavoritos((prev) =>
      vaiFavoritar
        ? [atualizado, ...prev.filter((f) => f.url !== item.url)]
        : prev.filter((f) => f.url !== item.url)
    );
    setHistory((prev) => {
      const existe = prev.some((h) => h.url === item.url);
      const lista = existe
        ? prev.map((h) => (h.url === item.url ? { ...h, favorito: vaiFavoritar } : h))
        : [atualizado, ...prev];
      const gravado = lista.find((h) => h.url === item.url) || atualizado;
      salvarRegistro(gravado).catch(() => {
        setErroBiblioteca('Não consegui salvar o favorito (armazenamento cheio ou indisponível).');
      });
      return lista;
    });
    if (vaiFavoritar) {
      try { salvarMemoriaUrso(registrarFavorito(lerMemoriaUrso())); } catch {}
      falarContexto('favorito', 3500);
    } else {
      dispararHumor('normal', 'Tirei dos favoritos!', 2000);
    }
};


export function favoritoDaMidiaDe(deps: any, ...args: any[]) {
  const { formato, urlDownloadPadrao } = deps;
  const [m] = args;
  return {
    id: m.id || Date.now().toString(),
    title: m.title,
    platform: m.platform,
    platformLabel: m.platformLabel,
    thumbnail: m.thumbnail,
    url: m.sourceUrl,
    downloadUrl: urlDownloadPadrao(m),
    timestamp: Date.now(),
    format: m.isPhotoMode ? 'album' : formato === 'mp3' ? 'audio' : 'video', fotos: m.isPhotoMode ? (m.proxyImages?.length ? m.proxyImages : m.images) : undefined, musicaUrl: m.isPhotoMode ? (m.audioUrl || undefined) : undefined
  };
}
