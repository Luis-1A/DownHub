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
