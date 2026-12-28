// Contador global e agregado de downloads do DownHub.
//
// Privacidade por desenho: o banco guarda SOMENTE dois números inteiros
// (total geral e total do ciclo atual de 15 dias). Nenhum link, IP,
// usuário, aparelho, título ou horário individual é lido para gravação
// nem salvo. A requisição POST não tem corpo.
//
// Banco: Redis (Upstash) via REST, provisionado no marketplace da
// Vercel. As variáveis KV_REST_API_URL/KV_REST_API_TOKEN são criadas
// automaticamente ao conectar o banco ao projeto; os nomes
// UPSTASH_REDIS_REST_* também são aceitos. Sem banco configurado, a
// rota responde 503 e o site segue baixando normalmente — o contador
// nunca bloqueia download.

const DIA_MS = 86_400_000;
const CICLO_DIAS = 15;
// Âncora dos ciclos globais de 15 dias (UTC): 28/12/2026.
const ANCORA_MS = Date.UTC(2026, 11, 28);

export function cicloAtual(agoraMs: number): number {
  return Math.floor((agoraMs - ANCORA_MS) / (CICLO_DIAS * DIA_MS));
}

export function janelaDoCiclo(ciclo: number): { inicio: string; fim: string } {
  const inicioMs = ANCORA_MS + ciclo * CICLO_DIAS * DIA_MS;
  return {
    inicio: new Date(inicioMs).toISOString(),
    fim: new Date(inicioMs + CICLO_DIAS * DIA_MS).toISOString(),
  };
}

function configRedis(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

async function redisPipeline(comandos: string[][]): Promise<unknown[]> {
  const cfg = configRedis();
  if (!cfg) throw new Error('contador-sem-banco');
  const resp = await fetch(`${cfg.url}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(comandos),
  });
  if (!resp.ok) throw new Error(`contador-banco-${resp.status}`);
  const dados = (await resp.json()) as Array<{ result?: unknown; error?: string }>;
  if (!Array.isArray(dados) || dados.some((d) => d?.error)) {
    throw new Error('contador-banco-resposta');
  }
  return dados.map((d) => d.result);
}

function numero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const ciclo = cicloAtual(Date.now());
  const chaveTotal = 'downhub:downloads:total';
  const chaveCiclo = `downhub:downloads:ciclo:${ciclo}`;
  const chaveAnterior = `downhub:downloads:ciclo:${ciclo - 1}`;

  try {
    if (req.method === 'POST') {
      // Só aceita chamada da própria origem quando o navegador manda
      // Origin; nada disso é salvo, é só barreira contra abuso bobo.
      const origem = String(req.headers?.origin || '');
      const host = String(req.headers?.host || '');
      if (origem && host) {
        try {
          if (new URL(origem).host !== host) {
            return res.status(403).json({ ok: false });
          }
        } catch {
          return res.status(403).json({ ok: false });
        }
      }
      const [total, periodo] = await redisPipeline([
        ['INCR', chaveTotal],
        ['INCR', chaveCiclo],
      ]);
      return res.status(200).json({
        ok: true,
        total: numero(total),
        periodo: numero(periodo),
        ciclo,
        ...janelaDoCiclo(ciclo),
      });
    }

    if (req.method === 'GET') {
      const [total, periodo, periodoAnterior] = await redisPipeline([
        ['GET', chaveTotal],
        ['GET', chaveCiclo],
        ['GET', chaveAnterior],
      ]);
      return res.status(200).json({
        ok: true,
        total: numero(total),
        periodo: numero(periodo),
        periodoAnterior: numero(periodoAnterior),
        ciclo,
        ...janelaDoCiclo(ciclo),
      });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false });
  } catch {
    // Falha do contador nunca vira erro pro usuário baixar.
    return res.status(503).json({ ok: false, indisponivel: true });
  }
}
