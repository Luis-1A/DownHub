export function resolverEsperaTeddyDe(deps: any, ...args: any[]) {
  const { teddyWakeWaitRef } = deps;
    teddyWakeWaitRef.current?.resolve();
    teddyWakeWaitRef.current = null;
}
