// Testes dos extratores do pacote abertas: Streamable, Internet
// Archive e Wikimedia Commons. Fixtures no formato real medido em
// 20/12/2026 (assinaturas/URLs encurtadas). Nenhum teste bate na
// rede: fetch é mockado.
//
// Rodar: npx tsx --test testes/abertas.test.mts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  extrairIdStreamable,
  normalizarUrlCdn,
  parseStreamableApi,
  parseStreamablePagina,
  tryStreamable,
  type FetchFn as FetchStreamable,
} from '../nucleo/streamable.ts';
import {
  duracaoArchive,
  extrairIdArchive,
  parseArchiveMetadata,
  tryArchive,
  type FetchFn as FetchArchive,
} from '../nucleo/archive.ts';
import {
  UA_WIKIMEDIA,
  extrairTituloWikimedia,
  parseWikimedia,
  tryWikimedia,
  type FetchFn as FetchWikimedia,
} from '../nucleo/wikimedia.ts';
import { detectPlatform } from '../nucleo/extractors.ts';

const fixture = (nome: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/abertas/${nome}`, import.meta.url), 'utf8'));

const fetchJson = (status: number, dados: unknown) =>
  (async () => ({
    status,
    text: async () => JSON.stringify(dados),
    json: async () => dados,
  })) as unknown as FetchStreamable & FetchArchive & FetchWikimedia;

// ---------- Roteamento por host ----------

test('roteamento: streamable/archive/wikimedia antes do direct e do genérico', () => {
  assert.equal(detectPlatform('https://streamable.com/h9mjez').key, 'streamable');
  assert.equal(detectPlatform('https://archive.org/details/BigBuckBunny_124').key, 'archive');
  // Link de arquivo do Archive/Wikimedia não cai no "direct" pelado:
  // o extrator entrega qualidades + capa.
  assert.equal(
    detectPlatform('https://archive.org/download/Sintel/sintel.mp4').key, 'archive');
  assert.equal(
    detectPlatform('https://upload.wikimedia.org/wikipedia/commons/c/c0/Big_Buck_Bunny_4K.webm').key,
    'wikimedia');
  assert.equal(
    detectPlatform('https://commons.wikimedia.org/wiki/File:Cat_eating_peas.ogv').key, 'wikimedia');
  assert.equal(
    detectPlatform('https://pt.wikipedia.org/wiki/File:Cat_eating_peas.ogv').key, 'wikimedia');
  // Artigo da Wikipédia e página comum do Archive: fluxo genérico.
  assert.equal(detectPlatform('https://pt.wikipedia.org/wiki/Gato').key, 'web');
  assert.equal(detectPlatform('https://archive.org/advancedsearch.php?q=gato').key, 'web');
});

// ---------- Streamable ----------

test('streamable: extrai id de todas as formas de link', () => {
  assert.equal(extrairIdStreamable('https://streamable.com/moo'), 'moo');
  assert.equal(extrairIdStreamable('https://streamable.com/e/ea96'), 'ea96');
  assert.equal(extrairIdStreamable('https://streamable.com/o/moo'), 'moo');
  assert.equal(extrairIdStreamable('https://streamable.com/s/tn8g7/arrxnt'), 'tn8g7');
  assert.equal(extrairIdStreamable('https://www.streamable.com/h9mjez?x=1'), 'h9mjez');
  assert.equal(extrairIdStreamable('https://streamable.com/login'), null);
  assert.equal(extrairIdStreamable('https://exemplo.com/moo'), null);
});

test('streamable: normaliza url malformada https:https://', () => {
  assert.equal(
    normalizarUrlCdn('https:https://cdn-cf-west.streamable.com/video/x.mp4?a=1&amp;b=2'),
    'https://cdn-cf-west.streamable.com/video/x.mp4?a=1&b=2'
  );
});

test('streamable: api h9mjez entrega 1080p + 360p + capa', () => {
  const m = parseStreamableApi(fixture('streamable-h9mjez.json'), 'h9mjez', 'https://streamable.com/h9mjez')!;
  assert.equal(m.mediaType, 'video');
  assert.equal(m.platform, 'streamable');
  assert.equal(m.format, 'MP4');
  assert.equal(m.qualities.length, 2);
  assert.equal(m.qualities[0].label, '1080p');
  assert.equal(m.qualities[1].label, '360p');
  assert.ok(m.qualities[0].size); // tamanho sempre que a API entrega
  assert.match(m.directVideoUrl, /cdn-cf-east\.streamable\.com\/video\/mp4\/h9mjez\.mp4/);
  assert.match(m.thumbnail, /image\/h9mjez\.jpg/);
  assert.equal(m.duration, 63);
  assert.equal(m.hasAudio, true);
  assert.equal(m.filesize, 47681776);
});

test('streamable: api moo corrige url e usa título', () => {
  const m = parseStreamableApi(fixture('streamable-moo.json'), 'moo', 'https://streamable.com/moo')!;
  assert.equal(m.title, `"Please don't eat me!"`);
  assert.match(m.directVideoUrl, /^https:\/\/cdn-cf-west\.streamable\.com\//);
  assert.equal(m.qualities[0].label, '480p');
  assert.equal(m.qualities[0].size, undefined); // size 0 em vídeo antigo
});

test('streamable: sem mp4 pronto cai pra capa, nunca trava', () => {
  const m = parseStreamableApi(
    { status: 1, title: 'Processando', thumbnail_url: 'https://cdn-cf-east.streamable.com/image/x.jpg', files: {} },
    'abc12', 'https://streamable.com/abc12'
  )!;
  assert.equal(m.mediaType, 'image');
  assert.equal(m.imageUrl, m.thumbnail);
  assert.match(m.note!, /capa/);
});

test('streamable: página og como plano B', () => {
  const html = `<meta property="og:title" content="Watch &quot;Oi&quot; | Streamable">
    <meta property="og:image" content="https://cdn-cf-east.streamable.com/image/tn8g7.jpg?Expires=1&amp;Signature=x">
    <meta property="og:video" content="https://cdn-cf-east.streamable.com/video/mp4/tn8g7.mp4?Expires=1&amp;Signature=x">
    <meta property="og:video:width" content="1280"><meta property="og:video:height" content="720">`;
  const m = parseStreamablePagina(html, 'tn8g7', 'https://streamable.com/tn8g7')!;
  assert.equal(m.title, '"Oi"');
  assert.equal(m.qualities[0].label, '720p');
  assert.ok(!m.directVideoUrl.includes('&amp;'));
});

test('streamable: 404 da api é null honesto, sem cair pra página', async () => {
  let chamadas = 0;
  const fetch404 = (async () => {
    chamadas += 1;
    return { status: 404, text: async () => 'Video does not exist', json: async () => ({}) };
  }) as unknown as FetchStreamable;
  assert.equal(await tryStreamable('https://streamable.com/naoexiste123', fetch404), null);
  assert.equal(chamadas, 1);
});

// ---------- Internet Archive ----------

test('archive: extrai id das formas de link', () => {
  assert.equal(extrairIdArchive('https://archive.org/details/BigBuckBunny_124'), 'BigBuckBunny_124');
  assert.equal(extrairIdArchive('https://archive.org/details/Sintel/page/n1'), 'Sintel');
  assert.equal(extrairIdArchive('https://archive.org/embed/ElephantsDream'), 'ElephantsDream');
  assert.equal(extrairIdArchive('https://archive.org/download/Sintel/sintel.mp4'), 'Sintel');
  assert.equal(extrairIdArchive('https://archive.org/advancedsearch.php?q=x'), null);
});

test('archive: duração nos formatos reais', () => {
  assert.equal(duracaoArchive('596.5'), 597);
  assert.equal(duracaoArchive('00:20'), 20);
  assert.equal(duracaoArchive('1:02:03'), 3723);
  assert.equal(duracaoArchive(20), 20);
  assert.equal(duracaoArchive(undefined), 0);
});

test('archive: vídeo prefere MP4 h.264, capa do item', () => {
  const m = parseArchiveMetadata(fixture('archive-bbb.json'), 'BigBuckBunny_124', 'https://archive.org/details/BigBuckBunny_124')!;
  assert.equal(m.mediaType, 'video');
  assert.equal(m.platform, 'archive');
  assert.equal(m.format, 'MP4');
  assert.equal(m.title, 'Big Buck Bunny');
  assert.match(m.directVideoUrl, /download\/BigBuckBunny_124\/Content\/big_buck_bunny_720p_surround\.mp4$/);
  assert.equal(m.qualities[0].format, 'MP4');
  assert.equal(m.qualities.at(-1)!.format, 'AVI');
  // Tamanho em toda qualidade: arquivo do Archive pode ser gigante.
  for (const q of m.qualities) assert.ok(q.size, q.label);
  assert.match(m.thumbnail, /__ia_thumb\.jpg$/);
  assert.equal(m.duration, 597);
});

test('archive: áudio lista faixas MP3 por bitrate real', () => {
  const m = parseArchiveMetadata(fixture('archive-audio.json'), 'ENGLISHQuestions_201801', 'https://archive.org/details/ENGLISHQuestions_201801')!;
  assert.equal(m.mediaType, 'audio');
  assert.equal(m.format, 'MP3');
  assert.equal(m.qualities.length, 2);
  assert.equal(m.qualities[0].audioBitrateKbps, 109);
  assert.equal(m.audioBitrateKbps, 109);
  assert.match(m.audioUrl!, /Carefree\.mp3$/);
  assert.equal(m.duration, 20);
  assert.match(m.note!, /2 faixas/);
});

test('archive: item inexistente ({}) é null honesto', async () => {
  assert.equal(parseArchiveMetadata({}, 'nada', 'https://archive.org/details/nada'), null);
  assert.equal(
    await tryArchive('https://archive.org/details/nada-xyz', fetchJson(200, {})),
    null
  );
});

test('archive: item sem mídia conhecida entrega capa definitiva', () => {
  const m = parseArchiveMetadata(
    { metadata: { title: 'Livro', mediatype: 'texts' },
      files: [{ name: 'livro.pdf', format: 'Text PDF', size: '123' }] },
    'livro', 'https://archive.org/details/livro'
  )!;
  assert.equal(m.mediaType, 'image');
  assert.equal(m.somenteCapaDefinitiva, true);
  assert.match(m.imageUrl!, /services\/img\/livro$/);
  assert.match(m.note!, /capa/);
});

// ---------- Wikimedia Commons ----------

test('wikimedia: extrai título de página e de arquivo direto', () => {
  assert.equal(
    extrairTituloWikimedia('https://commons.wikimedia.org/wiki/File:Cat_eating_peas.ogv'),
    'File:Cat_eating_peas.ogv'
  );
  assert.equal(
    extrairTituloWikimedia('https://upload.wikimedia.org/wikipedia/commons/2/2a/Cat_eating_peas.ogv'),
    'File:Cat_eating_peas.ogv'
  );
  assert.equal(
    extrairTituloWikimedia('https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/Cat_eating_peas.ogv/500px-Cat_eating_peas.ogv.jpg'),
    'File:Cat_eating_peas.ogv'
  );
  assert.equal(
    extrairTituloWikimedia('https://upload.wikimedia.org/wikipedia/commons/transcoded/c/c0/Big_Buck_Bunny_4K.webm/Big_Buck_Bunny_4K.webm.480p.vp9.webm'),
    'File:Big_Buck_Bunny_4K.webm'
  );
  assert.equal(extrairTituloWikimedia('https://commons.wikimedia.org/wiki/Category:Cats'), null);
});

test('wikimedia: vídeo entrega transcodificados + original + capa JPG', () => {
  const m = parseWikimedia(fixture('wikimedia-gato.json'), 'File:Cat_eating_peas.ogv', 'https://commons.wikimedia.org/wiki/File:Cat_eating_peas.ogv')!;
  assert.equal(m.mediaType, 'video');
  assert.equal(m.platform, 'wikimedia');
  // DASH .mpd fora; 360p mov lidera, depois 240p webm, original por último
  assert.deepEqual(m.qualities.map((q) => q.label), ['360p · MOV', '240p · WEBM', 'Original · OGV']);
  assert.equal(m.format, 'MOV'); // formato do principal, não disfarce de MP4
  assert.equal(m.directVideoUrl, m.qualities[0].url);
  // Original rotulado e com tamanho; transcodificado com tamanho
  // derivado do bandwidth oficial.
  assert.ok(m.qualities.at(-1)!.size);
  assert.ok(m.qualities[0].size);
  assert.match(m.note!, /WebM\/OGV/);
  assert.match(m.thumbnail, /500px-Cat_eating_peas\.ogv\.jpg$/);
  assert.ok(!m.thumbnail.includes('utm_'));
  assert.equal(m.duration, 50);
});

test('wikimedia: imagem entrega original sem rastreio', () => {
  const m = parseWikimedia(fixture('wikimedia-imagem.json'), 'File:Example.jpg', 'https://commons.wikimedia.org/wiki/File:Example.jpg')!;
  assert.equal(m.mediaType, 'image');
  assert.equal(m.imageUrl, 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg');
  assert.equal(m.somenteCapaDefinitiva, true);
});

test('wikimedia: arquivo missing é null', () => {
  const dados = { query: { pages: { '-1': { ns: 6, title: 'File:Nada.jpg', missing: '' } } } };
  assert.equal(parseWikimedia(dados, 'File:Nada.jpg', 'https://commons.wikimedia.org/wiki/File:Nada.jpg'), null);
});

test('wikimedia: chamada usa UA identificável e videoinfo', async () => {
  let urlChamada = '';
  let ua = '';
  const fetchEspiao = (async (url: string, init?: { headers?: Record<string, string> }) => {
    urlChamada = url;
    ua = init?.headers?.['User-Agent'] || '';
    const dados = fixture('wikimedia-imagem.json');
    return { status: 200, text: async () => JSON.stringify(dados), json: async () => dados };
  }) as unknown as FetchWikimedia;
  const m = await tryWikimedia('https://commons.wikimedia.org/wiki/File:Example.jpg', fetchEspiao);
  assert.equal(m?.mediaType, 'image');
  assert.equal(ua, UA_WIKIMEDIA);
  assert.match(urlChamada, /prop=imageinfo%7Cvideoinfo|prop=imageinfo\|videoinfo/);
});
