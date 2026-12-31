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

    const isTunnel = targetUrl.includes('/tunnel?') || targetUrl.includes('cobalt') || targetUrl.includes('otomir23.me');
    if (req.headers.range && !isTunnel) {
      headers['Range'] = req.headers.range as string;
    }

    try {
      const u = new URL(targetUrl);
      // Referer da plataforma, não do CDN: tiktokcdn/instagram barram
      // (403/503) quando o Referer é o próprio host do arquivo.
      if (/tiktokcdn|tiktokv\.com|muscdn/.test(u.hostname)) headers['Referer'] = 'https://www.tiktok.com/';
      else if (/cdninstagram|fbcdn/.test(u.hostname)) headers['Referer'] = 'https://www.instagram.com/';
      // CDNs adultos barram (410/470) sem o Referer do site de origem:
      // o host do arquivo como Referer nao passa. Mapa CDN -> site.
      else if (/\.rdtcdn\.com$/.test(u.hostname)) headers['Referer'] = 'https://www.redtube.com/';
      else if (/\.ypncdn\.com$/.test(u.hostname)) headers['Referer'] = 'https://www.youporn.com/';
      else if (/\.phncdn\.com$/.test(u.hostname)) headers['Referer'] = 'https://www.pornhub.com/';
      else if (/\.xvideos-cdn\.com$/.test(u.hostname)) headers['Referer'] = 'https://www.xvideos.com/';
      else if (/\.sb-cdn\.com$/.test(u.hostname)) headers['Referer'] = 'https://spankbang.com/';
      else headers['Referer'] = `${u.protocol}//${u.hostname}/`;
    } catch {}

    // Redirect manual: cada salto precisa continuar público e seguro.
    let upstream: Response | null = null;
    let atual = targetUrl;
    for (let salto = 0; salto <= 5; salto++) {
      if (!urlPublicaSegura(atual)) break;
      const r = await fetch(atual, { method: 'GET', headers, redirect: 'manual' });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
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
    if ((ehJpeg || ehPng || ehWebp) && /\.(mp4|m4v|mov|webm)$/i.test(filename)) {
      filename = filename.replace(/\.(mp4|m4v|mov|webm)$/i, ehJpeg ? '.jpg' : ehPng ? '.png' : '.webp');
    }
    res.status(upstream.status);
    const upstreamContentType = ehJpeg ? 'image/jpeg' : ehPng ? 'image/png' : ehWebp ? 'image/webp' : upstream.headers.get('content-type');
    const defaultContentType = isAudio ? 'audio/mpeg' : 'video/mp4';
    const contentType = upstreamContentType && !upstreamContentType.includes('application/octet-stream')
      ? upstreamContentType
      : defaultContentType;
    res.setHeader('Content-Type', contentType);

    // Só o Content-Length de verdade pode ser repassado. O túnel do
    // Cobalt manda "estimated-content-length" MAIOR que o arquivo real
    // (medido em 30/12/2026 num Short: faltaram 1.564.660 bytes no fim,
    // curl erro 18, download nunca "termina" no aparelho mesmo com o
    // vídeo completo). Estimativa não é tamanho: sem Content-Length o
    // cliente encerra quando o corpo acaba, que é o comportamento certo.
    const contentLength = isTunnel ? null : upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    const acceptRanges = upstream.headers.get('accept-ranges') || 'bytes';
    res.setHeader('Accept-Ranges', acceptRanges);

    if (isDownload) {
      const safeFilename = filename.replace(/["\r\n/\\]/g, '_').trim() || (isAudio ? 'downhub_audio.mp3' : 'downhub_video.mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(safeFilename)}"`);
    } else {
      res.setHeader('Content-Disposition', 'inline');
    }

    if (req.method === 'HEAD') {
      return res.end();
    }

    if (leitor) {
      // Respeita o ritmo do cliente (drain) e cancela a origem se ele
      // desistir: sem isso o servidor acumula o arquivo inteiro na
      // memória e continua baixando pra ninguém.
      let clienteSaiu = false;
      req.on?.('close', () => { clienteSaiu = true; leitor.cancel().catch(() => {}); });
      const escrever = async (pedaco: Uint8Array) => {
        if (!res.write(pedaco)) await new Promise((r) => res.once('drain', r));
      };
      if (primeiro) await escrever(primeiro);
      while (!clienteSaiu) {
        const { done, value } = await leitor.read();
        if (done) break;
        await escrever(value);
      }
      if (!clienteSaiu) res.end();
    } else if (upstream.body && req.method !== 'HEAD') {
      const reader = upstream.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.write(value)) await new Promise((r) => res.once('drain', r));
      }
      res.end();
    } else {
      res.end();
    }
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(502).send('Falha ao transmitir mídia.');
    }
  }
}
