export function dispararHumorDe(deps: any, ...args: any[]) {
  const { humorBaseRef, teddyRef, humor, setHumor, setBalaoFala, speechIdRef } = deps;
  const novoHumor = args[0];
  const fala = args[1];
  const duracaoMs = args[2];
    const currentId = ++speechIdRef.current;
    setHumor(novoHumor);
    // Teddy dormindo/acordando de madrugada: nada de balão falando por ele
    // antes de acordar (nem timer que apague a fala dele ao acordar).
    if (teddyRef.current !== 'acordado') return;
    if (fala) {
      setBalaoFala(fala);
      if (duracaoMs > 0) {
        setTimeout(() => {
          if (currentId === speechIdRef.current) {
            setHumor(humorBaseRef.current as typeof humor);
            setBalaoFala(null);
          }
        }, duracaoMs);
      }
    } else {
      setBalaoFala(null);
    }
}
