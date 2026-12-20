// Utilidades compartilhadas dos extratores de plataformas abertas
// (Streamable, Internet Archive e Wikimedia Commons): APIs públicas
// oficiais ou da própria plataforma, sem login, sem cookie e sem
// serviço de terceiros no caminho.

/** Fetcher injetável: os testes trocam por fixture, sem rede. */
export type FetchFn = (
  url: string,
  init?: { headers?: Record<string, string>; redirect?: string; signal?: AbortSignal }
) => Promise<{
  status: number;
  text(): Promise<string>;
  json(): Promise<unknown>;
}>;

export function truncar(texto: string, limite: number): string {
  if (texto.length <= limite) return texto;
  return `${texto.slice(0, limite - 1).trimEnd()}…`;
}

/** Tamanho legível pra tela: arquivo gigante nunca vai sem tamanho. */
export function tamanhoLegivel(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2).replace('.', ',')} GB`;
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1).replace('.', ',')} MB`;
  if (bytes >= 1_000) return `${Math.round(bytes / 1_000)} KB`;
  return `${bytes} B`;
}

/** Host igual ou subdomínio de verdade de algum sufixo permitido. */
export function hostPermitido(url: string, sufixos: string[]): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (u.username || u.password) return false;
    return sufixos.some((s) => u.hostname === s || u.hostname.endsWith(`.${s}`));
  } catch {
    return false;
  }
}

/** Tira parâmetros de rastreio (utm_*) sem tocar no resto da URL. */
export function semRastreio(url: string): string {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) {
      if (k.startsWith('utm_')) u.searchParams.delete(k);
    }
    return u.toString();
  } catch {
    return url;
  }
}
