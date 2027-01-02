export const falarContextoDe = (deps: any, contexto: any, duracaoMs: any = 8000) => { const {dispararHumor, salvarMemoriaUrso, lerMemoriaUrso, proximaFala, humor, humorDoContexto} = deps;
    try {
      const { fala, memoria: nova } = proximaFala(lerMemoriaUrso(), contexto);
      salvarMemoriaUrso(nova);
      dispararHumor(humorDoContexto(contexto) as typeof humor, fala, duracaoMs);
    } catch {
      dispararHumor(humorDoContexto(contexto) as typeof humor, undefined, duracaoMs);
    }
};
