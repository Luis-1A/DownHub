// Extratores próprios de plataformas novas: Kwai, Telegram público,
// Pinterest e uma rede genérica de Open Graph / JSON-LD.
//
// Regras que valem para todos:
// - Só página pública, sem login, sem cookie de conta e sem serviço de
//   terceiros: um GET com UA de navegador na própria plataforma.
// - Parser puro separado do fetcher: o parser recebe o HTML e devolve
//   ExtractedMedia ou null, o que deixa tudo testável com fixture.
// - Fetcher nunca lança: qualquer falha (rede, página estranha, mídia
//   ausente) vira null — ou, quando existe capa/foto, um resultado de
//   imagem. Nunca bloquear o download: nem que seja só a capa.
// - URL de mídia só sai daqui se o host passar na lista de sufixos de
//   domínio da plataforma (fronteira de domínio de verdade, então
//   "evilkwai.net" e "kwai.net.evil.com" não passam). No genérico, a
//   URL precisa ser pública: sem localhost, IP literal ou rede interna.

import type { ExtractedMedia, MediaQuality } from './extractors.ts';

const UA_NAVEGADOR =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const TIMEOUT_PAGINA_MS = 10000;
const TIMEOUT_MIDIA_MS = 5000;
const LIMITE_HTML_BYTES = 4_000_000;

// ---------------------------------------------------------------------------
// Utilidades de texto / HTML
// ---------------------------------------------------------------------------

export function decodificarEntidades(texto: string): string {
  return texto
    .replace(/&#x([\da-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** Limpa texto vindo de atributo/JSON: entidades, escapes JS e espaços. */
export function limparTexto(valor: unknown): string {
  if (typeof valor !== 'string') return '';
  return decodificarEntidades(valor)
    .replace(/\\u0026/gi, '&')
    .replace(/\\\//g, '/')
    .replace(/\\u([\da-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

function atributosDaTag(tag: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const re = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag)) !== null) {
    attrs.set(m[1].toLowerCase(), decodificarEntidades(m[2] ?? m[3] ?? m[4] ?? ''));
  }
  return attrs;
}

/** Conteúdo de <meta property|name="nome">, em qualquer ordem de atributos. */
export function metaConteudo(html: string, nome: string): string {
  const alvo = nome.toLowerCase();
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs = atributosDaTag(tag);
    if ((attrs.get('property') || attrs.get('name') || '').toLowerCase() === alvo) {
      const conteudo = limparTexto(attrs.get('content') || '');
      if (conteudo) return conteudo;
    }
  }
  return '';
}

function tituloDaPagina(html: string): string {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? limparTexto(m[1].replace(/<[^>]+>/g, ' ')) : '';
}

/** Texto visível de um fragmento HTML, com <br> virando quebra de linha. */
export function textoDeHtml(fragmento: string): string {
  return decodificarEntidades(
    fragmento
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .split('\n')
    .map((linha) => linha.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function truncar(texto: string, limite: number): string {
  if (texto.length <= limite) return texto;
  return `${texto.slice(0, limite - 1).trimEnd()}…`;
}

function hashCurto(texto: string): string {
  let h = 5381;
  for (let i = 0; i < texto.length; i++) h = ((h << 5) + h + texto.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

// ---------------------------------------------------------------------------
// Validação de URL / host
// ---------------------------------------------------------------------------

function hostComSufixo(host: string, sufixo: string): boolean {
  return host === sufixo || host.endsWith(`.${sufixo}`);
}

function analisarUrl(valor: unknown, base?: string): URL | null {
  if (typeof valor !== 'string') return null;
  const limpo = limparTexto(valor);
  if (!limpo) return null;
  try {
    return base ? new URL(limpo, base) : new URL(limpo);
  } catch {
    return null;
  }
}

/**
 * URL de mídia de uma plataforma: HTTPS, sem credencial embutida e host
 * dentro de um dos sufixos conhecidos da plataforma.
 */
export function urlMidiaPlataforma(valor: unknown, sufixos: string[], base?: string): string {
  const u = analisarUrl(valor, base);
  if (!u || u.protocol !== 'https:' || u.username || u.password) return '';
  if (u.port && u.port !== '443') return '';
  const host = u.hostname.toLowerCase();
  return sufixos.some((s) => hostComSufixo(host, s)) ? u.toString() : '';
}

/**
 * URL pública qualquer (rede genérica): http/https, sem credencial, sem
 * localhost/IP literal/sufixo de rede interna.
 */
export function urlPublica(valor: unknown, base?: string): string {
  const u = analisarUrl(valor, base);
  if (!u || (u.protocol !== 'https:' && u.protocol !== 'http:')) return '';
  if (u.username || u.password) return '';
  const host = u.hostname.toLowerCase();
  if (!host.includes('.')) return '';
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return '';
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) return '';
  return u.toString();
}

/** Identidade do arquivo sem a assinatura da query (mesmo arquivo, CDN espelho). */
function identidadeArquivo(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + u.pathname;
  } catch {
    return url;
  }
}

function caminhoArquivo(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

// ---------------------------------------------------------------------------
// Fetch de página pública
// ---------------------------------------------------------------------------

interface PaginaBaixada {
  html: string;
  urlFinal: string;
}

async function baixarPagina(url: string): Promise<PaginaBaixada | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': UA_NAVEGADOR,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_PAGINA_MS)
    });
    if (!res.ok) return null;
    const tipo = (res.headers.get('content-type') || '').toLowerCase();
    if (tipo && !tipo.includes('text/html') && !tipo.includes('text/plain')) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const html = new TextDecoder('utf-8').decode(bytes.slice(0, LIMITE_HTML_BYTES));
    if (!html) return null;
    return { html, urlFinal: res.url || url };
  } catch {
    return null;
  }
}

/** Confere se uma URL de mídia responde (Range de 1 byte, sem baixar o arquivo). */
async function midiaResponde(url: string, sufixos: string[]): Promise<boolean> {
  if (!urlMidiaPlataforma(url, sufixos)) return false;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA_NAVEGADOR, Range: 'bytes=0-0' },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MIDIA_MS)
    });
    return res.status === 200 || res.status === 206;
  } catch {
    return false;
  }
}

function segmentos(u: URL): string[] {
  const partes = u.pathname.split('/');
  if (partes[0] === '') partes.shift();
  if (partes.length > 0 && partes[partes.length - 1] === '') partes.pop();
  return partes;
}

function urlColadaValida(rawUrl: string): URL | null {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password) return null;
    if (u.port && u.port !== '80' && u.port !== '443') return null;
    return u;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Kwai
// ---------------------------------------------------------------------------
//
// A página pública é SSR (Nuxt). O feed vem com vários vídeos lado a lado,
// então o objeto certo é o que tem photo_id_str igual ao id da URL — pegar
// o primeiro MP4 da página baixaria o vídeo do vizinho. Do objeto certo:
// main_mv_urls[0].url (MP4 principal), cover_thumbnail_urls (capa) e as
// representações de transcode_manifest_info (qualidades), quando presentes.
// Título vem do og:title, autor do @user da URL e a capa tem o og:image
// como reserva sempre.
//
// Formato real medido em 20/dez/2026: window.__NUXT__=(function(a,b,...){
// ...})(valores...) com chaves sem aspas e valores repetidos trocados por
// variáveis minificadas (a capa, por exemplo, pode vir como url:p). Por
// isso o parser lê o objeto como texto, casando o photo_id_str, e resolve
// as variáveis pelos argumentos da função — sem executar código da página.
// Se um dia vier JSON de verdade (script application/json), o caminho
// estruturado abaixo também reconhece.

const SUFIXOS_MIDIA_KWAI = [
  'kwai.net',
  'kwai.com',
  'kuaishou.com',
  'kwaicdn.com',
  'gifshow.com',
  'yximgs.com'
];

export interface KwaiUrlInfo {
  id?: string;
  usuario?: string;
  tipo?: 'video' | 'photo';
  curta: boolean;
  codigo?: string;
}

export function parseKwaiUrl(rawUrl: string): KwaiUrlInfo | null {
  const u = urlColadaValida(rawUrl);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  const seg = segmentos(u);

  // Link curto de compartilhamento: o destino só aparece no redirect.
  if ((host === 'k.kwai.com' || host === 'v.kuaishou.com') && seg.length >= 1 && seg[0]) {
    return { curta: true, codigo: seg[0] };
  }
  if (!hostComSufixo(host, 'kwai.com') && !hostComSufixo(host, 'kuaishou.com')) return null;

  // /@user/video/<id> e /@user/photo/<id> (também aceita sem o @user,
  // que é como alguns redirects pousam).
  const comUsuario =
    seg.length === 3 && seg[0].startsWith('@') && /^(video|photo)$/i.test(seg[1]);
  const semUsuario = seg.length === 2 && /^(video|photo)$/i.test(seg[0]);
  if (!comUsuario && !semUsuario) return null;
  const id = comUsuario ? seg[2] : seg[1];
  if (!/^\d{5,25}$/.test(id)) return null;
  let usuario: string | undefined;
  if (comUsuario) {
    try {
      usuario = decodeURIComponent(seg[0].slice(1));
    } catch {
      usuario = seg[0].slice(1);
    }
    if (!/^[\w.-]{1,64}$/.test(usuario)) usuario = undefined;
  }
  return {
    id,
    usuario,
    tipo: (comUsuario ? seg[1] : seg[0]).toLowerCase() as 'video' | 'photo',
    curta: false
  };
}

interface RepresentacaoKwai {
  url: string;
  largura?: number;
  altura?: number;
  rotulo?: string;
  bitrateKbps?: number;
  tamanhoBytes?: number;
}

interface ObjetoKwai {
  urlsPrincipais: string[];
  capas: string[];
  representacoes: RepresentacaoKwai[];
  legenda?: string;
  nomeUsuario?: string;
  kwaiId?: string;
  duracaoSegundos?: number;
  largura?: number;
  altura?: number;
  visualizacoes?: number;
}

function duracaoKwaiSegundos(valor: unknown): number | undefined {
  const n = Number(valor || 0);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  // O campo duration do Kwai vem em milissegundos; acima de 1h "em
  // segundos" não faz sentido pra vídeo curto, então trata como ms.
  return Math.round(n > 3600 ? n / 1000 : n);
}

// --- caminho estruturado (JSON de verdade) ---------------------------------

function resolverDevalue(raiz: unknown[]): unknown {
  // __NUXT_DATA__ (Nuxt 3) serializa com devalue: um array onde cada
  // valor é o índice de outro item do array. Resolve com teto de nós.
  let restantes = 200_000;
  const resolver = (valor: unknown, profundidade: number): unknown => {
    if (profundidade > 30 || restantes-- <= 0) return valor;
    if (typeof valor === 'number' && Number.isInteger(valor) && valor >= 0 && valor < raiz.length) {
      return resolver(raiz[valor], profundidade + 1);
    }
    if (Array.isArray(valor)) return valor.map((v) => resolver(v, profundidade + 1));
    if (valor && typeof valor === 'object') {
      const saida: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
        saida[k] = resolver(v, profundidade + 1);
      }
      return saida;
    }
    return valor;
  };
  return resolver(raiz[0], 0);
}

function raizesJsonDosScripts(html: string): unknown[] {
  const raizes: unknown[] = [];
  const scripts = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
  for (const script of scripts) {
    const abertura = script.match(/^<script\b[^>]*>/i)?.[0] || '';
    const corpo = script
      .slice(abertura.length)
      .replace(/<\/script>$/i, '')
      .trim();
    if (!corpo.startsWith('{') && !corpo.startsWith('[')) continue;
    try {
      const parsed = JSON.parse(corpo);
      const attrs = atributosDaTag(abertura);
      if (attrs.get('id') === '__NUXT_DATA__' && Array.isArray(parsed)) {
        raizes.push(resolverDevalue(parsed));
      } else {
        raizes.push(parsed);
      }
    } catch {
      // Script que não é JSON puro: o caminho de texto cobre o Kwai.
    }
  }
  return raizes;
}

function urlsDeListaKwai(lista: unknown): string[] {
  if (!Array.isArray(lista)) return [];
  const urls: string[] = [];
  for (const item of lista) {
    const bruta = typeof item === 'string' ? item : (item as any)?.url;
    const url = urlMidiaPlataforma(bruta, SUFIXOS_MIDIA_KWAI);
    if (url) urls.push(url);
  }
  return urls;
}

function representacoesDeObjetoKwai(obj: any): RepresentacaoKwai[] {
  const achadas: RepresentacaoKwai[] = [];
  let restantes = 50_000;
  const visitar = (valor: any, dentroDoTranscode: boolean, profundidade: number) => {
    if (profundidade > 20 || restantes-- <= 0 || !valor || typeof valor !== 'object') return;
    if (Array.isArray(valor)) {
      valor.forEach((v) => visitar(v, dentroDoTranscode, profundidade + 1));
      return;
    }
    if (dentroDoTranscode && typeof valor.url === 'string') {
      const url = urlMidiaPlataforma(valor.url, SUFIXOS_MIDIA_KWAI);
      if (url && /\.mp4(\?|$)/i.test(url)) {
        achadas.push({
          url,
          largura: Number(valor.width || 0) || undefined,
          altura: Number(valor.height || 0) || undefined,
          rotulo: limparTexto(valor.qualityLabel || valor.qualityType || '') || undefined,
          bitrateKbps: Number(valor.avgBitrate || valor.maxBitrate || 0) || undefined,
          tamanhoBytes: Number(valor.fileSize || 0) || undefined
        });
      }
    }
    for (const [chave, filho] of Object.entries(valor)) {
      visitar(filho, dentroDoTranscode || chave === 'transcode_manifest_info', profundidade + 1);
    }
  };
  visitar(obj, false, 0);
  return achadas;
}

function objetoKwaiEstruturado(html: string, id: string): ObjetoKwai | null {
  let melhor: any = null;
  let restantes = 300_000;
  const visitar = (valor: any, profundidade: number) => {
    if (profundidade > 25 || restantes-- <= 0 || !valor || typeof valor !== 'object') return;
    if (Array.isArray(valor)) {
      valor.forEach((v) => visitar(v, profundidade + 1));
      return;
    }
    // Casamento estrito pelo photo_id_str, como string, sem substring.
    if (typeof valor.photo_id_str === 'string' && valor.photo_id_str === id) {
      if (!melhor || (!melhor.main_mv_urls && valor.main_mv_urls)) melhor = valor;
    }
    Object.values(valor).forEach((v) => visitar(v, profundidade + 1));
  };
  for (const raiz of raizesJsonDosScripts(html)) visitar(raiz, 0);
  if (!melhor) return null;
  return {
    urlsPrincipais: urlsDeListaKwai(melhor.main_mv_urls),
    capas: urlsDeListaKwai(melhor.cover_thumbnail_urls),
    representacoes: representacoesDeObjetoKwai(melhor),
    legenda: limparTexto(melhor.caption || '') || undefined,
    nomeUsuario: limparTexto(melhor.user_name || '') || undefined,
    kwaiId: limparTexto(melhor.kwai_id || '') || undefined,
    duracaoSegundos: duracaoKwaiSegundos(melhor.duration),
    largura: Number(melhor.width || 0) || undefined,
    altura: Number(melhor.height || 0) || undefined,
    visualizacoes: Number(melhor.view_count || 0) || undefined
  };
}

// --- caminho de texto (Nuxt minificado, o formato real) --------------------

/** Divide por vírgula só no nível de cima, respeitando strings e colchetes. */
function dividirNivelSuperior(texto: string): string[] {
  const partes: string[] = [];
  let profundidade = 0;
  let atual = '';
  let aspas = '';
  let escapado = false;
  for (const ch of texto) {
    if (aspas) {
      atual += ch;
      if (escapado) escapado = false;
      else if (ch === '\\') escapado = true;
      else if (ch === aspas) aspas = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      aspas = ch;
      atual += ch;
      continue;
    }
    if (ch === '[' || ch === '{' || ch === '(') profundidade++;
    else if (ch === ']' || ch === '}' || ch === ')') profundidade--;
    if (ch === ',' && profundidade === 0) {
      partes.push(atual);
      atual = '';
    } else {
      atual += ch;
    }
  }
  if (atual.trim()) partes.push(atual);
  return partes;
}

function literalSimples(texto: string): string | number | boolean | null | undefined {
  const t = texto.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t === 'null' || t === 'undefined') return null;
  if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(t) || /^-?\.\d+$/.test(t)) return Number(t);
  if (t.startsWith('"')) {
    try {
      const v = JSON.parse(t);
      return typeof v === 'string' ? v : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Mapa variável -> valor literal dos argumentos de
 * window.__NUXT__=(function(a,b,...){...})(valorA,valorB,...).
 * Só literais simples (string/número/bool/null); objeto/array fica fora.
 */
function mapaVariaveisNuxt(html: string): Map<string, string | number | boolean | null> {
  const mapa = new Map<string, string | number | boolean | null>();
  const inicio = html.indexOf('window.__NUXT__');
  if (inicio < 0) return mapa;
  const script = html.slice(inicio, html.indexOf('</script>', inicio) > 0 ? html.indexOf('</script>', inicio) : undefined);
  const paramsMatch = script.match(/\(function\(([^)]*)\)/);
  if (!paramsMatch) return mapa;
  const params = paramsMatch[1].split(',').map((p) => p.trim()).filter(Boolean);
  if (params.length === 0) return mapa;
  // Os argumentos vêm depois do fecha-chaves do corpo: "}(arg1,arg2,...));"
  // Procura de trás pra frente um candidato que feche a conta de parâmetros.
  const candidatos = [...script.matchAll(/\}\((?=[\s\S]{0,20}?(?:false|true|null|undefined|-?\d|"))/g)];
  for (let i = candidatos.length - 1; i >= 0; i--) {
    const pos = (candidatos[i].index || 0) + 2;
    let args = script.slice(pos).trim();
    if (args.endsWith('));')) args = args.slice(0, -3);
    else if (args.endsWith(')')) args = args.slice(0, -1);
    const partes = dividirNivelSuperior(args);
    if (partes.length !== params.length) continue;
    partes.forEach((parte, idx) => {
      const valor = literalSimples(parte);
      if (valor !== undefined) mapa.set(params[idx], valor);
    });
    break;
  }
  return mapa;
}

/** Trecho balanceado a partir de texto[inicio] ('{' ou '['), respeitando strings. */
function trechoBalanceado(texto: string, inicio: number): string {
  const abre = texto[inicio];
  const fecha = abre === '{' ? '}' : abre === '[' ? ']' : '';
  if (!fecha) return '';
  let profundidade = 0;
  let aspas = '';
  let escapado = false;
  for (let i = inicio; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (escapado) escapado = false;
      else if (ch === '\\') escapado = true;
      else if (ch === aspas) aspas = '';
      continue;
    }
    if (ch === '"' || ch === "'") aspas = ch;
    else if (ch === abre) profundidade++;
    else if (ch === fecha) {
      profundidade--;
      if (profundidade === 0) return texto.slice(inicio, i + 1);
    }
  }
  return '';
}

/** Objeto que envolve a posição dada, achado varrendo as chaves pra trás. */
function objetoQueEnvolve(texto: string, posicao: number): string {
  let profundidade = 0;
  for (let i = posicao - 1; i >= 0 && posicao - i < 200_000; i--) {
    const ch = texto[i];
    if (ch === '}') profundidade++;
    else if (ch === '{') {
      if (profundidade === 0) return trechoBalanceado(texto, i);
      profundidade--;
    }
  }
  return '';
}

type MapaVars = Map<string, string | number | boolean | null>;

function resolverToken(token: string, vars: MapaVars): string | number | boolean | null | undefined {
  const literal = literalSimples(token);
  if (literal !== undefined) return literal;
  if (/^[A-Za-z_$][\w$]*$/.test(token.trim())) return vars.get(token.trim());
  return undefined;
}

/** Valor (literal ou variável) de `chave:valor` dentro do objeto em texto. */
function campoDoObjeto(
  objeto: string,
  chave: string,
  vars: MapaVars
): string | number | boolean | null | undefined {
  const re = new RegExp(
    `(?:^|[{,])\\s*"?${chave}"?\\s*:\\s*("(?:\\\\.|[^"\\\\])*"|-?\\d+(?:\\.\\d+)?|-?\\.\\d+|[A-Za-z_$][\\w$]*)`
  );
  const m = objeto.match(re);
  return m ? resolverToken(m[1], vars) : undefined;
}

/** Lista `chave:[...]` do objeto em texto (trecho balanceado, sem os colchetes). */
function listaDoObjeto(objeto: string, chave: string): string {
  const re = new RegExp(`(?:^|[{,])\\s*"?${chave}"?\\s*:\\s*\\[`);
  const m = re.exec(objeto);
  if (!m) return '';
  const inicio = m.index + m[0].length - 1;
  const trecho = trechoBalanceado(objeto, inicio);
  return trecho ? trecho.slice(1, -1) : '';
}

/** URLs de uma lista de objetos {cdn:...,url:...} (url literal ou variável). */
function urlsDaListaTexto(lista: string, vars: MapaVars): string[] {
  const urls: string[] = [];
  const re = /"?url"?\s*:\s*("(?:\\.|[^"\\])*"|[A-Za-z_$][\w$]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(lista)) !== null) {
    const valor = resolverToken(m[1], vars);
    const url = urlMidiaPlataforma(typeof valor === 'string' ? valor : '', SUFIXOS_MIDIA_KWAI);
    if (url) urls.push(url);
  }
  return urls;
}

function representacoesDoObjetoTexto(objeto: string, vars: MapaVars): RepresentacaoKwai[] {
  const transcodeInicio = objeto.search(/"?transcode_manifest_info"?\s*:\s*\{/);
  if (transcodeInicio < 0) return [];
  const abreChave = objeto.indexOf('{', transcodeInicio);
  const transcode = trechoBalanceado(objeto, abreChave);
  if (!transcode) return [];
  const lista = listaDoObjeto(transcode, 'representation');
  if (!lista) return [];
  const representacoes: RepresentacaoKwai[] = [];
  for (const parte of dividirNivelSuperior(lista)) {
    const item = parte.trim();
    if (!item.startsWith('{')) continue;
    const urlBruta = campoDoObjeto(item, 'url', vars);
    const url = urlMidiaPlataforma(typeof urlBruta === 'string' ? urlBruta : '', SUFIXOS_MIDIA_KWAI);
    if (!url || !/\.mp4(\?|$)/i.test(url)) continue;
    const numero = (chave: string) => {
      const v = campoDoObjeto(item, chave, vars);
      return typeof v === 'number' && v > 0 ? v : undefined;
    };
    const rotuloBruto = campoDoObjeto(item, 'qualityLabel', vars) ?? campoDoObjeto(item, 'qualityType', vars);
    representacoes.push({
      url,
      largura: numero('width'),
      altura: numero('height'),
      rotulo: typeof rotuloBruto === 'string' && rotuloBruto ? rotuloBruto : undefined,
      bitrateKbps: numero('avgBitrate') ?? numero('maxBitrate'),
      tamanhoBytes: numero('fileSize')
    });
  }
  return representacoes;
}

function objetoKwaiTexto(html: string, id: string): ObjetoKwai | null {
  const re = new RegExp(`"?photo_id_str"?\\s*:\\s*"${id}"`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const objeto = objetoQueEnvolve(html, m.index);
    if (!objeto || !objeto.includes(id)) continue;
    const vars = mapaVariaveisNuxt(html);
    const texto = (chave: string) => {
      const v = campoDoObjeto(objeto, chave, vars);
      return typeof v === 'string' && v ? limparTexto(v) : undefined;
    };
    const numero = (chave: string) => {
      const v = campoDoObjeto(objeto, chave, vars);
      return typeof v === 'number' && v > 0 ? v : undefined;
    };
    return {
      urlsPrincipais: urlsDaListaTexto(listaDoObjeto(objeto, 'main_mv_urls'), vars),
      capas: urlsDaListaTexto(listaDoObjeto(objeto, 'cover_thumbnail_urls'), vars),
      representacoes: representacoesDoObjetoTexto(objeto, vars),
      legenda: texto('caption'),
      nomeUsuario: texto('user_name'),
      kwaiId: texto('kwai_id'),
      duracaoSegundos: duracaoKwaiSegundos(numero('duration')),
      largura: numero('width'),
      altura: numero('height'),
      visualizacoes: numero('view_count')
    };
  }
  return null;
}

export function parseKwaiHtml(
  html: string,
  opts: { id?: string; usuario?: string; tipo?: 'video' | 'photo'; codigo?: string; sourceUrl: string }
): ExtractedMedia | null {
  try {
    const capaOg = urlMidiaPlataforma(metaConteudo(html, 'og:image'), SUFIXOS_MIDIA_KWAI);
    const tituloOg = limparTexto(metaConteudo(html, 'og:title')).replace(/\s*\|\s*Kwai\s*$/i, '');
    // Sem id não dá pra casar objeto nenhum com segurança (o feed traz
    // vários vídeos): sobra a capa do og:image, que é do vídeo pedido.
    const objeto = opts.id
      ? objetoKwaiEstruturado(html, opts.id) || objetoKwaiTexto(html, opts.id)
      : null;

    const capa = objeto?.capas[0] || capaOg;
    const titulo = tituloOg || objeto?.legenda || (opts.tipo === 'photo' ? 'Foto do Kwai' : 'Vídeo do Kwai');
    const autor = opts.usuario
      ? `@${opts.usuario}`
      : objeto?.kwaiId
        ? `@${objeto.kwaiId}`
        : objeto?.nomeUsuario || 'Kwai';
    const largura = Number(metaConteudo(html, 'og:image:width') || 0) || objeto?.largura;
    const altura = Number(metaConteudo(html, 'og:image:height') || 0) || objeto?.altura;
    const base: ExtractedMedia = {
      id: opts.id || opts.codigo || hashCurto(opts.sourceUrl),
      title: truncar(titulo, 300),
      author: autor,
      duration: objeto?.duracaoSegundos || 0,
      thumbnail: capa,
      platform: 'kwai',
      platformLabel: 'Kwai',
      directVideoUrl: '',
      qualities: [],
      views: objeto?.visualizacoes
        ? `${Math.round(objeto.visualizacoes).toLocaleString('pt-BR')} views`
        : undefined,
      description: limparTexto(metaConteudo(html, 'og:description')) || objeto?.legenda || undefined,
      sourceUrl: opts.sourceUrl,
      width: largura || undefined,
      height: altura || undefined
    };

    const principal = objeto?.urlsPrincipais[0] || '';
    if (principal) {
      const vistos = new Set<string>([caminhoArquivo(principal)]);
      const representacoes = [...(objeto?.representacoes || [])]
        .sort((a, b) => (b.altura || 0) - (a.altura || 0) || (b.bitrateKbps || 0) - (a.bitrateKbps || 0))
        .filter((r) => {
          const caminho = caminhoArquivo(r.url);
          if (vistos.has(caminho)) return false;
          vistos.add(caminho);
          return true;
        });
      const qualities: MediaQuality[] = [
        { quality: 'original', label: 'MP4 original', url: principal, format: 'MP4' },
        ...representacoes.map((r) => ({
          quality: r.altura ? `${Math.round(r.altura)}p` : r.rotulo || 'mp4',
          label: `MP4 ${r.altura ? `${Math.round(r.altura)}p` : r.rotulo || ''}${
            r.bitrateKbps ? ` · ${Math.round(r.bitrateKbps)} kbps` : ''
          }`.trim(),
          url: r.url,
          format: 'MP4'
        }))
      ];
      return {
        ...base,
        mediaType: 'video',
        directVideoUrl: principal,
        imageUrl: capa || undefined,
        qualities,
        format: 'MP4',
        hasAudio: true,
        filesize: representacoes.find((r) => r.tamanhoBytes)?.tamanhoBytes,
        availableResolutions: qualities.map((q) => q.quality)
      };
    }

    if (capa) {
      return {
        ...base,
        mediaType: 'image',
        imageUrl: capa,
        images: [capa],
        format: 'JPG',
        note:
          opts.tipo === 'photo'
            ? 'Foto do Kwai reconhecida. Baixe a foto/capa.'
            : 'Link do Kwai reconhecido, mas o arquivo de vídeo não veio na página pública sem login. A capa continua baixável.'
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function tryKwai(rawUrl: string): Promise<ExtractedMedia | null> {
  try {
    const info = parseKwaiUrl(rawUrl);
    if (!info) return null;
    const pagina = await baixarPagina(rawUrl.trim());
    if (!pagina) return null;
    // Redirect pra fora do Kwai/Kuaishou não é página do Kwai.
    const final = urlColadaValida(pagina.urlFinal);
    if (!final) return null;
    const hostFinal = final.hostname.toLowerCase();
    if (!hostComSufixo(hostFinal, 'kwai.com') && !hostComSufixo(hostFinal, 'kuaishou.com')) {
      return null;
    }
    // Link curto: id e @user nascem do destino do redirect.
    const destino = parseKwaiUrl(pagina.urlFinal);
    return parseKwaiHtml(pagina.html, {
      id: info.id || destino?.id,
      usuario: info.usuario || destino?.usuario,
      tipo: info.tipo || destino?.tipo,
      codigo: info.codigo,
      sourceUrl: rawUrl.trim()
    });
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Telegram público
// ---------------------------------------------------------------------------
//
// Canal público tem prévia embutível sem login: GET t.me/<canal>/<id>?embed=1
// devolve o widget da mensagem, com <video src> em cdn*.telesco.pe, fotos em
// tgme_widget_message_photo_wrap (background-image), thumb em
// tgme_widget_message_video_thumb e o texto em tgme_widget_message_text.
// Link de grupo privado (t.me/c/...) não tem prévia pública: rejeita.

const SUFIXOS_MIDIA_TELEGRAM = ['telesco.pe'];

export interface TelegramUrlInfo {
  canal: string;
  id: string;
}

const SEGMENTOS_RESERVADOS_TELEGRAM = new Set([
  'c',
  'joinchat',
  'addstickers',
  'addemoji',
  'addtheme',
  'share',
  'proxy',
  'socks',
  'login',
  'iv',
  'bg',
  'setlanguage'
]);

export function parseTelegramUrl(rawUrl: string): TelegramUrlInfo | null {
  const u = urlColadaValida(rawUrl);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  if (host !== 't.me' && host !== 'telegram.me' && host !== 'www.telegram.me') return null;
  let seg = segmentos(u);
  if (seg[0]?.toLowerCase() === 's') seg = seg.slice(1); // t.me/s/<canal>/<id>
  if (seg.length !== 2) return null;
  const [canal, id] = seg;
  // t.me/c/<chat>/<id> é grupo privado; os demais reservados não são canal.
  if (SEGMENTOS_RESERVADOS_TELEGRAM.has(canal.toLowerCase())) return null;
  if (!/^[A-Za-z0-9_]{3,64}$/.test(canal) || !/^\d{1,20}$/.test(id)) return null;
  return { canal, id };
}

/** background-image:url(...) do atributo style de uma tag. */
function imagemDeFundo(tag: string): string {
  const style = atributosDaTag(tag).get('style') || tag;
  const m = style.match(/background-image\s*:\s*url\(\s*(?:'|"|&quot;)?([^'")]+?)(?:'|"|&quot;)?\s*\)/i);
  return m ? decodificarEntidades(m[1].trim()) : '';
}

/** Conteúdo de um <div> cuja abertura casa com o padrão, respeitando aninhamento. */
function conteudoDiv(html: string, padraoAbertura: RegExp): string {
  const m = padraoAbertura.exec(html);
  if (!m) return '';
  const inicio = m.index + m[0].length;
  const re = /<\/?div\b[^>]*>/gi;
  re.lastIndex = inicio;
  let profundidade = 1;
  let tag: RegExpExecArray | null;
  while ((tag = re.exec(html)) !== null) {
    if (tag[0].startsWith('</')) {
      profundidade--;
      if (profundidade === 0) return html.slice(inicio, tag.index);
    } else if (!tag[0].endsWith('/>')) {
      profundidade++;
    }
  }
  return html.slice(inicio);
}

function duracaoTextoSegundos(texto: string): number {
  const partes = texto.trim().split(':').map((p) => Number(p));
  if (partes.length < 2 || partes.length > 3 || partes.some((p) => !Number.isFinite(p))) return 0;
  return partes.reduce((total, p) => total * 60 + p, 0);
}

export function parseTelegramHtml(
  html: string,
  opts: { canal: string; id: string; sourceUrl: string }
): ExtractedMedia | null {
  try {
    // Vídeo: <video src> (ou <source src> dentro dele), host telesco.pe.
    let videoUrl = '';
    let poster = '';
    for (const tag of html.match(/<video\b[^>]*>/gi) || []) {
      const attrs = atributosDaTag(tag);
      poster ||= urlMidiaPlataforma(attrs.get('poster') || '', SUFIXOS_MIDIA_TELEGRAM);
      videoUrl ||= urlMidiaPlataforma(attrs.get('src') || '', SUFIXOS_MIDIA_TELEGRAM);
    }
    if (!videoUrl) {
      for (const tag of html.match(/<source\b[^>]*>/gi) || []) {
        videoUrl ||= urlMidiaPlataforma(atributosDaTag(tag).get('src') || '', SUFIXOS_MIDIA_TELEGRAM);
        if (videoUrl) break;
      }
    }

    // Fotos da mensagem e thumb do vídeo, ambos em background-image.
    const fotos: string[] = [];
    let thumb = '';
    for (const tag of html.match(/<[a-z][^>]*class="[^"]*tgme_widget_message_(?:photo_wrap|video_thumb)[^"]*"[^>]*>/gi) || []) {
      const url = urlMidiaPlataforma(imagemDeFundo(tag), SUFIXOS_MIDIA_TELEGRAM);
      if (!url) continue;
      if (/video_thumb/.test(tag)) thumb ||= url;
      else if (!fotos.includes(url)) fotos.push(url);
    }
    const capaOg = urlMidiaPlataforma(
      metaConteudo(html, 'og:image') || metaConteudo(html, 'twitter:image'),
      SUFIXOS_MIDIA_TELEGRAM
    );
    const capa = poster || thumb || fotos[0] || capaOg;

    const texto = textoDeHtml(
      conteudoDiv(html, /<div\b[^>]*class="[^"]*tgme_widget_message_text[^"]*"[^>]*>/i)
    );
    const dono = textoDeHtml(
      html.match(/<a\b[^>]*class="[^"]*tgme_widget_message_owner_name[^"]*"[^>]*>([\s\S]*?)<\/a>/i)?.[1] || ''
    );
    const visualizacoes = textoDeHtml(
      html.match(/<span\b[^>]*class="[^"]*tgme_widget_message_views[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || ''
    );
    const duracao = duracaoTextoSegundos(
      textoDeHtml(
        html.match(/<[^>]*class="[^"]*tgme_widget_message_video_duration[^"]*"[^>]*>([\s\S]*?)<\//i)?.[1] || ''
      )
    );

    const titulo = texto
      ? truncar(texto.split('\n')[0], 140)
      : limparTexto(metaConteudo(html, 'og:title')) || `Mensagem de @${opts.canal}`;
    const base: ExtractedMedia = {
      id: `${opts.canal}/${opts.id}`,
      title: titulo,
      author: dono || `@${opts.canal}`,
      duration: duracao,
      thumbnail: capa,
      platform: 'telegram',
      platformLabel: 'Telegram',
      directVideoUrl: '',
      qualities: [],
      views: visualizacoes ? `${visualizacoes.replace(/\s*views?$/i, '')} views` : undefined,
      description: texto || undefined,
      sourceUrl: opts.sourceUrl
    };

    if (videoUrl) {
      return {
        ...base,
        mediaType: 'video',
        directVideoUrl: videoUrl,
        imageUrl: capa || undefined,
        qualities: [{ quality: 'mp4', label: 'MP4', url: videoUrl, format: 'MP4' }],
        format: 'MP4'
      };
    }
    if (fotos.length > 0) {
      return {
        ...base,
        mediaType: 'image',
        thumbnail: fotos[0],
        imageUrl: fotos[0],
        images: fotos,
        format: 'JPG',
        isPhotoMode: fotos.length > 1,
        photoCount: fotos.length,
        note:
          fotos.length > 1
            ? `Publicação com ${fotos.length} fotos no Telegram. Baixe as fotos.`
            : 'Foto do Telegram reconhecida. Baixe a foto.'
      };
    }
    if (capa) {
      // Só a thumb/capa veio na prévia pública: entrega a capa, nunca nada.
      return {
        ...base,
        mediaType: 'image',
        imageUrl: capa,
        images: [capa],
        format: 'JPG',
        note: 'Link do Telegram reconhecido, mas a prévia pública só trouxe a capa/thumb sem login. A capa continua baixável.'
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function tryTelegram(rawUrl: string): Promise<ExtractedMedia | null> {
  try {
    const info = parseTelegramUrl(rawUrl);
    if (!info) return null;
    const embed = `https://t.me/${info.canal}/${info.id}?embed=1`;
    const pagina = await baixarPagina(embed);
    if (!pagina) return null;
    const final = urlColadaValida(pagina.urlFinal);
    if (!final) return null;
    const hostFinal = final.hostname.toLowerCase();
    if (hostFinal !== 't.me' && hostFinal !== 'telegram.me' && hostFinal !== 'www.telegram.me') {
      return null;
    }
    return parseTelegramHtml(pagina.html, {
      canal: info.canal,
      id: info.id,
      sourceUrl: rawUrl.trim()
    });
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Pinterest
// ---------------------------------------------------------------------------
//
// A página do pin traz o estado em <script id="__PWS_DATA__"> (JSON):
// props.initialReduxState.pins[<id>] com images.orig (foto em tamanho
// original) e videos.video_list (variantes, MP4 em v*.pinimg.com e HLS
// .m3u8 que a gente ignora). Sem esse JSON, sobra o og:image, que vem em
// /736x/ e costuma existir em /originals/ — a ampliação é validada com um
// Range antes de trocar, e se não responder fica a versão que veio.
// Sem vídeo, a foto/capa sai sempre.

const SUFIXOS_MIDIA_PINTEREST = ['pinimg.com'];

export interface PinterestUrlInfo {
  id?: string;
  curta: boolean;
  codigo?: string;
}

export function parsePinterestUrl(rawUrl: string): PinterestUrlInfo | null {
  const u = urlColadaValida(rawUrl);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  const seg = segmentos(u);
  if (host === 'pin.it' && seg.length >= 1 && seg[0]) {
    return { curta: true, codigo: seg[0] };
  }
  // *.pinterest.com e domínios regionais (pinterest.co.uk etc.), sempre
  // com fronteira de rótulo: "evilpinterest.com" não passa.
  if (!/^([a-z0-9-]+\.)*pinterest\.[a-z]{2,}(\.[a-z]{2})?$/.test(host)) return null;
  if (seg.length < 2 || seg[0].toLowerCase() !== 'pin') return null;
  const id = seg[1].match(/(\d{5,25})$/)?.[1];
  if (!id) return null;
  return { id, curta: false };
}

function acharPinsPws(html: string): Record<string, any> | null {
  const scripts = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
  for (const script of scripts) {
    const abertura = script.match(/^<script\b[^>]*>/i)?.[0] || '';
    const corpo = script.slice(abertura.length).replace(/<\/script>$/i, '').trim();
    if (!corpo.startsWith('{')) continue;
    if (!corpo.includes('initialReduxState') && atributosDaTag(abertura).get('id') !== '__PWS_DATA__') {
      continue;
    }
    let dados: any;
    try {
      dados = JSON.parse(corpo);
    } catch {
      continue;
    }
    const direto =
      dados?.props?.initialReduxState?.pins || dados?.initialReduxState?.pins || null;
    if (direto && typeof direto === 'object') return direto;
    // Layout mudou de lugar: procura um objeto "pins" com cara de pin.
    let achado: Record<string, any> | null = null;
    let restantes = 100_000;
    const visitar = (valor: any, profundidade: number) => {
      if (achado || profundidade > 12 || restantes-- <= 0 || !valor || typeof valor !== 'object') return;
      if (!Array.isArray(valor) && valor.pins && typeof valor.pins === 'object') {
        const valores = Object.values(valor.pins);
        if (valores.some((p: any) => p && typeof p === 'object' && (p.images || p.videos || p.id))) {
          achado = valor.pins;
          return;
        }
      }
      Object.values(valor).forEach((v) => visitar(v, profundidade + 1));
    };
    visitar(dados, 0);
    if (achado) return achado;
  }
  return null;
}

function videoListDoPin(pin: any): Record<string, any> | null {
  const direto = pin?.videos?.video_list || pin?.video_list || null;
  if (direto && typeof direto === 'object') return direto;
  // Pin de história guarda o vídeo aninhado (story_pin_data).
  let achado: Record<string, any> | null = null;
  let restantes = 50_000;
  const visitar = (valor: any, profundidade: number) => {
    if (achado || profundidade > 15 || restantes-- <= 0 || !valor || typeof valor !== 'object') return;
    if (!Array.isArray(valor) && valor.video_list && typeof valor.video_list === 'object') {
      achado = valor.video_list;
      return;
    }
    Object.values(valor).forEach((v) => visitar(v, profundidade + 1));
  };
  visitar(pin, 0);
  return achado;
}

interface PinterestParseado {
  media: ExtractedMedia;
  /** Capa veio do og:image ampliado /736x/ -> /originals/: validar no fetcher. */
  capaAmpliadaDeOg: boolean;
}

function parsePinterestHtmlDetalhe(
  html: string,
  opts: { id?: string; codigo?: string; sourceUrl: string }
): PinterestParseado | null {
  try {
    const pins = acharPinsPws(html);
    let pin: any = null;
    if (pins) {
      const valores = Object.values(pins).filter((p) => p && typeof p === 'object');
      if (opts.id) {
        // Casamento pelo id do pin; outro pin do feed nunca entra.
        pin = pins[opts.id] || valores.find((p: any) => String(p.id || '') === opts.id) || null;
      } else if (valores.length === 1) {
        pin = valores[0];
      }
    }

    const imagemDoPin = (chaves: string[]): { url: string; largura?: number; altura?: number } => {
      for (const chave of chaves) {
        const item = pin?.images?.[chave];
        const url = urlMidiaPlataforma(item?.url || '', SUFIXOS_MIDIA_PINTEREST);
        if (url) {
          return {
            url,
            largura: Number(item.width || 0) || undefined,
            altura: Number(item.height || 0) || undefined
          };
        }
      }
      return { url: '' };
    };
    const foto = imagemDoPin(['orig', '736x', '564x', '474x', '236x']);

    // Variantes de vídeo: só MP4 (o .m3u8 é streaming, não arquivo).
    const variantes: { url: string; altura?: number; duracao?: number }[] = [];
    const lista = pin ? videoListDoPin(pin) : null;
    if (lista) {
      for (const [chave, valor] of Object.entries<any>(lista)) {
        const url = urlMidiaPlataforma(valor?.url || '', SUFIXOS_MIDIA_PINTEREST);
        if (!url || !/\.mp4(\?|$)/i.test(url)) continue;
        const altura =
          Number(valor.height || 0) || Number(chave.match(/(\d{3,4})P/i)?.[1] || 0) || undefined;
        const duracaoBruta = Number(valor.duration || 0);
        variantes.push({
          url,
          altura,
          duracao: duracaoBruta > 3600 ? Math.round(duracaoBruta / 1000) : duracaoBruta || undefined
        });
      }
      variantes.sort((a, b) => (b.altura || 0) - (a.altura || 0));
    }

    const ogImagem = urlMidiaPlataforma(
      metaConteudo(html, 'og:image') || metaConteudo(html, 'twitter:image'),
      SUFIXOS_MIDIA_PINTEREST
    );
    const ogAmpliada = ogImagem.includes('/736x/')
      ? ogImagem.replace('/736x/', '/originals/')
      : ogImagem;
    const capa = foto.url || ogAmpliada;
    const capaAmpliadaDeOg = !foto.url && ogAmpliada !== ogImagem;

    const titulo =
      limparTexto(pin?.title || pin?.grid_title || '') ||
      limparTexto(metaConteudo(html, 'og:title')) ||
      limparTexto(pin?.description || '') ||
      'Pin do Pinterest';
    const autor = pin?.pinner?.username
      ? `@${limparTexto(pin.pinner.username)}`
      : limparTexto(pin?.pinner?.full_name || '') || 'Pinterest';
    const base: ExtractedMedia = {
      id: opts.id || String(pin?.id || '') || opts.codigo || hashCurto(opts.sourceUrl),
      title: truncar(titulo, 300),
      author: autor,
      duration: variantes[0]?.duracao || 0,
      thumbnail: capa,
      platform: 'pinterest',
      platformLabel: 'Pinterest',
      directVideoUrl: '',
      qualities: [],
      description: limparTexto(pin?.description || '') || undefined,
      sourceUrl: opts.sourceUrl,
      width: foto.largura,
      height: foto.altura
    };

    if (variantes.length > 0) {
      const qualities: MediaQuality[] = variantes.map((v) => ({
        quality: v.altura ? `${Math.round(v.altura)}p` : 'mp4',
        label: `MP4${v.altura ? ` ${Math.round(v.altura)}p` : ''}`,
        url: v.url,
        format: 'MP4'
      }));
      return {
        capaAmpliadaDeOg,
        media: {
          ...base,
          mediaType: 'video',
          directVideoUrl: variantes[0].url,
          imageUrl: capa || undefined,
          qualities,
          format: 'MP4',
          availableResolutions: qualities.map((q) => q.quality)
        }
      };
    }
    if (capa) {
      return {
        capaAmpliadaDeOg,
        media: {
          ...base,
          mediaType: 'image',
          imageUrl: capa,
          images: [capa],
          format: 'JPG',
          note: 'Foto do Pinterest reconhecida. Baixe a foto em tamanho original.'
        }
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function parsePinterestHtml(
  html: string,
  opts: { id?: string; codigo?: string; sourceUrl: string }
): ExtractedMedia | null {
  return parsePinterestHtmlDetalhe(html, opts)?.media || null;
}

export async function tryPinterest(rawUrl: string): Promise<ExtractedMedia | null> {
  try {
    const info = parsePinterestUrl(rawUrl);
    if (!info) return null;
    const pagina = await baixarPagina(rawUrl.trim());
    if (!pagina) return null;
    const final = urlColadaValida(pagina.urlFinal);
    if (!final) return null;
    const destino = parsePinterestUrl(pagina.urlFinal);
    if (!destino) return null; // redirect pra fora do Pinterest
    const parseado = parsePinterestHtmlDetalhe(pagina.html, {
      id: info.id || destino.id,
      codigo: info.codigo,
      sourceUrl: rawUrl.trim()
    });
    if (!parseado) return null;
    const media = parseado.media;
    // Ampliação /736x/ -> /originals/ só fica se o arquivo responder;
    // se não responder, volta pra versão que a página entregou.
    if (parseado.capaAmpliadaDeOg && media.imageUrl?.includes('/originals/')) {
      const ampliadaOk = await midiaResponde(media.imageUrl, SUFIXOS_MIDIA_PINTEREST);
      if (!ampliadaOk) {
        const original = media.imageUrl.replace('/originals/', '/736x/');
        if (await midiaResponde(original, SUFIXOS_MIDIA_PINTEREST)) {
          media.imageUrl = original;
          media.thumbnail = original;
          media.images = media.images?.map((i) => (i.includes('/originals/') ? original : i));
        }
      }
    }
    return media;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Genérico: Open Graph / Twitter Card / JSON-LD / <video>
// ---------------------------------------------------------------------------
//
// Rede final pra qualquer plataforma que não tem extrator próprio: lê o que
// a própria página anuncia pra prévia social (og:video, og:image,
// twitter:player:stream), o VideoObject do JSON-LD e, por último, um
// <video src> da página. Sempre entrega a capa quando ela existe, mesmo
// sem arquivo de vídeo. É a última rede: quem integra decide a ordem, pra
// ela não passar na frente de extrator específico nenhum.

interface VideoObjectAchado {
  contentUrl?: string;
  embedUrl?: string;
  thumbnailUrl?: string;
  nome?: string;
  descricao?: string;
  duracaoSegundos?: number;
  autor?: string;
}

function duracaoIsoSegundos(valor: unknown): number | undefined {
  if (typeof valor !== 'string') return undefined;
  const m = valor.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/i);
  if (!m) return undefined;
  const total =
    Number(m[1] || 0) * 86400 + Number(m[2] || 0) * 3600 + Number(m[3] || 0) * 60 + Number(m[4] || 0);
  return total > 0 ? Math.round(total) : undefined;
}

function acharVideoObject(html: string): VideoObjectAchado | null {
  const scripts = html.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi) || [];
  for (const script of scripts) {
    const corpo = script.replace(/^<script\b[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    let dados: any;
    try {
      dados = JSON.parse(corpo);
    } catch {
      continue;
    }
    let achado: any = null;
    let restantes = 50_000;
    const visitar = (valor: any, profundidade: number) => {
      if (achado || profundidade > 15 || restantes-- <= 0 || !valor || typeof valor !== 'object') return;
      if (Array.isArray(valor)) {
        valor.forEach((v) => visitar(v, profundidade + 1));
        return;
      }
      const tipos = Array.isArray(valor['@type']) ? valor['@type'] : [valor['@type']];
      if (tipos.some((t: unknown) => typeof t === 'string' && /VideoObject/i.test(t))) {
        achado = valor;
        return;
      }
      Object.values(valor).forEach((v) => visitar(v, profundidade + 1));
    };
    visitar(dados, 0);
    if (!achado) continue;
    const thumbBruta = Array.isArray(achado.thumbnailUrl)
      ? achado.thumbnailUrl[0]
      : achado.thumbnailUrl;
    return {
      contentUrl: typeof achado.contentUrl === 'string' ? achado.contentUrl : undefined,
      embedUrl: typeof achado.embedUrl === 'string' ? achado.embedUrl : undefined,
      thumbnailUrl:
        typeof thumbBruta === 'string'
          ? thumbBruta
          : typeof thumbBruta?.url === 'string'
            ? thumbBruta.url
            : undefined,
      nome: limparTexto(achado.name || '') || undefined,
      descricao: limparTexto(achado.description || '') || undefined,
      duracaoSegundos: duracaoIsoSegundos(achado.duration),
      autor:
        limparTexto(
          typeof achado.author === 'string' ? achado.author : achado.author?.name || ''
        ) || undefined
    };
  }
  return null;
}

export function parseGenericoOgHtml(
  html: string,
  sourceUrl: string,
  baseUrl: string = sourceUrl
): ExtractedMedia | null {
  try {
    const videoObject = acharVideoObject(html);
    const capa =
      urlPublica(metaConteudo(html, 'og:image'), baseUrl) ||
      urlPublica(metaConteudo(html, 'twitter:image'), baseUrl) ||
      urlPublica(videoObject?.thumbnailUrl || '', baseUrl);

    // Candidatos a arquivo de vídeo, do mais confiável pro menos. O
    // og:video com type text/html é página de player, não arquivo.
    const tipoOgVideo = metaConteudo(html, 'og:video:type').toLowerCase();
    const candidatos: { url: string; rotulo: string }[] = [];
    const adicionar = (bruta: string, rotulo: string) => {
      const url = urlPublica(bruta, baseUrl);
      if (url && !candidatos.some((c) => identidadeArquivo(c.url) === identidadeArquivo(url))) {
        candidatos.push({ url, rotulo });
      }
    };
    adicionar(videoObject?.contentUrl || '', 'MP4');
    if (!tipoOgVideo.includes('text/html')) {
      adicionar(metaConteudo(html, 'og:video:secure_url'), 'MP4');
      adicionar(metaConteudo(html, 'og:video:url'), 'MP4');
      adicionar(metaConteudo(html, 'og:video'), 'MP4');
    }
    adicionar(metaConteudo(html, 'twitter:player:stream'), 'MP4');
    for (const tag of html.match(/<video\b[^>]*>/gi) || []) {
      adicionar(atributosDaTag(tag).get('src') || '', 'MP4');
    }
    for (const tag of html.match(/<source\b[^>]*>/gi) || []) {
      const attrs = atributosDaTag(tag);
      const tipo = (attrs.get('type') || '').toLowerCase();
      if (!tipo || tipo.startsWith('video/') || tipo.includes('mpegurl')) {
        adicionar(attrs.get('src') || '', 'MP4');
      }
    }
    // Arquivo direto (mp4/webm/mov) ganha de HLS, que ganha de URL sem
    // extensão conhecida (pode ser arquivo assinado sem sufixo).
    const nota = (url: string) =>
      /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) ? 0 : /\.m3u8(\?|$)/i.test(url) ? 1 : 2;
    candidatos.sort((a, b) => nota(a.url) - nota(b.url));
    const video = candidatos[0];

    const embedUrl =
      urlPublica(videoObject?.embedUrl || '', baseUrl) ||
      urlPublica(metaConteudo(html, 'twitter:player'), baseUrl) ||
      (tipoOgVideo.includes('text/html')
        ? urlPublica(metaConteudo(html, 'og:video'), baseUrl)
        : '');

    let host = '';
    try {
      host = new URL(sourceUrl).hostname.replace(/^www\./, '');
    } catch {
      host = '';
    }
    const titulo =
      limparTexto(metaConteudo(html, 'og:title')) ||
      limparTexto(metaConteudo(html, 'twitter:title')) ||
      videoObject?.nome ||
      tituloDaPagina(html) ||
      host ||
      'Vídeo da web';
    const base: ExtractedMedia = {
      id: hashCurto(sourceUrl),
      title: truncar(titulo, 300),
      author:
        limparTexto(metaConteudo(html, 'author')) ||
        limparTexto(metaConteudo(html, 'article:author')) ||
        videoObject?.autor ||
        host ||
        'Web',
      duration: videoObject?.duracaoSegundos || 0,
      thumbnail: capa,
      platform: 'web',
      platformLabel: limparTexto(metaConteudo(html, 'og:site_name')) || host || 'Web',
      directVideoUrl: '',
      qualities: [],
      description:
        limparTexto(metaConteudo(html, 'og:description')) || videoObject?.descricao || undefined,
      embedUrl: embedUrl || undefined,
      sourceUrl
    };

    if (video) {
      const ehHls = /\.m3u8(\?|$)/i.test(video.url);
      return {
        ...base,
        mediaType: 'video',
        directVideoUrl: video.url,
        imageUrl: capa || undefined,
        qualities: [
          {
            quality: ehHls ? 'hls' : 'mp4',
            label: ehHls ? 'Vídeo (HLS)' : 'MP4',
            url: video.url,
            format: ehHls ? 'HLS' : 'MP4'
          }
        ],
        format: ehHls ? 'HLS' : 'MP4',
        note: ehHls
          ? 'A página só anunciou o vídeo em streaming (HLS). A capa continua baixável.'
          : undefined
      };
    }
    if (capa) {
      return {
        ...base,
        mediaType: 'image',
        imageUrl: capa,
        images: [capa],
        format: 'JPG',
        note: embedUrl
          ? 'A página só anunciou um player embutido, sem arquivo direto. A capa continua baixável.'
          : 'A página só anunciou a capa/foto, sem arquivo de vídeo. A capa continua baixável.'
      };
    }
    if (embedUrl) {
      return {
        ...base,
        mediaType: 'video',
        note: 'A página só anunciou um player embutido, sem arquivo direto nem capa.'
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function tryGenericoOg(rawUrl: string): Promise<ExtractedMedia | null> {
  try {
    const url = urlPublica(rawUrl.trim());
    if (!url) return null;
    const pagina = await baixarPagina(url);
    if (!pagina) return null;
    if (!urlPublica(pagina.urlFinal)) return null;
    return parseGenericoOgHtml(pagina.html, rawUrl.trim(), pagina.urlFinal);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Despachante
// ---------------------------------------------------------------------------

/**
 * Rota única das plataformas novas: Kwai, Telegram e Pinterest pelos
 * extratores próprios; qualquer outra URL cai na rede genérica de
 * Open Graph. A integração decide onde isso entra na fila — o genérico
 * é rede final e não deve passar na frente de extrator específico.
 */
export async function tryPlataformasNovas(rawUrl: string): Promise<ExtractedMedia | null> {
  try {
    if (parseKwaiUrl(rawUrl)) return await tryKwai(rawUrl);
    if (parseTelegramUrl(rawUrl)) return await tryTelegram(rawUrl);
    if (parsePinterestUrl(rawUrl)) return await tryPinterest(rawUrl);
    return await tryGenericoOg(rawUrl);
  } catch {
    return null;
  }
}
