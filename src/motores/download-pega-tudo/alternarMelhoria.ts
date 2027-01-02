export const alternarMelhoriaAutomaticaDe = (deps: any) => {
  const { melhoriaAutomatica, setMelhoriaAutomatica, dispararHumor } = deps;
    setMelhoriaAutomatica((v) => {
      const novo = !v;
      try { localStorage.setItem('downhub:melhoria-automatica', novo ? '1' : '0'); } catch {}
      return novo;
    });
};
