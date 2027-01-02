export function acordarTeddyDe(deps: any, ...args: any[]) {
  const { setTeddyWakeId, teddyWakeWaitRef, teddyRef, setBalaoFala, speechIdRef, resolverEsperaTeddy, setTeddy } = deps;
    if (teddyRef.current !== 'dormindo') return false;
    teddyRef.current = 'acordando';
    setTeddy('acordando');
    speechIdRef.current++;
    setBalaoFala(null);
    if (!teddyWakeWaitRef.current) {
      let resolve!: () => void;
      const promise = new Promise<void>((r) => { resolve = r; });
      teddyWakeWaitRef.current = { promise, resolve };
      // Trava de segurança: se a cena não concluir (falha de carga), a
      // entrega nunca fica presa — libera depois da duração da timeline.
      setTimeout(resolverEsperaTeddy, 30000);
    }
    setTeddyWakeId((id) => id + 1); // dispara a timeline dele (11 etapas)
    return true;
}
