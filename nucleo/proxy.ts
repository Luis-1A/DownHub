// Vercel Serverless Function: /api/proxy
// Proxy de mídia com trava anti-abuso: só http(s) público, sem credencial
// na URL, sem host privado/loopback/metadados, redirect validado salto a
// salto e teto simples por IP. Sem isso o endpoint vira proxy aberto e
// queima a cota de transferência do plano gratuito.

const HOSTS_PRIVADOS = /^(localhost|.*\.local|.*\.internal)$/i;
function ipPrivado(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  return h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd');
}
export function urlPublicaSegura(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password) return null;
    if (HOSTS_PRIVADOS.test(u.hostname) || ipPrivado(u.hostname)) return null;
    return u;
  } catch { return null; }
}
const janelaPorIp = new Map<string, { n: number; ate: number }>();
function dentroDoTeto(req: any): boolean {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'sem-ip';
  const agora = Date.now();
  const atual = janelaPorIp.get(ip);
  if (!atual || atual.ate < agora) { janelaPorIp.set(ip, { n: 1, ate: agora + 60000 }); return true; }
  atual.n += 1;
  return atual.n <= 120;
}

export default async function handler(req: any, res: any) {
  const origem = String(req.headers.origin || '');
  if (/^https:\/\/(downhub-five\.vercel\.app|localhost(:\d+)?)$/.test(origem)) {
    res.setHeader('Access-Control-Allow-Origin', origem);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, Content-Disposition');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const rawUrl = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url;
    const targetUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';

    if (!targetUrl || !urlPublicaSegura(targetUrl)) {
      return res.status(400).send('URL necessária e pública.');
    }
    if (!dentroDoTeto(req)) {
      return res.status(429).send('Muitos pedidos seguidos. Espera um pouquinho e tenta de novo.');
    }

    const rawFilename = Array.isArray(req.query.filename)
      ? req.query.filename[req.query.filename.length - 1]
      : req.query.filename;
    let filename = typeof rawFilename === 'string' && rawFilename.trim()
      ? rawFilename.trim()
      : 'downhub_video.mp4';

    filename = String(filename);

    const isDownload = req.query.download === 'true' || req.query.download === '1';
    const isAudioParam = req.query.asAudio === 'true' || req.query.asAudio === '1';
    const isAudio = isAudioParam || filename.toLowerCase().endsWith('.mp3');

    const headers: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      'Accept': '*/*',
      // Sem gzip/br pra CDN: evita recompressão/quebra de Range no stream
      'Accept-Encoding': 'identity'
    };

    // Túnel pelo caminho/host, não por substring solta (URL de CDN com
    // "cobalt" no caminho perdia o Range e a prévia não buscava).
    let isTunnel = false;
    try {
      const tu = new URL(targetUrl);
      isTunnel = tu.pathname.includes('/tunnel') || /(^|\.)(cobalt|otomir23\.me)/.test(tu.hostname);
    } catch {}
    if (req.headers.range && !isTunnel) {
      headers['Range'] = req.headers.range as string;
    }

    try {
      const u = new URL(targetUrl);
      // Referer da plataforma, não do CDN: tiktokcdn/instagram barram
      // (403/503) quando o Referer é o próprio host do arquivo.
      if (/tiktokcdn|tiktokv\.com|muscdn/.test(u.hostname)) headers['Referer'] = 'https://www.tiktok.com/';
      else if (/cdninstagram|fbcdn/.test(u.hostname)) headers['Referer'] = 'https://www.instagram.com/';
      else headers['Referer'] = `${u.protocol}//${u.hostname}/`;
    } catch {}

    // Redirect manual: cada salto precisa continuar público e seguro.
    // Timeout só até os cabeçalhos (20s): upstream pendurado travava a
    // função até o limite da plataforma, sem erro nem fallback. O
    // corpo pode demorar (download grande) e não entra no timeout.
    let upstream: Response | null = null;
    let atual = targetUrl;
    for (let salto = 0; salto <= 5; salto++) {
      if (!urlPublicaSegura(atual)) break;
      const controle = new AbortController();
      const timer = setTimeout(() => controle.abort(), 20000);
      let r: Response;
      try {
        r = await fetch(atual, {
          method: req.method === 'HEAD' ? 'HEAD' : 'GET',
          headers, redirect: 'manual', signal: controle.signal,
        });
        // CDN que recusa HEAD: GET e cancela o corpo depois dos headers.
        if (req.method === 'HEAD' && (r.status === 405 || r.status === 501)) {
          await r.body?.cancel().catch(() => {});
          r = await fetch(atual, { method: 'GET', headers, redirect: 'manual', signal: controle.signal });
          await r.body?.cancel().catch(() => {});
        }
      } finally {
        clearTimeout(timer);
      }
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
        await r.body?.cancel().catch(() => {});
        atual = new URL(r.headers.get('location') as string, atual).toString();
        continue;
      }
      upstream = r;
      break;
    }
    if (!upstream) return res.status(502).send('Falha ao transmitir mídia.');

    if (!upstream.ok && upstream.status !== 206) {
      return res.redirect(302, targetUrl);
    }

    // Tipo real pelos magic bytes do 1º pedaço: JPEG nunca sai como
    // .mp4 (defeito capa-como-MP4, 22/12/2026). Sem reencode: os bytes
    // passam intactos, só nome/content-type são corrigidos.
    let primeiro: Uint8Array | null = null;
    let leitor: any = null;
    if (upstream.body && req.method !== 'HEAD') {
      leitor = upstream.body.getReader();
      const lido = await leitor.read();
      if (!lido.done) primeiro = lido.value;
    }
    const ehJpeg = primeiro && primeiro.length >= 3 && primeiro[0] === 0xff && primeiro[1] === 0xd8;
    const ehPng = primeiro && primeiro.length >= 4 && primeiro[1] === 0x50 && primeiro[2] === 0x4e && primeiro[3] === 0x47;
    const ehWebp = primeiro && primeiro.length >= 12 && String.fromCharCode(...primeiro.slice(0,4)) === 'RIFF' && String.fromCharCode(...primeiro.slice(8,12)) === 'WEBP';
    // Imagem real corrige QUALQUER extensão errada (.mp4, .mp3, .jpg
    // pra PNG), não só extensão de vídeo.
    if (ehJpeg || ehPng || ehWebp) {
      const extReal = ehJpeg ? '.jpg' : ehPng ? '.png' : '.webp';
      filename = /\.[a-z0-9]{2,5}$/i.test(filename)
        ? filename.replace(/\.[a-z0-9]{2,5}$/i, extReal)
        : filename + extReal;
    }
    res.status(upstream.status);
    const upstreamContentType = ehJpeg ? 'image/jpeg' : ehPng ? 'image/png' : ehWebp ? 'image/webp' : upstream.headers.get('content-type');
    const defaultContentType = isAudio ? 'audio/mpeg' : 'video/mp4';
    const contentType = upstreamContentType && !upstreamContentType.includes('application/octet-stream')
      ? upstreamContentType
      : defaultContentType;
    res.setHeader('Content-Type', contentType);

    // Só o tamanho real: estimated-content-length como Content-Length
    // truncava ou pendurava o download quando a estimativa errava.
    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    const acceptRanges = upstream.headers.get('accept-ranges') || 'bytes';
    res.setHeader('Accept-Ranges', acceptRanges);

    if (isDownload) {
      const safeFilename = filename.replace(/["\r\n/\\]/g, '_').trim() || (isAudio ? 'downhub_audio.mp3' : 'downhub_video.mp4');
      res.setHeader('Content-Disposition',
        `attachment; filename="${encodeURIComponent(safeFilename)}"; filename*=UTF-8''${encodeURIComponent(safeFilename)}`);
    } else {
      res.setHeader('Content-Disposition', 'inline');
    }

    if (req.method === 'HEAD') {
      return res.end();
    }

    // Backpressure: sem esperar o drain, arquivo grande estoura a
    // memória da função com cliente lento.
    const escrever = async (chunk: Uint8Array) => {
      if (!res.write(chunk)) await new Promise((r) => res.once('drain', r));
    };
    if (leitor) {
      if (primeiro) await escrever(primeiro);
      while (true) {
        const { done, value } = await leitor.read();
        if (done) break;
        await escrever(value);
      }
      res.end();
    } else if (upstream.body && req.method !== 'HEAD') {
      const reader = upstream.body.getReader();
      while (true) { const { done, value } = await reader.read(); if (done) break; await escrever(value); }
      res.end();
    } else {
      res.end();
    }
  } catch (err: any) {
    console.warn('[downhub] proxy falhou:', err?.name || err?.message || err);
    if (!res.headersSent) {
      res.status(502).send('Falha ao transmitir mídia.');
    } else {
      res.end();
    }
  }
}
