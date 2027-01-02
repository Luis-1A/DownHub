export const limparHistoricoTotalDe = (deps: any) => { const {setHistory,setFavoritos,limparBiblioteca,dispararHumor,falarContexto,salvarMemoriaUrso,lerMemoriaUrso,setErroBiblioteca,ContextoFala} = deps;
    if (!window.confirm('Apagar todos os registros do histórico e dos favoritos deste aparelho?')) return;
    setHistory([]);
    setFavoritos([]);
    limparBiblioteca().catch(() => {
      setErroBiblioteca('Não consegui limpar a biblioteca neste navegador.');
    });
    dispararHumor('feliz', 'Histórico limpo!', 2500);
};
export const removerDoHistoricoDe = (deps: any, item: any) => { const {setHistory, setFavoritos, removerRegistro, setErroBiblioteca} = deps;
    setHistory((prev) => prev.filter((h) => h.id !== item.id));
    setFavoritos((prev) => prev.filter((f) => f.id !== item.id));
    removerRegistro(item.id).catch(() => {
      setErroBiblioteca('Não consegui remover este registro do armazenamento.');
    });
};
export const salvarNoHistoricoDe =  (deps: any, item: any) => { const {setHistory, salvarRegistro, setErroBiblioteca, history, mesclarHistorico, dispararHumor} = deps;
    setHistory((prev) => {
      const anterior = prev.find((h) => h.url === item.url || (item.id && h.platform === item.platform && h.id === item.id));
      const completo = anterior ? { ...anterior, title: item.title || anterior.title, downloadUrl: item.downloadUrl || anterior.downloadUrl, thumbnail: item.thumbnail || anterior.thumbnail, format: item.format === 'album' ? 'album' : anterior.format, fotos: item.fotos?.length ? item.fotos : anterior.fotos, musicaUrl: item.musicaUrl || anterior.musicaUrl } : item; if (anterior) setTimeout(() => dispararHumor('atento', 'Esse já está no seu histórico 🐻', 3500), 600);
      const updated = anterior ? prev.map((h) => (h.id === anterior.id ? completo : h)) : mesclarHistorico(prev, completo, Number.MAX_SAFE_INTEGER);
      salvarRegistro(completo).catch(() => {
        setErroBiblioteca('Não consegui salvar este link na biblioteca (armazenamento cheio ou indisponível). O download não foi afetado.');
      });
      return updated;
    });
};
