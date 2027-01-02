export const handleUrsoClickDe =  (deps: any) => { const {dispararHumor, falarContexto, acordarTeddy, teddyRef, balaoFala, tapTimesRef, setHumor, setBalaoFala, speechIdRef} = deps;
    if (teddyRef.current === 'dormindo') { acordarTeddy(); return; }
    if (balaoFala) {
      tapTimesRef.current = [];
      speechIdRef.current++; // invalida qualquer fechamento automático pendente
      setBalaoFala(null);
      setHumor('normal');
      return;
    }
    const now = Date.now();
    tapTimesRef.current = tapTimesRef.current.filter((t) => now - t < 2500).concat(now);
    // Sem fechamento automático (duracaoMs 0): o balão aberto pelo toque no
    // urso só some ao tocar no urso ou no balão. Com o auto-close de 3s, o
    // segundo toque podia cair depois do fechamento automático e reabrir o
    // balão em vez de fechá-lo — foi o que o reteste viu (abre, não fecha).
    if (tapTimesRef.current.length >= 5) {
      tapTimesRef.current = [];
      dispararHumor('tonto', 'Tô tonto… 😵', 0);
    } else {
      dispararHumor('cocegas', 'Hihi! Cócegas!', 0);
    }
};
