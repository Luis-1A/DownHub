// Testes do extrator SoundCloud. Fixtures = hidratação real das
// páginas públicas (20/12/2026) com client_id/track_authorization
// trocados por valores de fixture. Nenhum teste bate na rede: fetch
// é mockado.
//
// Rodar: npx tsx --test testes/soundcloud.test.mts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseSoundCloudUrl,
  parseSoundCloudHtml,
  extrairHidratacao,
  capaAlta,
  bitratePresetKbps,
  candidatosAbertos,
  ehDrm,
  trySoundCloud,
  parsePlaylistHls,
  montarArquivoHlsFmp4,
  handlerStreamSoundCloud,
  type FetchFn
} from '../nucleo/soundcloud.ts';

const independente = readFileSync(new URL('./fixtures/soundcloud/independente.html', import.meta.url), 'utf8');
const gravadora = readFileSync(new URL('./fixtures/soundcloud/gravadora-drm.html', import.meta.url), 'utf8');

test('parseSoundCloudUrl: faixa, set, curto, privado e recusas', () => {
  assert.deepEqual(parseSoundCloudUrl('https://soundcloud.com/forss/flickermood'), {
    tipo: 'faixa',
    usuario: 'forss',
    slug: 'flickermood',
    segredo: undefined
  });
  assert.equal(parseSoundCloudUrl('https://m.soundcloud.com/forss/flickermood')?.tipo, 'faixa');
  assert.equal(parseSoundCloudUrl('https://soundcloud.com/forss/sets/album-x')?.tipo, 'set');
  assert.equal(parseSoundCloudUrl('https://on.soundcloud.com/abc123')?.tipo, 'curto');
  assert.equal(
    parseSoundCloudUrl('https://soundcloud.com/forss/flickermood/s-token123')?.segredo,
    's-token123'
  );
  // Reservados e fora da plataforma não são faixa.
  assert.equal(parseSoundCloudUrl('https://soundcloud.com/discover'), null);
  assert.equal(parseSoundCloudUrl('https://soundcloud.com/forss'), null);
  assert.equal(parseSoundCloudUrl('https://soundcloud.com/forss/tracks'), null);
  assert.equal(parseSoundCloudUrl('https://soundcloud.com.evil.com/forss/flickermood'), null);
  assert.equal(parseSoundCloudUrl('https://evilsoundcloud.com/forss/flickermood'), null);
  assert.equal(parseSoundCloudUrl('não é url'), null);
});

test('extrairHidratacao aguenta ]; dentro de string', () => {
  const html = '<script>window.__sc_hydration = [{"hydratable":"x","data":"a];b"}];</script>';
  assert.deepEqual(extrairHidratacao(html), [{ hydratable: 'x', data: 'a];b' }]);
  assert.equal(extrairHidratacao('<html>sem nada</html>'), null);
});

test('capaAlta sobe pra t500x500 e recusa host estranho', () => {
  assert.equal(
    capaAlta('https://i1.sndcdn.com/artworks-000067273316-smsiqx-large.jpg'),
    'https://i1.sndcdn.com/artworks-000067273316-smsiqx-t500x500.jpg'
  );
  assert.equal(capaAlta('https://evil.com/artworks-x-large.jpg'), '');
  assert.equal(capaAlta(''), '');
});

test('fixture independente: AAC 160k aberto primeiro, capa alta, client_id da página', () => {
  const faixa = parseSoundCloudHtml(independente);
  assert.ok(faixa);
  assert.equal(faixa.titulo, 'Flickermood');
  assert.equal(faixa.autor, 'Forss');
  assert.equal(Math.round(faixa.duracaoSegundos), 214);
  assert.match(faixa.capa, /-t500x500\.jpg$/);
  assert.equal(faixa.clientId, 'CLIENT_ID_FIXTURE_0000000000000');
  const candidatos = candidatosAbertos(faixa);
  assert.equal(candidatos[0].preset, 'aac_160k');
  assert.equal(candidatos[0].protocolo, 'hls');
  assert.equal(bitratePresetKbps(candidatos[0].preset), 160);
  // abr_sq (audio/mpegurl) resolveu 404 ao vivo: nem entra nos candidatos.
  assert.ok(candidatos.every((t) => !ehDrm(t) && !t.preset.startsWith('abr_')));
});

test('fixture gravadora: só DRM, nenhum candidato aberto', () => {
  const faixa = parseSoundCloudHtml(gravadora);
  assert.ok(faixa);
  assert.equal(faixa.titulo, 'bad guy');
  assert.ok(faixa.transcodings.length >= 2);
  assert.ok(faixa.transcodings.every(ehDrm));
  assert.deepEqual(candidatosAbertos(faixa), []);
  assert.match(faixa.capa, /-t500x500\.jpg$/);
});

function fetchMock(rotas: (url: string) => Response | null): FetchFn {
  return async (url: string) => {
    const resposta = rotas(url);
    if (!resposta) return new Response('não achei', { status: 404 });
    // Response.url é somente leitura e vem vazia no mock: o fetcher usa
    // `resposta.url || url`, então vazio = a própria URL pedida. ok.
    return resposta;
  };
}

test('trySoundCloud independente: prova a troca e entrega a rota de stream', async () => {
  const pedidos: string[] = [];
  const media = await trySoundCloud(
    'https://soundcloud.com/forss/flickermood',
    fetchMock((url) => {
      pedidos.push(url);
      if (url === 'https://soundcloud.com/forss/flickermood') {
        return new Response(independente, { status: 200 });
      }
      if (url.startsWith('https://api-v2.soundcloud.com/media/')) {
        assert.match(url, /client_id=CLIENT_ID_FIXTURE/);
        if (url.includes('/stream/hls') && pedidos.length > 2) {
          // abr_sq e afins podem falhar: só o primeiro precisa dar certo.
        }
        return Response.json({
          url: 'https://playback.media-streaming.soundcloud.cloud/x/aac_160k/y/playlist.m3u8?Policy=fixture'
        });
      }
      return null;
    })
  );
  assert.ok(media);
  assert.equal(media.platform, 'soundcloud');
  assert.equal(media.mediaType, 'audio');
  assert.equal(media.audioBitrateKbps, 160);
  // Playlist crua nunca é download: audioUrl/qualities são /api/stream.
  assert.match(media.audioUrl ?? '', /^\/api\/stream\?fonte=soundcloud&preset=aac_160k&url=/);
  assert.ok(media.qualities.every((q) => q.url.startsWith('/api/stream?fonte=soundcloud')));
  assert.ok(!media.qualities.some((q) => q.url.includes('.m3u8')));
  assert.match(media.thumbnail, /-t500x500\.jpg$/);
  assert.ok(media.qualities.length >= 1);
});

test('trySoundCloud gravadora: capa garantida + aviso de DRM, sem audioUrl', async () => {
  const media = await trySoundCloud(
    'https://soundcloud.com/billieeilish/bad-guy',
    fetchMock((url) =>
      url === 'https://soundcloud.com/billieeilish/bad-guy'
        ? new Response(gravadora, { status: 200 })
        : null
    )
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.equal(media.audioUrl, undefined);
  assert.match(media.imageUrl ?? '', /sndcdn\.com/);
  assert.match(media.note ?? '', /DRM/);
  assert.equal(media.somenteCapaDefinitiva, true);
});

test('trySoundCloud: página sem hidratação cai na capa og; sem capa, null', async () => {
  const comOg =
    '<html><head><meta property="og:title" content="Set X | SoundCloud">' +
    '<meta property="og:image" content="https://i1.sndcdn.com/artworks-abc-large.jpg"></head></html>';
  const media = await trySoundCloud(
    'https://soundcloud.com/forss/sets/album-x',
    fetchMock(() => new Response(comOg, { status: 200 }))
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.match(media.note ?? '', /Playlist/);

  const nada = await trySoundCloud(
    'https://soundcloud.com/forss/flickermood',
    fetchMock(() => new Response('<html><title>SoundCloud</title></html>', { status: 200 }))
  );
  assert.equal(nada, null);
});

test('trySoundCloud: transcoding aberto mas troca falhando = capa, não erro', async () => {
  const media = await trySoundCloud(
    'https://soundcloud.com/forss/flickermood',
    fetchMock((url) =>
      url === 'https://soundcloud.com/forss/flickermood'
        ? new Response(independente, { status: 200 })
        : new Response('{}', { status: 401 })
    )
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.match(media.imageUrl ?? '', /t500x500/);
});

const PLAYLIST = [
  '#EXTM3U',
  '#EXT-X-VERSION:7',
  '#EXT-X-TARGETDURATION:10',
  '#EXT-X-PLAYLIST-TYPE:VOD',
  '#EXT-X-MAP:URI="https://playback.media-streaming.soundcloud.cloud/x/init.mp4?Policy=f"',
  '#EXTINF:10.007800,',
  'https://playback.media-streaming.soundcloud.cloud/x/data000.m4s?Policy=f',
  '#EXTINF:3.878400,',
  'data001.m4s?Policy=f',
  '#EXT-X-ENDLIST'
].join('\n');

test('parsePlaylistHls: init, segmentos relativos, duração, sem cifra', () => {
  const p = parsePlaylistHls(
    PLAYLIST,
    'https://playback.media-streaming.soundcloud.cloud/x/playlist.m3u8'
  );
  assert.match(p.initUrl, /init\.mp4/);
  assert.equal(p.segmentos.length, 2);
  assert.match(p.segmentos[1], /soundcloud\.cloud\/x\/data001\.m4s/);
  assert.ok(Math.abs(p.duracaoSegundos - 13.8862) < 0.001);
  assert.equal(p.cifrada, false);
  assert.equal(parsePlaylistHls('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k"\nseg.m4s', 'https://x.soundcloud.cloud/p.m3u8').cifrada, true);
});

test('montarArquivoHlsFmp4 concatena na ordem e mede bitrate real', async () => {
  const urlPlaylist = 'https://playback.media-streaming.soundcloud.cloud/x/playlist.m3u8';
  const arquivo = await montarArquivoHlsFmp4(
    urlPlaylist,
    fetchMock((url) => {
      if (url === urlPlaylist) return new Response(PLAYLIST, { status: 200 });
      if (url.includes('init.mp4')) return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      if (url.includes('data000')) return new Response(new Uint8Array(1000).fill(7), { status: 200 });
      if (url.includes('data001')) return new Response(new Uint8Array(500).fill(9), { status: 200 });
      return null;
    })
  );
  assert.ok(arquivo);
  assert.equal(arquivo.bytes.byteLength, 1503);
  assert.deepEqual([...arquivo.bytes.slice(0, 3)], [1, 2, 3]);
  assert.equal(arquivo.bytes[3], 7);
  assert.equal(arquivo.bytes[1003], 9);
  assert.ok(arquivo.bitrateKbpsReal > 0);
});

test('montarArquivoHlsFmp4 recusa playlist cifrada e segmento fora da plataforma', async () => {
  const cifrada = await montarArquivoHlsFmp4(
    'https://playback.media-streaming.soundcloud.cloud/x/playlist.m3u8',
    fetchMock(() => new Response('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k"\nhttps://playback.media-streaming.soundcloud.cloud/x/data000.m4s', { status: 200 }))
  );
  assert.equal(cifrada, null);

  const fora = await montarArquivoHlsFmp4(
    'https://playback.media-streaming.soundcloud.cloud/x/playlist.m3u8',
    fetchMock(() => new Response('#EXTM3U\n#EXTINF:10,\nhttps://evil.com/data000.m4s', { status: 200 }))
  );
  assert.equal(fora, null);
});

// ---------------------------------------------------------------------------
// Handler de streaming (/api/stream?fonte=soundcloud)
// ---------------------------------------------------------------------------

function resMock() {
  const estado = {
    status: 0,
    headers: {} as Record<string, string>,
    partes: [] as Buffer[],
    headersSent: false,
    encerrado: false
  };
  const res: any = {
    get headersSent() {
      return estado.headersSent;
    },
    status(codigo: number) {
      estado.status = codigo;
      return res;
    },
    setHeader(nome: string, valor: string) {
      estado.headers[nome.toLowerCase()] = valor;
    },
    write(parte: Buffer) {
      estado.headersSent = true;
      estado.partes.push(Buffer.from(parte));
      return true;
    },
    send(texto: string) {
      estado.headersSent = true;
      estado.partes.push(Buffer.from(texto));
      estado.encerrado = true;
      return res;
    },
    end() {
      estado.encerrado = true;
      return res;
    }
  };
  return { res, estado };
}

function fetchStreamMock(playlist: string): FetchFn {
  return fetchMock((url) => {
    if (url === 'https://soundcloud.com/forss/flickermood') {
      return new Response(independente, { status: 200 });
    }
    if (url.startsWith('https://api-v2.soundcloud.com/media/')) {
      return Response.json({
        url: 'https://playback.media-streaming.soundcloud.cloud/x/playlist.m3u8?Policy=fixture'
      });
    }
    if (url.includes('playlist.m3u8')) return new Response(playlist, { status: 200 });
    if (url.includes('init.mp4')) return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    if (url.includes('data000')) return new Response(new Uint8Array(1000).fill(7), { status: 200 });
    if (url.includes('data001')) return new Response(new Uint8Array(500).fill(9), { status: 200 });
    return null;
  });
}

test('handlerStreamSoundCloud transmite init+segmentos como .m4a', async () => {
  const { res, estado } = resMock();
  await handlerStreamSoundCloud(
    {
      query: { fonte: 'soundcloud', preset: 'aac_160k', url: 'https://soundcloud.com/forss/flickermood' },
      headers: {},
      method: 'GET'
    },
    res,
    fetchStreamMock(PLAYLIST)
  );
  assert.equal(estado.status, 200);
  assert.equal(estado.headers['content-type'], 'audio/mp4');
  assert.match(estado.headers['content-disposition'], /attachment; filename="Flickermood\.m4a"/);
  const bytes = Buffer.concat(estado.partes);
  assert.equal(bytes.byteLength, 1503);
  assert.deepEqual([...bytes.slice(0, 3)], [1, 2, 3]);
  assert.equal(bytes[3], 7);
  assert.equal(bytes[1003], 9);
});

test('handlerStreamSoundCloud recusa segmento fora da plataforma e URL inválida', async () => {
  const fora = resMock();
  await handlerStreamSoundCloud(
    {
      query: { fonte: 'soundcloud', url: 'https://soundcloud.com/forss/flickermood' },
      headers: {},
      method: 'GET'
    },
    fora.res,
    fetchStreamMock('#EXTM3U\n#EXTINF:10,\nhttps://evil.com/data000.m4s')
  );
  assert.equal(fora.estado.status, 502);
  assert.equal(Buffer.concat(fora.estado.partes).byteLength < 200, true);

  const invalida = resMock();
  await handlerStreamSoundCloud(
    { query: { fonte: 'soundcloud', url: 'https://evil.com/forss/flickermood' }, headers: {}, method: 'GET' },
    invalida.res,
    fetchStreamMock(PLAYLIST)
  );
  assert.equal(invalida.estado.status, 400);
});

test('handlerStreamSoundCloud: faixa de gravadora responde 404 honesto, sem arquivo', async () => {
  const { res, estado } = resMock();
  await handlerStreamSoundCloud(
    {
      query: { fonte: 'soundcloud', url: 'https://soundcloud.com/billieeilish/bad-guy' },
      headers: {},
      method: 'GET'
    },
    res,
    fetchMock((url) =>
      url === 'https://soundcloud.com/billieeilish/bad-guy'
        ? new Response(gravadora, { status: 200 })
        : null
    )
  );
  assert.equal(estado.status, 404);
  assert.match(Buffer.concat(estado.partes).toString(), /DRM/);
});
