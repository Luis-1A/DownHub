export function teddyAcordouDe(deps: any, ...args: any[]) {
  const { teddyRef, setHumor, setBalaoFala, speechIdRef, resolverEsperaTeddy, setTeddy } = deps;
    resolverEsperaTeddy();
    setTeddy('acordado');
    teddyRef.current = 'acordado';
    const currentId = ++speechIdRef.current;
    setHumor('feliz');
    setBalaoFala('Tá tarde... mas eu faço isso por você. 🥱❤️');
    setTimeout(() => {
      if (currentId === speechIdRef.current) {
        setHumor('normal');
        setBalaoFala(null);
      }
    }, 6500);
}
