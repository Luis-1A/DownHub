// Contador global de downloads (agregado, sem dados pessoais).
//
// registrarDownloadGlobal() avisa o servidor que UM download foi
// disparado. Não envia link, título, plataforma nem identificador —
// o corpo é vazio. É "fire and forget": se falhar, o download segue
// igual. Nunca aguardar esta chamada antes de baixar.

export function registrarDownloadGlobal(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const ok = navigator.sendBeacon('/api/contador', new Blob([], { type: 'text/plain' }));
      if (ok) return;
    }
    void fetch('/api/contador', { method: 'POST', keepalive: true }).catch(() => {});
  } catch {
    // Contador fora do ar não pode atrapalhar ninguém.
  }
}

export interface ResumoContador {
  total: number;
  periodo: number;
  periodoAnterior: number;
  ciclo: number;
  inicio: string;
  fim: string;
}

const CHAVE_ANUNCIO = 'downhub:contador:ultimo-ciclo-anunciado';

/**
 * No primeiro acesso de um ciclo novo de 15 dias, devolve a fala do
 * urso com o total global do ciclo que fechou. Nos outros acessos,
 * devolve null. O único dado guardado no aparelho é o número do
 * último ciclo já anunciado (para não repetir a fala).
 */
export async function falaFechamentoCiclo(): Promise<string | null> {
  try {
    const resp = await fetch('/api/contador', { method: 'GET' });
    if (!resp.ok) return null;
    const dados = (await resp.json()) as Partial<ResumoContador> & { ok?: boolean };
    if (!dados.ok || typeof dados.ciclo !== 'number') return null;

    let ultimoAnunciado: number | null = null;
    try {
      const bruto = localStorage.getItem(CHAVE_ANUNCIO);
      ultimoAnunciado = bruto === null ? null : Number(bruto);
    } catch {}

    try {
      localStorage.setItem(CHAVE_ANUNCIO, String(dados.ciclo));
    } catch {}

    // Primeira visita: só marca o ciclo, sem anunciar número velho.
    if (ultimoAnunciado === null || !Number.isFinite(ultimoAnunciado)) return null;
    if (dados.ciclo <= ultimoAnunciado) return null;

    const anterior = Number(dados.periodoAnterior) || 0;
    const total = Number(dados.total) || 0;
    if (anterior <= 0) return null;
    return `Fechamos 15 dias! 🎉 Foram ${anterior.toLocaleString('pt-BR')} downloads no DownHub nesse período — ${total.toLocaleString('pt-BR')} no total. Obrigado por usar! 🐻💚`;
  } catch {
    return null;
  }
}
