export function aguardarTeddyAcordarDe(deps: any, ...args: any[]) {
  const { teddyWakeWaitRef, teddyRef, acordarTeddy } = deps;
    if (teddyRef.current === 'acordado') return Promise.resolve();
    acordarTeddy();
    return teddyWakeWaitRef.current?.promise ?? Promise.resolve();
}
