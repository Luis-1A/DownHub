// Download que dispara de verdade, inclusive no Chrome Android.
//
// Regras:
// - Nome de arquivo seguro e curto: título de post vem com : * ? < > |,
//   quebra de linha, ponto no fim e às vezes 300+ caracteres — o
//   Android/Windows recusa ou corta o nome e o sufixo (-original,
//   -melhorado, _2) some junto. Aqui o sufixo é preservado.
// - Blob: âncora fica no documento alguns segundos e a URL só é
//   revogada depois de 2 min. Remover/revogar no mesmo instante do
//   clique cancela o download em parte dos Chrome Android.
// - URL de outra origem: o atributo download é ignorado pelo
//   navegador (abre o player/foto na aba, sem baixar e sem nome).
//   Então baixa via fetch -> blob -> clique. Se o fetch falhar
//   (CORS/rede), abre em aba nova — nunca navega a página atual
//   pra fora do DownHub (window.location perdia o resultado).

const ILEGAIS = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;

export function nomeArquivoSeguro(
  titulo: string | undefined | null,
  ext: string,
  sufixo = '',
  padrao = 'arquivo',
): string {
  const extensao = ext.replace(/^\./, '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  let base = (titulo || '')
    .replace(ILEGAIS, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '');
  // Título que já termina com a mesma extensão não duplica (.mp4.mp4).
  base = base.replace(new RegExp(`\\.${extensao}$`, 'i'), '').replace(/[. ]+$/, '');
  if (!base) base = padrao;
  const rabo = `${sufixo ? `-${sufixo}` : ''}.${extensao}`;
  // Teto de 120 caracteres no nome inteiro, cortando só a base:
  // sufixo e extensão sempre sobrevivem.
  const tetoBase = Math.max(8, 120 - rabo.length);
  if (base.length > tetoBase) base = base.slice(0, tetoBase).replace(/[. ]+$/, '');
  return `${base}${rabo}`;
}

/** Extensão honesta a partir do tipo do blob ou da URL (sem query). */
export function extensaoDe(tipoOuUrl: string | undefined | null, padrao: string): string {
  const v = (tipoOuUrl || '').toLowerCase();
  const porTipo: Record<string, string> = {
    'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
    'video/x-matroska': 'mkv', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg',
    'audio/opus': 'opus', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
    'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg',
  };
  for (const [tipo, ext] of Object.entries(porTipo)) {
    if (v.startsWith(tipo)) return ext;
  }
  const caminho = v.split(/[?#]/)[0];
  const m = caminho.match(/\.(mp4|webm|mov|mkv|m4v|3gp|mp3|m4a|aac|ogg|opus|wav|flac|jpg|jpeg|png|webp|gif|avif|heic|heif|svg)$/);
  if (m) return m[1] === 'jpeg' ? 'jpg' : m[1];
  return padrao;
}

/** A URL aponta pra imagem (capa/foto), não pra vídeo? */
export function ehUrlDeImagem(url: string | undefined | null): boolean {
  if (!url) return false;
  const caminho = url.toLowerCase().split(/[?#]/)[0];
  if (/\.(jpg|jpeg|png|webp|gif|avif|heic|heif|svg)$/.test(caminho)) return true;
  // Proxy do próprio site carregando foto: filename=...jpg na query.
  try {
    const u = new URL(url, 'https://downhub.local');
    const nome = (u.searchParams.get('filename') || '').toLowerCase();
    if (/\.(jpg|jpeg|png|webp|gif|avif|svg)$/.test(nome)) return true;
    const alvo = (u.searchParams.get('url') || '').toLowerCase().split(/[?#]/)[0];
    if (/\.(jpg|jpeg|png|webp|gif|avif|heic|heif|svg)$/.test(alvo)) return true;
  } catch { /* URL estranha: não é imagem comprovada */ }
  return false;
}

export function dispararDownloadBlob(blob: Blob, nome: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.dataset.contadorManual = '1'; // quem chama registra o download
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  // Não remover/revogar já: no Chrome Android isso cancela parte
  // dos downloads de blob disparados depois de processamento longo.
  setTimeout(() => a.remove(), 4000);
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

/**
 * Baixa uma URL com nome certo. Mesma origem: âncora direta.
 * Outra origem: fetch -> blob (o atributo download seria ignorado).
 * Falhou tudo: abre em aba nova, sem sair do DownHub.
 */
export async function dispararDownloadUrl(url: string, nome: string): Promise<void> {
  if (!url) return;
  let mesmaOrigem = false;
  try {
    mesmaOrigem = new URL(url, window.location.href).origin === window.location.origin;
  } catch { mesmaOrigem = false; }
  if (mesmaOrigem || url.startsWith('blob:') || url.startsWith('data:')) {
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    a.dataset.contadorManual = '1'; // quem chama registra o download
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 4000);
    return;
  }
  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('download falhou');
    dispararDownloadBlob(await resp.blob(), nome);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
