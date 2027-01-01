// Mesversário do DownHub: todo dia 27 o Teddy usa chapéu de aniversário
// no cenário de festa. A idade conta do vínculo com a Vercel,
// 27/10/2026 ("quando ele ganhou vida", decisão do Luis).
// 27/01/2027 = 3 meses; 27/11/2026 = 1 mês (singular).
// Data sempre em America/Sao_Paulo, independente do fuso do visitante.

const NASCIMENTO = { ano: 2026, mes: 10 }; // 27/10/2026

export interface Mesversario {
  meses: number;
  frase: string;
}

function partesSaoPaulo(d: Date): { ano: number; mes: number; dia: number } {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const get = (t: string) => Number(partes.find((p) => p.type === t)?.value ?? 0);
  return { ano: get('year'), mes: get('month'), dia: get('day') };
}

export function fraseMesversario(meses: number): string {
  return meses === 1
    ? 'Hoje tô completando 1 mês 😁'
    : `Hoje tô completando ${meses} meses 😁`;
}

// Retorna o mesversário se `d` (em São Paulo) for dia 27 e já tiver
// completado pelo menos 1 mês; senão null.
// Teste inofensivo: ?mesversario=2027-01-27 força aquela data (só visual,
// não altera download nem nenhum outro comportamento).
export function mesversarioDe(d: Date = new Date()): Mesversario | null {
  let { ano, mes, dia } = partesSaoPaulo(d);
  try {
    const teste = new URLSearchParams(window.location.search).get('mesversario');
    const m = teste?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      ano = Number(m[1]);
      mes = Number(m[2]);
      dia = Number(m[3]);
    }
  } catch {
    /* sem window (SSR/teste): segue com a data real */
  }
  if (dia !== 27) return null;
  const meses = (ano - NASCIMENTO.ano) * 12 + (mes - NASCIMENTO.mes);
  if (meses < 1) return null;
  return { meses, frase: fraseMesversario(meses) };
}
