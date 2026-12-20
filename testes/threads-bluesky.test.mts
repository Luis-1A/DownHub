// Testes dos extratores Threads e Bluesky. Fixtures sanitizadas no
// formato real medido em 20/12/2026 (hosts/assinaturas trocados).
// Nenhum teste bate na rede: fetch é mockado.
//
// Rodar: npx tsx --test testes/threads-bluesky.test.mts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseThreadsUrl,
  parseThreadsHtml,
  parseThreadsEmbedHtml,
  tryThreads,
  type FetchFn as FetchThreads
} from '../nucleo/threads.ts';
import {
  parseBlueskyUrl,
  parseBlueskyPost,
  pdsDoDocumentoDid,
  tryBluesky,
  type FetchFn as FetchBluesky
} from '../nucleo/bluesky.ts';

const fixture = (pasta: string, nome: string) =>
  readFileSync(new URL(`./fixtures/${pasta}/${nome}`, import.meta.url), 'utf8');
const fixtureJson = (nome: string) => JSON.parse(fixture('bluesky', nome));

// --- Threads: URL -----------------------------------------------------------

test('parseThreadsUrl: .com, .net, /t/ e recusas', () => {
  assert.deepEqual(parseThreadsUrl('https://www.threads.com/@flamengo/post/DhJWY9GkqQT'), {
    usuario: 'flamengo', code: 'DhJWY9GkqQT'
  });
  assert.deepEqual(parseThreadsUrl('https://www.threads.net/@flamengo/post/DhJWY9GkqQT?xmt=abc'), {
    usuario: 'flamengo', code: 'DhJWY9GkqQT'
  });
  assert.deepEqual(parseThreadsUrl('https://www.threads.com/t/DhJWY9GkqQT'), {
    code: 'DhJWY9GkqQT'
  });
  assert.equal(parseThreadsUrl('https://www.threads.com/@flamengo'), null);
  assert.equal(parseThreadsUrl('https://www.instagram.com/p/ABC12345/'), null);
  assert.equal(parseThreadsUrl('https://threads.com.evil.com/@a/post/ABC12345'), null);
  assert.equal(parseThreadsUrl('não é url'), null);
});

// --- Threads: parser --------------------------------------------------------

test('Threads vídeo: casa pelo code, deduplica versões, ignora resposta', () => {
  const media = parseThreadsHtml(
    fixture('threads', 'threads-video.html'),
    { usuario: 'exemplo', code: 'CodigoVideo1' },
    'https://www.threads.com/@exemplo/post/CodigoVideo1'
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'video');
  assert.match(media.directVideoUrl, /video\.mp4/);
  assert.doesNotMatch(media.directVideoUrl, /resposta/);
  assert.equal(media.qualities.length, 1); // 101/102/103 = mesmo arquivo
  assert.equal(media.qualities[0].label, 'MP4 720p');
  assert.equal(media.hasAudio, true);
  assert.equal(media.duration, 15);
  assert.match(media.thumbnail, /capa_video\.jpg/);
  assert.equal(media.author, '@exemplo');
});

test('Threads foto: candidata maior é o original, resultado definitivo', () => {
  const media = parseThreadsHtml(
    fixture('threads', 'threads-foto.html'),
    { usuario: 'exemplo', code: 'CodigoFoto1' },
    'url'
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.match(media.imageUrl || '', /foto_original\.jpg/);
  assert.equal(media.width, 3168);
  assert.equal(media.height, 4096);
  assert.equal(media.somenteCapaDefinitiva, true);
});

test('Threads carrossel misto: vídeo + fotos na ordem', () => {
  const media = parseThreadsHtml(
    fixture('threads', 'threads-carrossel.html'),
    { usuario: 'exemplo', code: 'CodigoCarrossel1' },
    'url'
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'video');
  assert.match(media.directVideoUrl, /item2\.mp4/);
  assert.equal(media.images?.length, 3);
  assert.match(media.images?.[0] || '', /item1\.jpg/);
  assert.match(media.images?.[2] || '', /item3\.jpg/);
  // Fotos ao lado do vídeo precisam ser enxergáveis pela tela:
  // imageUrl/photoCount acompanham, sem isPhotoMode (slideshow).
  assert.equal(media.imageUrl, media.images?.[0]);
  assert.equal(media.photoCount, 3);
  assert.equal(media.isPhotoMode, undefined);
  assert.match(media.note || '', /fotos também/);
});

test('Threads texto (media_type 19): capa definitiva com aviso', () => {
  const media = parseThreadsHtml(
    fixture('threads', 'threads-texto.html'),
    { usuario: 'exemplo', code: 'CodigoTexto1' },
    'url'
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.match(media.imageUrl || '', /capa_texto\.jpg/);
  assert.match(media.note || '', /texto/);
  assert.equal(media.somenteCapaDefinitiva, true);
});

test('Threads sem objeto do post: capa og de reserva; sem og, null', () => {
  const soOg = '<meta property="og:image" content="https://scontent-x.cdninstagram.com/c.jpg?oh=f" />' +
    '<meta property="og:description" content="desc" />';
  const media = parseThreadsHtml(soOg, { usuario: 'exemplo', code: 'CodigoX123' }, 'url');
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  // Reserva: o wiring deixa o fallback tentar o arquivo atrás da capa.
  assert.equal(media.somenteCapaDefinitiva, undefined);
  assert.equal(parseThreadsHtml('<html></html>', { code: 'CodigoX123' }, 'url'), null);
});

test('Threads embed: MP4 + JPG; host estranho recusado', () => {
  const media = parseThreadsEmbedHtml(
    fixture('threads', 'threads-embed.html'),
    { usuario: 'exemplo', code: 'CodigoVideo1' },
    'url'
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'video');
  assert.match(media.directVideoUrl, /embed\.mp4/);
  assert.doesNotMatch(media.directVideoUrl, /&amp;/);
  const estranho = parseThreadsEmbedHtml(
    '<video src="https://evil.example.com/x.mp4"></video>',
    { code: 'CodigoVideo1' },
    'url'
  );
  assert.equal(estranho, null);
});

test('tryThreads: UA simples + Accept, nunca lança em falha de rede', async () => {
  const chamadas: { url: string; headers?: Record<string, string> }[] = [];
  const fetchOk: FetchThreads = async (url, init) => {
    chamadas.push({ url, headers: init?.headers });
    return { status: 200, text: async () => fixture('threads', 'threads-video.html') };
  };
  const media = await tryThreads('https://www.threads.net/@exemplo/post/CodigoVideo1', fetchOk);
  assert.ok(media?.directVideoUrl);
  assert.equal(chamadas[0].headers?.['User-Agent'], 'Mozilla/5.0');
  assert.equal(chamadas[0].headers?.Accept, 'text/html');
  assert.match(chamadas[0].url, /threads\.com/);

  const fetchQuebra: FetchThreads = async () => {
    throw new Error('rede caiu');
  };
  assert.equal(
    await tryThreads('https://www.threads.com/@exemplo/post/CodigoVideo1', fetchQuebra),
    null
  );
  assert.equal(await tryThreads('https://exemplo.com/x', fetchOk), null);
});

test('tryThreads: página só com capa og tenta o embed pelo arquivo', async () => {
  const soOg = '<meta property="og:image" content="https://scontent-x.cdninstagram.com/c.jpg?oh=f" />';
  const fetchMock: FetchThreads = async (url) => ({
    status: 200,
    text: async () => (url.endsWith('/embed') ? fixture('threads', 'threads-embed.html') : soOg)
  });
  const media = await tryThreads('https://www.threads.com/@exemplo/post/CodigoVideo1', fetchMock);
  assert.ok(media);
  assert.equal(media.mediaType, 'video');
  assert.match(media.directVideoUrl, /embed\.mp4/);
});

// --- Bluesky: URL -----------------------------------------------------------

test('parseBlueskyUrl: handle, DID, at:// e recusas', () => {
  assert.deepEqual(parseBlueskyUrl('https://bsky.app/profile/bsky.app/post/3n4pwhcnzok2b'), {
    ator: 'bsky.app', rkey: '3n4pwhcnzok2b'
  });
  assert.deepEqual(
    parseBlueskyUrl('https://bsky.app/profile/did:plc:z72i7hdynmk6r22z27h6tvur/post/3n4pwhcnzok2b'),
    { ator: 'did:plc:z72i7hdynmk6r22z27h6tvur', rkey: '3n4pwhcnzok2b' }
  );
  assert.deepEqual(parseBlueskyUrl('at://did:plc:abc/app.bsky.feed.post/3xyz'), {
    ator: 'did:plc:abc', rkey: '3xyz'
  });
  assert.equal(parseBlueskyUrl('https://bsky.app/profile/bsky.app'), null);
  assert.equal(parseBlueskyUrl('https://bsky.app.evil.com/profile/a/post/3abc'), null);
  assert.equal(parseBlueskyUrl('https://www.threads.com/@a/post/ABC12345'), null);
});

// --- Bluesky: parser --------------------------------------------------------

test('Bluesky vídeo com PDS: original MP4 é a única qualidade (HLS não exposto)', () => {
  const media = parseBlueskyPost(fixtureJson('bluesky-video.json'), {
    pds: 'https://exemplo-pds.host.bsky.network',
    sourceUrl: 'url'
  });
  assert.ok(media);
  assert.equal(media.mediaType, 'video');
  assert.match(media.directVideoUrl, /com\.atproto\.sync\.getBlob/);
  assert.match(media.directVideoUrl, /cid=bafkreiexemplovideo/);
  // Playlist HLS não é download: sem rota que monte os segmentos, ela
  // não aparece como qualidade nem como arquivo principal.
  assert.deepEqual(media.qualities.map((q) => q.format), ['MP4']);
  assert.doesNotMatch(JSON.stringify(media), /playlist\.m3u8/);
  assert.equal(media.filesize, 5005859);
  assert.match(media.thumbnail, /thumbnail\.jpg/);
});

test('Bluesky vídeo sem PDS: capa de reserva com aviso, sem playlist', () => {
  const media = parseBlueskyPost(fixtureJson('bluesky-video.json'), { sourceUrl: 'url' });
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.equal(media.directVideoUrl, '');
  assert.ok(media.imageUrl);
  assert.match(media.note || '', /arquivo original/);
  assert.doesNotMatch(JSON.stringify(media), /\.m3u8/);
  // Reserva: o wiring deixa o fallback tentar atrás da capa.
  assert.equal(media.somenteCapaDefinitiva, undefined);
});

test('Bluesky imagens com PDS: originais via getBlob, na ordem', () => {
  const media = parseBlueskyPost(fixtureJson('bluesky-imagens.json'), {
    pds: 'https://exemplo-pds.host.bsky.network',
    sourceUrl: 'url'
  });
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.equal(media.images?.length, 2);
  assert.match(media.images?.[0] || '', /cid=bafkreiexemploimg1/);
  assert.match(media.images?.[1] || '', /cid=bafkreiexemploimg2/);
  assert.equal(media.photoCount, 2);
  assert.equal(media.somenteCapaDefinitiva, true);
});

test('Bluesky imagens sem PDS: fullsize do CDN', () => {
  const media = parseBlueskyPost(fixtureJson('bluesky-imagens.json'), { sourceUrl: 'url' });
  assert.ok(media);
  assert.match(media.imageUrl || '', /feed_fullsize/);
});

test('Bluesky external: capa do card definitiva; só texto: null', () => {
  const media = parseBlueskyPost(fixtureJson('bluesky-external.json'), { sourceUrl: 'url' });
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.match(media.note || '', /link externo/);
  assert.equal(media.somenteCapaDefinitiva, true);
  const soTexto = {
    thread: {
      post: {
        uri: 'at://did:plc:x/app.bsky.feed.post/3abc',
        author: { did: 'did:plc:x', handle: 'x.bsky.social' },
        record: { text: 'oi' }
      }
    }
  };
  assert.equal(parseBlueskyPost(soTexto, { sourceUrl: 'url' }), null);
  assert.equal(parseBlueskyPost(null, { sourceUrl: 'url' }), null);
  assert.equal(parseBlueskyPost({ thread: { $type: 'app.bsky.feed.defs#notFoundPost' } }, { sourceUrl: 'url' }), null);
});

test('pdsDoDocumentoDid: endpoint público sim, privado/estranho não', () => {
  assert.equal(
    pdsDoDocumentoDid(fixtureJson('did-doc.json')),
    'https://exemplo-pds.host.bsky.network'
  );
  assert.equal(pdsDoDocumentoDid({ service: [] }), '');
  assert.equal(pdsDoDocumentoDid(null), '');
  const doc = (endpoint: string) => ({
    service: [{ type: 'AtprotoPersonalDataServer', serviceEndpoint: endpoint }]
  });
  assert.equal(pdsDoDocumentoDid(doc('http://pds.exemplo.com')), '');
  assert.equal(pdsDoDocumentoDid(doc('https://127.0.0.1')), '');
  assert.equal(pdsDoDocumentoDid(doc('https://localhost')), '');
  assert.equal(pdsDoDocumentoDid(doc('https://interno.local')), '');
  assert.equal(pdsDoDocumentoDid(doc('https://pds.exemplo.com:8443')), '');
  assert.equal(pdsDoDocumentoDid(doc('https://usuario:senha@pds.exemplo.com')), '');
  assert.equal(pdsDoDocumentoDid(doc('https://atproto.brid.gy')), 'https://atproto.brid.gy');
});

test('tryBluesky: resolve handle, post e PDS; nunca lança', async () => {
  const chamadas: string[] = [];
  const fetchMock: FetchBluesky = async (url) => {
    chamadas.push(url);
    if (url.includes('resolveHandle')) {
      return { status: 200, text: async () => '', json: async () => ({ did: 'did:plc:exemplo123' }) };
    }
    if (url.includes('getPostThread')) {
      return { status: 200, text: async () => '', json: async () => fixtureJson('bluesky-video.json') };
    }
    if (url.includes('plc.directory')) {
      return { status: 200, text: async () => '', json: async () => fixtureJson('did-doc.json') };
    }
    return { status: 404, text: async () => '', json: async () => ({}) };
  };
  const media = await tryBluesky(
    'https://bsky.app/profile/exemplo.bsky.social/post/3exemplovideo',
    fetchMock
  );
  assert.ok(media);
  assert.match(media.directVideoUrl, /getBlob/);
  assert.deepEqual(media.qualities.map((q) => q.label), ['MP4 original 1080x1620']);
  // Nenhuma playlist é buscada nem exposta.
  assert.ok(chamadas.every((u) => !u.includes('.m3u8')));

  const fetchQuebra: FetchBluesky = async () => {
    throw new Error('rede caiu');
  };
  assert.equal(
    await tryBluesky('https://bsky.app/profile/bsky.app/post/3abc', fetchQuebra),
    null
  );
});
