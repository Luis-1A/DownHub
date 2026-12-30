// Extrator próprio do TikTok, sem login e sem terceiro no núcleo.
//
// A página pública do vídeo traz o JSON de hidratação
// (__UNIVERSAL_DATA_FOR_REHYDRATION__) com itemStruct: escada de
// qualidades limpas (bitrateInfo[].PlayAddr.UrlList), capa, música
// separada (music.playUrl) e, em post de fotos, imagePost.images[].
//
// Pegadinha medida em 20/12/2026: as URLs do CDN respondem 403 sem os
// cookies anônimos de visitante (ttwid etc.) emitidos na mesma
// requisição que leu a página. Por isso o download não entrega a URL
// crua: ele passa por /api/stream, que relê a página na hora, pega
// cookies frescos + URL fresca e transmite em stream com Range.
// Nenhum cookie é de conta — são os que o site emite pra qualquer
// visitante deslogado, e eles nunca saem do servidor.
import type { ExtractedMedia } from './extractors.ts';

// Mesmo critério do núcleo, duplicado de propósito: importar valor de
// extractors.ts aqui criaria ciclo (ele importa este módulo).
function rotuloQualidade(width: number, height: number, sufixo = '') {
  return { quality: `${Math.min(width, height)}p`, label: `${width}×${height}${sufixo}` };
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export interface TikTokPagina {
  item: any;
  cookies: string;
  urlFinal: string;
}

export function parseHidratacaoTikTok(html: string): any | null {
  const m = html.match(
    /<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/
  );
  if (!m) return null;
  try {
    const dados = JSON.parse(m[1]);
    const escopo = dados?.['__DEFAULT_SCOPE__'] || {};
    for (const chave of Object.keys(escopo)) {
      const item = escopo[chave]?.itemInfo?.itemStruct;
      if (item) return item;
    }
    return null;
  } catch {
    return null;
  }
}

export async function lerPaginaTikTok(url: string): Promise<TikTokPagina | null> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9' },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const item = parseHidratacaoTikTok(html);
    if (!item) return null;
    const setCookies =
      typeof (res.headers as any).getSetCookie === 'function'
        ? (res.headers as any).getSetCookie()
        : [res.headers.get('set-cookie') || ''];
    const cookies = setCookies
      .map((c: string) => String(c).split(';')[0].trim())
      .filter(Boolean)
      .join('; ');
    return { item, cookies, urlFinal: res.url || url };
  } catch {
    return null;
  }
}

function urlStream(urlOriginal: string, parte: string): string {
  return `/api/stream?fonte=tiktok&parte=${encodeURIComponent(parte)}&url=${encodeURIComponent(urlOriginal)}`;
}

export async function tryTikTokProprio(url: string): Promise<ExtractedMedia | null> {
  const pagina = await lerPaginaTikTok(url);
  if (!pagina) return null;
  const { item } = pagina;
  const autor = item.author?.uniqueId ? `@${item.author.uniqueId}` : 'TikTok Creator';
  const titulo = (item.desc || '').trim() || 'TikTok Video';
  const capa = item.video?.cover || item.video?.originCover || '';
  const musica = item.music?.playUrl || '';

  // Post de fotos (Photo Mode): imagens na ordem + som separado.
  // Sem promessa de vídeo montado (renderizador exige ffmpeg/estado
  // que a função serverless não tem; código mantido no núcleo).
  const imagens: string[] = (item.imagePost?.images || [])
    .map((img: any) => img?.imageURL?.urlList?.[0])
    .filter(Boolean);
  if (imagens.length > 0) {
    // Bitrate medido no arquivo (tamanho/duração via HEAD com os
    // cookies anônimos da página); sem medida, nenhum número.
    let audioBitrateKbps: number | undefined;
    const duracaoMusica = Math.round(item.music?.duration || 0);
    if (musica && duracaoMusica > 0) {
      const bytes = await fetch(musica, {
        method: 'HEAD',
        headers: {
          'User-Agent': UA,
          Referer: 'https://www.tiktok.com/',
          ...(pagina.cookies ? { Cookie: pagina.cookies } : {}),
        },
        signal: AbortSignal.timeout(3000),
      }).then((h) => Number(h.headers.get('content-length') || 0)).catch(() => 0);
      if (bytes > 0) audioBitrateKbps = Math.round((bytes * 8) / duracaoMusica / 1000);
    }
    return {
      id: String(item.id || Date.now()),
      title: titulo,
      author: autor,
      duration: duracaoMusica,
      thumbnail: capa || imagens[0],
      platform: 'tiktok',
      platformLabel: 'TikTok (Photo Mode)',
      directVideoUrl: '',
      audioUrl: musica ? urlStream(url, 'audio') : undefined,
      mediaType: 'image',
      imageUrl: imagens[0],
      images: imagens,
      qualities: [],
      sourceUrl: url,
      isPhotoMode: true,
      photoCount: imagens.length,
      hasAudio: Boolean(musica),
      audioBitrateKbps,
      note: musica
        ? `Post de fotos com ${imagens.length} imagens: baixe cada foto na ordem e a música separada${audioBitrateKbps ? ` (${audioBitrateKbps} kbps medidos no arquivo)` : ''}.`
        : `Post de fotos com ${imagens.length} imagens: baixe cada foto na ordem. A música não veio junto neste link.`,
    };
  }

  const escada: any[] = Array.isArray(item.video?.bitrateInfo)
    ? [...item.video.bitrateInfo].sort((a, b) => (b.Bitrate || 0) - (a.Bitrate || 0))
    : [];
  const temVideo = escada.length > 0 || item.video?.playAddr;
  if (!temVideo) {
    // Sem vídeo entregável: capa baixável sempre (regra da casa).
    if (!capa) return null;
    return {
      id: String(item.id || Date.now()),
      title: titulo,
      author: autor,
      duration: 0,
      thumbnail: capa,
      platform: 'tiktok',
      platformLabel: 'TikTok',
      directVideoUrl: '',
      mediaType: 'image',
      imageUrl: capa,
      qualities: [],
      sourceUrl: url,
      note: 'O TikTok não entregou o vídeo deste link sem login; a capa está baixável abaixo.',
    };
  }

  const qualities = escada.map((b: any, i: number) => ({
    // Menor lado + dimensões reais (Height sozinho inflava vertical).
    ...(b.PlayAddr?.Width && b.PlayAddr?.Height
      ? rotuloQualidade(b.PlayAddr.Width, b.PlayAddr.Height, ' (Sem marca)')
      : { quality: b.GearName || `q${i}`, label: 'Original (Sem marca)' }),
    url: urlStream(url, `video:${b.GearName || i}`),
    width: b.PlayAddr?.Width || undefined,
    height: b.PlayAddr?.Height || undefined,
    videoBitrateKbps: b.Bitrate ? Math.round(b.Bitrate / 1000) : undefined,
  }));
  return {
    id: String(item.id || Date.now()),
    title: titulo,
    author: autor,
    duration: Math.round(item.video?.duration || 0),
    thumbnail: capa,
    platform: 'tiktok',
    platformLabel: 'TikTok',
    directVideoUrl: urlStream(url, 'video'),
    audioUrl: musica ? urlStream(url, 'audio') : undefined,
    mediaType: 'video',
    qualities,
    width: item.video?.width,
    height: item.video?.height,
    sourceUrl: url,
  };
}

// Handler de /api/stream?fonte=tiktok&parte=video|video:<gear>|audio&url=
// Relê a página (cookies frescos), escolhe a URL do CDN e transmite.
export async function handlerStreamTikTok(req: any, res: any) {
  try {
    const rawUrl = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url;
    const parte = String(
      Array.isArray(req.query.parte) ? req.query.parte[0] : req.query.parte || 'video'
    );
    const filename = String(
      Array.isArray(req.query.filename) ? req.query.filename[0] : req.query.filename || ''
    );
    if (!rawUrl || typeof rawUrl !== 'string') return res.status(400).send('URL necessária.');
    let host = '';
    try {
      host = new URL(rawUrl).hostname.toLowerCase();
    } catch {
      return res.status(400).send('URL inválida.');
    }
    // Domínio exato ou subdomínio (endsWith aceitava faketiktok.com).
    const hostOk = (d: string) => host === d || host.endsWith('.' + d);
    if (!hostOk('tiktok.com') && !hostOk('douyin.com')) {
      return res.status(400).send('Fonte não suportada.');
    }
    const pagina = await lerPaginaTikTok(rawUrl);
    if (!pagina) return res.status(502).send('Não consegui reler a página do TikTok.');
    const { item, cookies } = pagina;
    let alvo = '';
    if (parte === 'audio') {
      alvo = item.music?.playUrl || '';
    } else {
      const escada: any[] = Array.isArray(item.video?.bitrateInfo)
        ? [...item.video.bitrateInfo].sort((a, b) => (b.Bitrate || 0) - (a.Bitrate || 0))
        : [];
      const gear = parte.startsWith('video:') ? parte.slice(6) : '';
      const escolhida =
        escada.find((b: any) => b.GearName === gear) || escada[0];
      alvo = escolhida?.PlayAddr?.UrlList?.[0] || item.video?.playAddr || '';
    }
    if (!alvo) return res.status(404).send('Mídia não encontrada nesta página.');

    const headers: Record<string, string> = {
      'User-Agent': UA,
      Referer: 'https://www.tiktok.com/',
    };
    if (cookies) headers.Cookie = cookies;
    if (req.headers.range) headers.Range = String(req.headers.range);
    // Timeout até os cabeçalhos; o corpo do download pode demorar.
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), 20000);
    let upstream: Response;
    try {
      upstream = await fetch(alvo, { headers, redirect: 'follow', signal: controle.signal });
    } finally {
      clearTimeout(timer);
    }
    if (!upstream.ok && upstream.status !== 206) {
      return res.status(502).send('O CDN do TikTok recusou a entrega agora.');
    }
    res.status(upstream.status === 206 ? 206 : 200);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const v = upstream.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    const nome = (filename || 'downhub-tiktok.mp4').replace(/[/\\?%*:|"<>]/g, '_');
    // Prévia inline; attachment só quando o download pede.
    const querDownload = String(req.query.download || '') === 'true' || String(req.query.download || '') === '1';
    res.setHeader('Content-Disposition', querDownload
      ? `attachment; filename="${encodeURIComponent(nome)}"; filename*=UTF-8''${encodeURIComponent(nome)}`
      : 'inline');
    if (!upstream.body) return res.end();
    const reader = (upstream.body as any).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.write(Buffer.from(value))) await new Promise((r) => res.once('drain', r));
    }
    return res.end();
  } catch (e: any) {
    console.warn('[downhub] stream tiktok falhou:', e?.name || e?.message || e);
    if (!res.headersSent) return res.status(502).send('Falha ao transmitir mídia.');
    return res.end();
  }
}
