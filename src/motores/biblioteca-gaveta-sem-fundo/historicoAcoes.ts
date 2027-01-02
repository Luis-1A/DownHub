export const limparHistoricoTotalDe = (deps: any) => { const {setHistory,setFavoritos,limparBiblioteca,dispararHumor,falarContexto,salvarMemoriaUrso,lerMemoriaUrso,setErroBiblioteca,ContextoFala} = deps;
    if (!window.confirm('Apagar todos os registros do histórico e dos favoritos deste aparelho?')) return;
    setHistory([]);
    setFavoritos([]);
    limparBiblioteca().catch(() => {
      setErroBiblioteca('Não consegui limpar a biblioteca neste navegador.');
    });
    dispararHumor('feliz', 'Histórico limpo!', 2500);
};
