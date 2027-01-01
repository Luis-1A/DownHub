// Biblioteca pessoal de links do DownHub.
// Guarda SOMENTE link original e metadados (nunca o arquivo de vídeo/áudio),
// no IndexedDB do próprio aparelho, sem limite artificial de registros.
// O limite real é o armazenamento que o navegador concede ao site.

export interface RegistroBiblioteca {
  id: string;
  title: string;
  platform: string;
  platformLabel: string;
  thumbnail?: string;
  url: string;
  downloadUrl: string;
  timestamp: number;
  format: 'video' | 'audio' | 'album'; fotos?: string[]; musicaUrl?: string;
  favorito?: boolean;
}

const DB_NOME = 'downhub-biblioteca';
const DB_VERSAO = 1;
const LOJA = 'registros';
const CHAVE_MIGRADO = 'downhub:biblioteca-migrada';

function abrirDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador'));
      return;
    }
    try { navigator.storage?.persist?.().catch(() => {}); } catch {} const req = indexedDB.open(DB_NOME, DB_VERSAO);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LOJA)) {
        const loja = db.createObjectStore(LOJA, { keyPath: 'id' });
        loja.createIndex('timestamp', 'timestamp');
        loja.createIndex('url', 'url');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Falha ao abrir o IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB bloqueado por outra aba'));
  });
}

function transacao<T>(
  db: IDBDatabase,
  modo: IDBTransactionMode,
  operacao: (loja: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(LOJA, modo);
    const req = operacao(tx.objectStore(LOJA));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Falha na operação da biblioteca'));
    tx.onerror = () => reject(tx.error || new Error('Falha na transação da biblioteca'));
  });
}

const ordenar = (lista: RegistroBiblioteca[]) =>
  [...lista].sort((a, b) => b.timestamp - a.timestamp);

function normalizar(bruto: any): RegistroBiblioteca | null {
  if (!bruto || typeof bruto.url !== 'string' || !bruto.url) return null;
  return {
    id: String(bruto.id || bruto.url),
    title: String(bruto.title || 'Sem título'),
    platform: String(bruto.platform || ''),
    platformLabel: String(bruto.platformLabel || bruto.platform || 'Link'),
    thumbnail: typeof bruto.thumbnail === 'string' ? bruto.thumbnail : undefined,
    url: bruto.url,
    downloadUrl: String(bruto.downloadUrl || ''),
    timestamp: Number(bruto.timestamp) || Date.now(),
    format: bruto.format === 'audio' || bruto.format === 'album' ? bruto.format : 'video', fotos: Array.isArray(bruto.fotos) ? bruto.fotos.filter((f: any) => typeof f === 'string' && f) : undefined, musicaUrl: typeof bruto.musicaUrl === 'string' && bruto.musicaUrl ? bruto.musicaUrl : undefined,
    favorito: !!bruto.favorito,
  };
}

/** Lê os registros antigos do localStorage (histórico + favoritos). */
function lerLegado(): RegistroBiblioteca[] {
  const porUrl = new Map<string, RegistroBiblioteca>();
  try {
    const hist = JSON.parse(localStorage.getItem('downhub:history') || '[]');
    if (Array.isArray(hist)) {
      for (const bruto of hist) {
        const item = normalizar(bruto);
        if (item && !porUrl.has(item.url)) porUrl.set(item.url, item);
      }
    }
  } catch {}
  try {
    const favs = JSON.parse(localStorage.getItem('downhub:favorites') || '[]');
    if (Array.isArray(favs)) {
      for (const bruto of favs) {
        const item = normalizar(bruto);
        if (!item) continue;
        const existente = porUrl.get(item.url);
        if (existente) existente.favorito = true;
        else porUrl.set(item.url, { ...item, favorito: true });
      }
    }
  } catch {}
  return ordenar([...porUrl.values()]);
}

export interface ResultadoCarga {
  registros: RegistroBiblioteca[];
  /** true quando o IndexedDB falhou e estamos só com a leitura antiga. */
  somenteLeitura: boolean;
  erro?: string;
}

/**
 * Carrega a biblioteca. Na primeira vez, migra o histórico/favoritos do
 * localStorage para o IndexedDB sem duplicar e sem apagar a origem em
 * caso de falha (a migração só é marcada depois de gravar tudo).
 */
export async function carregarBiblioteca(): Promise<ResultadoCarga> {
  let db: IDBDatabase;
  try {
    db = await abrirDb();
  } catch (e: any) {
    return { registros: lerLegado(), somenteLeitura: true, erro: String(e?.message || e) };
  }
  try {
    const existentes = (await transacao<any[]>(db, 'readonly', (loja) => loja.getAll()))
      .map(normalizar)
      .filter(Boolean) as RegistroBiblioteca[];

    let migrado = false;
    try { migrado = localStorage.getItem(CHAVE_MIGRADO) === '1'; } catch {}

    const legadoInicial = lerLegado();
    if (!migrado || (existentes.length === 0 && legadoInicial.length > 0)) {
      const legado = legadoInicial;
      const urlsExistentes = new Set(existentes.map((r) => r.url));
      const novos = legado.filter((r) => !urlsExistentes.has(r.url));
      // Favorito marcado no legado para item que já está no banco.
      const favLegado = new Set(legado.filter((r) => r.favorito).map((r) => r.url));
      const atualizados = existentes
        .filter((r) => favLegado.has(r.url) && !r.favorito)
        .map((r) => ({ ...r, favorito: true }));
      for (const item of [...novos, ...atualizados]) {
        await transacao(db, 'readwrite', (loja) => loja.put(item));
      }
      try { localStorage.setItem(CHAVE_MIGRADO, '1'); } catch {}
      const mesclado = new Map(existentes.map((r) => [r.url, r]));
      for (const item of [...novos, ...atualizados]) mesclado.set(item.url, item);
      return { registros: ordenar([...mesclado.values()]), somenteLeitura: false };
    }
    return { registros: ordenar(existentes), somenteLeitura: false };
  } catch (e: any) {
    // Falha de leitura/migração: devolve o que houver no legado, sem apagar nada.
    return { registros: lerLegado(), somenteLeitura: true, erro: String(e?.message || e) };
  } finally {
    db.close();
  }
}

/** Grava/atualiza um registro. Lança em quota excedida etc. */
export async function salvarRegistro(item: RegistroBiblioteca): Promise<void> {
  const db = await abrirDb();
  try {
    const registro = normalizar(item) || item; const todos = (await transacao<any[]>(db, 'readonly', (loja) => loja.getAll())).map(normalizar).filter(Boolean) as RegistroBiblioteca[]; const existente = todos.find((r) => r.url === registro.url || (registro.id && r.platform === registro.platform && r.id === registro.id)); const duplicados = todos.filter((r) => r.url === registro.url && existente && r.id !== existente.id); for (const dup of duplicados) await transacao(db, 'readwrite', (loja) => loja.delete(dup.id)); const final = existente ? { ...registro, id: existente.id, favorito: registro.favorito ?? existente.favorito, fotos: registro.fotos?.length ? registro.fotos : existente.fotos, musicaUrl: registro.musicaUrl || existente.musicaUrl, format: registro.format === 'album' ? 'album' : existente.format === 'album' && !registro.fotos?.length ? 'album' : registro.format, timestamp: existente.timestamp } : registro; await transacao(db, 'readwrite', (loja) => loja.put(final));
  } finally {
    db.close();
  }
}

export async function removerRegistro(id: string): Promise<void> {
  const db = await abrirDb();
  try {
    await transacao(db, 'readwrite', (loja) => loja.delete(id));
  } finally {
    db.close();
  }
}

export async function limparBiblioteca(): Promise<void> {
  const db = await abrirDb();
  try {
    await transacao(db, 'readwrite', (loja) => loja.clear());
  } finally {
    db.close();
  }
  // Limpar de verdade: sem isso a migração traria os antigos de volta.
  try {
    localStorage.removeItem('downhub:history');
    localStorage.removeItem('downhub:favorites');
    localStorage.setItem(CHAVE_MIGRADO, '1');
  } catch {}
}
