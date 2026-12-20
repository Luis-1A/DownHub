// Testes dos extratores de plataformas novas (Kwai, Telegram, Pinterest
// e genérico Open Graph). Fixtures mínimas montadas a partir das
// estruturas reais das páginas públicas; nenhum teste bate na rede —
// os fetchers rodam com fetch mockado.
//
// Rodar: npx tsx --test testes/plataformas-novas.test.mts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseKwaiUrl,
  parseKwaiHtml,
  tryKwai,
  parseTelegramUrl,
  parseTelegramHtml,
  tryTelegram,
  parsePinterestUrl,
  parsePinterestHtml,
  tryPinterest,
  parseGenericoOgHtml,
  tryPlataformasNovas
} from '../nucleo/plataformas-novas.ts';

// ---------------------------------------------------------------------------
// Kwai
// ---------------------------------------------------------------------------

const KWAI_ID_ALVO = '1111111111111111111';

// Página SSR no formato real: Nuxt minificado, feed com vizinhos antes e
// depois do alvo, valores repetidos como variáveis (capa = c, duração = d).
const KWAI_HTML = `<!doctype html><html><head>
<meta property="og:title" content="Título do alvo | Kwai">
<meta property="og:description" content="Descrição do alvo">
<meta property="og:image" content="https://p16-kimg.kwai.net/kimg/capa-og.jpg">
<meta property="og:image:width" content="720">
<meta property="og:image:height" content="1280">
</head><body>
<script>window.__NUXT__=(function(a,b,c,d,e,f){var Q=[];Q[0]={caption:"vizinho um",photo_id_str:"2222222222222222222",user_name:"Vizinho",kwai_id:"vizinho1",main_mv_urls:[{cdn:"ak-br-cdn.kwai.net",url:"https:\\u002F\\u002Fak-br-cdn.kwai.net\\u002Fupic\\u002Fvizinho1.mp4"}],cover_thumbnail_urls:[{cdn:"p16-kimg.kwai.net",url:"https://p16-kimg.kwai.net/kimg/vizinho1.jpg"}]};Q[1]={caption:f,photo_id_str:"${KWAI_ID_ALVO}",user_name:"Alvo Silva",kwai_id:"alvo",main_mv_urls:[{cdn:"ak-br-cdn.kwai.net",url:"https:\\u002F\\u002Fak-br-cdn.kwai.net\\u002Fupic\\u002Falvo_b.mp4?tag=abc"},{cdn:"aws-br-cdn.kwai.net",url:"https://aws-br-cdn.kwai.net/upic/alvo_b.mp4?tag=def"}],cover_thumbnail_urls:[{cdn:"p16-kimg.kwai.net",url:c},{cdn:"p1-kimg.kwai.net",url:"https://p1-kimg.kwai.net/kimg/capa-alvo-2.jpg"}],transcode_manifest_info:{version:"2.0.0",adaptationSet:[{duration:d,representation:[{id:1,url:"https://aws-br-cdn.kwai.net/upic/alvo_sl200.mp4?tag=x",backupUrl:["https://ak-br-cdn.kwai.net/upic/alvo_sl200.mp4?tag=y"],avgBitrate:600,width:a,height:b,qualityType:e},{id:2,url:"https://aws-br-cdn.kwai.net/upic/alvo_sl100.mp4",avgBitrate:300,width:360,height:640,qualityType:"sd"}]}]},view_count:1234};Q[2]={caption:"vizinho dois",photo_id_str:"3333333333333333333",user_name:"Vizinho Dois",kwai_id:"vizinho2",main_mv_urls:[{cdn:"ak-br-cdn.kwai.net",url:"https://ak-br-cdn.kwai.net/upic/vizinho2.mp4"}],cover_thumbnail_urls:[{cdn:"p16-kimg.kwai.net",url:"https://p16-kimg.kwai.net/kimg/vizinho2.jpg"}]};return{data:Q}}(720,1280,"https://p16-kimg.kwai.net/kimg/capa-alvo.jpg",33233,"ohd","Legenda do alvo"));</script>
</body></html>`;

test('Kwai: casa o photo_id_str certo entre vários vídeos do feed', () => {
  const media = parseKwaiHtml(KWAI_HTML, {
    id: KWAI_ID_ALVO,
    usuario: 'alvo',
    tipo: 'video',
    sourceUrl: `https://www.kwai.com/@alvo/video/${KWAI_ID_ALVO}`
  });
  assert.ok(media);
  assert.equal(media.platform, 'kwai');
  assert.equal(media.mediaType, 'video');
  // main_mv_urls[0] do alvo, nunca o MP4 do vizinho.
  assert.equal(media.directVideoUrl, 'https://ak-br-cdn.kwai.net/upic/alvo_b.mp4?tag=abc');
  assert.ok(!media.qualities.some((q) => q.url.includes('vizinho')));
  // Original + 2 representações do transcode, maior primeiro entre elas.
  assert.equal(media.qualities.length, 3);
  assert.equal(media.qualities[0].quality, 'original');
  assert.equal(media.qualities[1].quality, '1280p');
  assert.equal(media.qualities[2].quality, '640p');
  // Capa do cover_thumbnail_urls[0], resolvendo a variável minificada.
  assert.equal(media.thumbnail, 'https://p16-kimg.kwai.net/kimg/capa-alvo.jpg');
  assert.equal(media.title, 'Título do alvo');
  assert.equal(media.author, '@alvo');
  assert.equal(media.duration, 33);
  assert.equal(media.width, 720);
  assert.equal(media.height, 1280);
});

test('Kwai: sem objeto casado, cai pra capa do og:image', () => {
  const media = parseKwaiHtml(KWAI_HTML, {
    id: '9999999999999999999',
    usuario: 'alvo',
    tipo: 'video',
    sourceUrl: 'https://www.kwai.com/@alvo/video/9999999999999999999'
  });
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.equal(media.directVideoUrl, '');
  assert.equal(media.imageUrl, 'https://p16-kimg.kwai.net/kimg/capa-og.jpg');
});

test('Kwai: JSON estruturado também é reconhecido', () => {
  const html = `<html><head><meta property="og:title" content="Vídeo JSON"></head><body>
  <script type="application/json">${JSON.stringify({
    feed: [
      {
        photo_id_str: '4444444444444444444',
        caption: 'legenda',
        kwai_id: 'alvo',
        main_mv_urls: [{ url: 'https://ak-br-cdn.kwai.net/upic/json.mp4' }],
        cover_thumbnail_urls: [{ url: 'https://p16-kimg.kwai.net/kimg/json.jpg' }]
      }
    ]
  })}</script></body></html>`;
  const media = parseKwaiHtml(html, {
    id: '4444444444444444444',
    sourceUrl: 'https://www.kwai.com/@alvo/video/4444444444444444444'
  });
  assert.ok(media);
  assert.equal(media.directVideoUrl, 'https://ak-br-cdn.kwai.net/upic/json.mp4');
  assert.equal(media.thumbnail, 'https://p16-kimg.kwai.net/kimg/json.jpg');
  assert.equal(media.author, '@alvo');
});

test('Kwai: host de mídia fora da lista não sai (fronteira de domínio)', () => {
  const html = `<html><head>
  <meta property="og:title" content="Vídeo">
  <meta property="og:image" content="https://p16-kimg.kwai.net/kimg/capa.jpg">
  </head><body>
  <script type="application/json">${JSON.stringify({
    feed: [
      {
        photo_id_str: '5555555555555555555',
        main_mv_urls: [
          { url: 'https://kwai.net.evil.com/upic/x.mp4' },
          { url: 'https://evilkwai.net/upic/y.mp4' }
        ],
        cover_thumbnail_urls: [{ url: 'https://p16-kimg.kwai.net/kimg/capa.jpg' }]
      }
    ]
  })}</script></body></html>`;
  const media = parseKwaiHtml(html, {
    id: '5555555555555555555',
    sourceUrl: 'https://www.kwai.com/@alvo/video/5555555555555555555'
  });
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.equal(media.directVideoUrl, '');
  assert.equal(media.imageUrl, 'https://p16-kimg.kwai.net/kimg/capa.jpg');
});

test('Kwai: formatos de URL aceitos e rejeitados', () => {
  assert.deepEqual(parseKwaiUrl(`https://www.kwai.com/@alvo/video/${KWAI_ID_ALVO}`), {
    id: KWAI_ID_ALVO,
    usuario: 'alvo',
    tipo: 'video',
    curta: false
  });
  assert.equal(parseKwaiUrl(`https://kwai.com/@alvo/photo/${KWAI_ID_ALVO}`)?.tipo, 'photo');
  assert.deepEqual(parseKwaiUrl('https://k.kwai.com/AbC123'), { curta: true, codigo: 'AbC123' });
  assert.deepEqual(parseKwaiUrl('https://v.kuaishou.com/XyZ789'), { curta: true, codigo: 'XyZ789' });
  assert.equal(parseKwaiUrl(`https://kwai.com.evil.com/@alvo/video/${KWAI_ID_ALVO}`), null);
  assert.equal(parseKwaiUrl('https://www.kwai.com/@alvo'), null);
  assert.equal(parseKwaiUrl('não é url'), null);
});

// ---------------------------------------------------------------------------
// Telegram
// ---------------------------------------------------------------------------

const TELEGRAM_VIDEO_HTML = `<html><body>
<div class="tgme_widget_message text_not_supported_wrap js-widget_message">
  <div class="tgme_widget_message_user"><a href="https://t.me/canal"><i class="tgme_widget_message_user_photo"></i></a></div>
  <div class="tgme_widget_message_bubble">
    <div class="tgme_widget_message_author accent_color"><a class="tgme_widget_message_owner_name" href="https://t.me/canal"><span dir="auto">Canal Legal</span></a></div>
    <a class="tgme_widget_message_video_player" href="https://t.me/canal/42"><i class="tgme_widget_message_video_thumb" style="background-image:url('https://cdn4.telesco.pe/file/thumb42.jpg')"></i><div class="tgme_widget_message_video_wrap"><video src="https://cdn4.telesco.pe/file/video42.mp4?token=abc" class="tgme_widget_message_video js-message_video" width="100%" height="100%" preload muted autoplay loop playsinline></video></div><time class="tgme_widget_message_video_duration">0:42</time></a>
    <div class="tgme_widget_message_text js-message_text" dir="auto">Primeira linha do post<br>segunda linha</div>
    <div class="tgme_widget_message_info js-message_info"><span class="tgme_widget_message_views">2.98M</span><span class="copyonly"> views</span></div>
  </div>
</div>
</body></html>`;

test('Telegram: vídeo do embed com thumb, texto e autor', () => {
  const media = parseTelegramHtml(TELEGRAM_VIDEO_HTML, {
    canal: 'canal',
    id: '42',
    sourceUrl: 'https://t.me/canal/42'
  });
  assert.ok(media);
  assert.equal(media.platform, 'telegram');
  assert.equal(media.mediaType, 'video');
  assert.equal(media.directVideoUrl, 'https://cdn4.telesco.pe/file/video42.mp4?token=abc');
  assert.equal(media.thumbnail, 'https://cdn4.telesco.pe/file/thumb42.jpg');
  assert.equal(media.title, 'Primeira linha do post');
  assert.equal(media.description, 'Primeira linha do post\nsegunda linha');
  assert.equal(media.author, 'Canal Legal');
  assert.equal(media.duration, 42);
  assert.equal(media.views, '2.98M views');
});

test('Telegram: fotos do photo_wrap', () => {
  const html = `<html><body>
  <a class="tgme_widget_message_photo_wrap" href="https://t.me/canal/43" style="background-image:url('https://cdn1.telesco.pe/file/foto1.jpg')"></a>
  <a class="tgme_widget_message_photo_wrap" href="https://t.me/canal/43" style="background-image:url('https://cdn2.telesco.pe/file/foto2.jpg')"></a>
  <div class="tgme_widget_message_text js-message_text">Duas fotos</div>
  </body></html>`;
  const media = parseTelegramHtml(html, { canal: 'canal', id: '43', sourceUrl: 'https://t.me/canal/43' });
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.deepEqual(media.images, [
    'https://cdn1.telesco.pe/file/foto1.jpg',
    'https://cdn2.telesco.pe/file/foto2.jpg'
  ]);
  assert.equal(media.photoCount, 2);
});

test('Telegram: só thumb vira capa baixável, vídeo de host estranho não sai', () => {
  const html = `<html><body>
  <i class="tgme_widget_message_video_thumb" style="background-image:url('https://cdn4.telesco.pe/file/so-thumb.jpg')"></i>
  <video src="https://telesco.pe.evil.com/file/x.mp4"></video>
  <div class="tgme_widget_message_text js-message_text">Só a capa veio</div>
  </body></html>`;
  const media = parseTelegramHtml(html, { canal: 'canal', id: '44', sourceUrl: 'https://t.me/canal/44' });
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.equal(media.directVideoUrl, '');
  assert.equal(media.imageUrl, 'https://cdn4.telesco.pe/file/so-thumb.jpg');
});

test('Telegram: sem mídia nenhuma devolve null', () => {
  const html = `<html><body><div class="tgme_widget_message_text js-message_text">Só texto</div></body></html>`;
  assert.equal(
    parseTelegramHtml(html, { canal: 'canal', id: '45', sourceUrl: 'https://t.me/canal/45' }),
    null
  );
});

test('Telegram: formatos de URL aceitos e rejeitados', () => {
  assert.deepEqual(parseTelegramUrl('https://t.me/canal/42'), { canal: 'canal', id: '42' });
  assert.deepEqual(parseTelegramUrl('https://t.me/s/canal/42'), { canal: 'canal', id: '42' });
  assert.deepEqual(parseTelegramUrl('https://telegram.me/canal/42'), { canal: 'canal', id: '42' });
  assert.equal(parseTelegramUrl('https://t.me/c/123456/42'), null);
  assert.equal(parseTelegramUrl('https://t.me/joinchat/AbC123'), null);
  assert.equal(parseTelegramUrl('https://t.me/canal'), null);
});

// ---------------------------------------------------------------------------
// Pinterest
// ---------------------------------------------------------------------------

function pinterestHtml(pins: Record<string, unknown>, ogExtra = ''): string {
  return `<html><head>${ogExtra}</head><body>
  <script id="__PWS_DATA__" type="application/json">${JSON.stringify({
    props: { initialReduxState: { pins } }
  })}</script></body></html>`;
}

test('Pinterest: foto em tamanho original pelo __PWS_DATA__', () => {
  const html = pinterestHtml({
    '123456789': {
      id: '123456789',
      title: 'Foto legal',
      description: 'uma descrição',
      pinner: { username: 'maria' },
      images: {
        orig: { url: 'https://i.pinimg.com/originals/ab/cd/foto.jpg', width: 1000, height: 1500 },
        '736x': { url: 'https://i.pinimg.com/736x/ab/cd/foto.jpg', width: 736, height: 1104 }
      }
    }
  });
  const media = parsePinterestHtml(html, {
    id: '123456789',
    sourceUrl: 'https://br.pinterest.com/pin/123456789/'
  });
  assert.ok(media);
  assert.equal(media.platform, 'pinterest');
  assert.equal(media.mediaType, 'image');
  assert.equal(media.imageUrl, 'https://i.pinimg.com/originals/ab/cd/foto.jpg');
  assert.equal(media.title, 'Foto legal');
  assert.equal(media.author, '@maria');
  assert.equal(media.width, 1000);
  assert.equal(media.height, 1500);
});

test('Pinterest: variantes MP4 do video_list, HLS fora, pin certo entre vários', () => {
  const html = pinterestHtml({
    '987654321': {
      id: '987654321',
      title: 'Vídeo do pin',
      images: { orig: { url: 'https://i.pinimg.com/originals/ef/gh/capa.jpg' } },
      videos: {
        video_list: {
          V_360P: { url: 'https://v1.pinimg.com/videos/mc/360p/video.mp4', width: 360, height: 640 },
          V_HLSV3_MOBILE: { url: 'https://v1.pinimg.com/videos/iht/hls/video.m3u8' },
          V_720P: {
            url: 'https://v1.pinimg.com/videos/mc/720p/video.mp4',
            width: 720,
            height: 1280,
            duration: 15000
          }
        }
      }
    },
    '111222333': {
      id: '111222333',
      title: 'Outro pin do feed',
      videos: {
        video_list: {
          V_720P: { url: 'https://v1.pinimg.com/videos/mc/720p/outro.mp4', height: 1280 }
        }
      }
    }
  });
  const media = parsePinterestHtml(html, {
    id: '987654321',
    sourceUrl: 'https://www.pinterest.com/pin/987654321/'
  });
  assert.ok(media);
  assert.equal(media.mediaType, 'video');
  assert.equal(media.directVideoUrl, 'https://v1.pinimg.com/videos/mc/720p/video.mp4');
  assert.deepEqual(
    media.qualities.map((q) => q.quality),
    ['1280p', '640p']
  );
  assert.ok(!media.qualities.some((q) => q.url.includes('outro') || q.url.endsWith('.m3u8')));
  assert.equal(media.thumbnail, 'https://i.pinimg.com/originals/ef/gh/capa.jpg');
  assert.equal(media.duration, 15);
});

test('Pinterest: sem __PWS_DATA__, og:image ampliado de /736x/ pra /originals/', () => {
  const html = `<html><head>
  <meta property="og:title" content="Pin pela prévia">
  <meta property="og:image" content="https://i.pinimg.com/736x/xy/zw/foto.jpg">
  </head><body></body></html>`;
  const media = parsePinterestHtml(html, {
    id: '123456789',
    sourceUrl: 'https://www.pinterest.com/pin/123456789/'
  });
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.equal(media.imageUrl, 'https://i.pinimg.com/originals/xy/zw/foto.jpg');
  assert.equal(media.title, 'Pin pela prévia');
});

test('Pinterest: formatos de URL aceitos e rejeitados', () => {
  assert.deepEqual(parsePinterestUrl('https://pin.it/AbC123'), { curta: true, codigo: 'AbC123' });
  assert.deepEqual(parsePinterestUrl('https://br.pinterest.com/pin/123456789/'), {
    id: '123456789',
    curta: false
  });
  assert.equal(parsePinterestUrl('https://evilpinterest.com/pin/123456789/'), null);
  assert.equal(parsePinterestUrl('https://www.pinterest.com/maria/'), null);
});

// ---------------------------------------------------------------------------
// Genérico Open Graph
// ---------------------------------------------------------------------------

test('Genérico: og:video + og:image', () => {
  const html = `<html><head>
  <meta property="og:site_name" content="Site Exemplo">
  <meta property="og:title" content="Vídeo de exemplo">
  <meta property="og:image" content="https://cdn.exemplo.com/capa.jpg">
  <meta property="og:video" content="https://cdn.exemplo.com/video.mp4">
  <meta property="og:video:type" content="video/mp4">
  </head><body></body></html>`;
  const media = parseGenericoOgHtml(html, 'https://exemplo.com/post/1');
  assert.ok(media);
  assert.equal(media.mediaType, 'video');
  assert.equal(media.directVideoUrl, 'https://cdn.exemplo.com/video.mp4');
  assert.equal(media.thumbnail, 'https://cdn.exemplo.com/capa.jpg');
  assert.equal(media.platformLabel, 'Site Exemplo');
  assert.equal(media.title, 'Vídeo de exemplo');
});

test('Genérico: JSON-LD VideoObject', () => {
  const html = `<html><head><title>Página</title>
  <script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: 'Vídeo estruturado',
    contentUrl: 'https://cdn.exemplo.com/estruturado.mp4',
    thumbnailUrl: ['https://cdn.exemplo.com/thumb.jpg'],
    duration: 'PT1M30S',
    author: { '@type': 'Person', name: 'Autora' }
  })}</script></head><body></body></html>`;
  const media = parseGenericoOgHtml(html, 'https://exemplo.com/video');
  assert.ok(media);
  assert.equal(media.directVideoUrl, 'https://cdn.exemplo.com/estruturado.mp4');
  assert.equal(media.thumbnail, 'https://cdn.exemplo.com/thumb.jpg');
  assert.equal(media.duration, 90);
  assert.equal(media.author, 'Autora');
});

test('Genérico: <video src> relativo e twitter:player:stream', () => {
  const comVideo = `<html><head><meta property="og:image" content="/capa.jpg"></head>
  <body><video src="/midia/clipe.mp4" controls></video></body></html>`;
  const media = parseGenericoOgHtml(comVideo, 'https://exemplo.com/post/2');
  assert.ok(media);
  assert.equal(media.directVideoUrl, 'https://exemplo.com/midia/clipe.mp4');
  assert.equal(media.thumbnail, 'https://exemplo.com/capa.jpg');

  const comStream = `<html><head>
  <meta name="twitter:player:stream" content="https://cdn.exemplo.com/stream.mp4">
  <meta name="twitter:image" content="https://cdn.exemplo.com/tw.jpg">
  </head><body></body></html>`;
  const media2 = parseGenericoOgHtml(comStream, 'https://exemplo.com/post/3');
  assert.ok(media2);
  assert.equal(media2.directVideoUrl, 'https://cdn.exemplo.com/stream.mp4');
});

test('Genérico: só og:image entrega a capa; og:video de player vira embed', () => {
  const soCapa = `<html><head>
  <meta property="og:title" content="Só capa">
  <meta property="og:image" content="https://cdn.exemplo.com/so-capa.jpg">
  </head><body></body></html>`;
  const media = parseGenericoOgHtml(soCapa, 'https://exemplo.com/post/4');
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.equal(media.imageUrl, 'https://cdn.exemplo.com/so-capa.jpg');

  const player = `<html><head>
  <meta property="og:image" content="https://cdn.exemplo.com/capa-player.jpg">
  <meta property="og:video" content="https://exemplo.com/embed/123">
  <meta property="og:video:type" content="text/html">
  </head><body></body></html>`;
  const media2 = parseGenericoOgHtml(player, 'https://exemplo.com/post/5');
  assert.ok(media2);
  assert.equal(media2.mediaType, 'image');
  assert.equal(media2.directVideoUrl, '');
  assert.equal(media2.embedUrl, 'https://exemplo.com/embed/123');
});

test('Genérico: URL de rede interna não sai e página vazia devolve null', () => {
  const interna = `<html><head>
  <meta property="og:image" content="http://192.168.0.10/capa.jpg">
  <meta property="og:video" content="http://localhost/video.mp4">
  </head><body></body></html>`;
  assert.equal(parseGenericoOgHtml(interna, 'https://exemplo.com/post/6'), null);
  assert.equal(parseGenericoOgHtml('<html><body>oi</body></html>', 'https://exemplo.com/'), null);
});

// ---------------------------------------------------------------------------
// Fetchers com fetch mockado
// ---------------------------------------------------------------------------

function respostaHtml(html: string, urlFinal: string): Response {
  const res = new Response(html, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' }
  });
  Object.defineProperty(res, 'url', { value: urlFinal });
  return res;
}

async function comFetchMockado(
  handler: (url: string) => Response | Promise<Response>,
  fn: () => Promise<void>
): Promise<void> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: any) => handler(String(input))) as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = original;
  }
}

test('Fetcher Kwai: link curto segue redirect e casa o id do destino', async () => {
  const pedidos: string[] = [];
  await comFetchMockado(
    (url) => {
      pedidos.push(url);
      return respostaHtml(KWAI_HTML, `https://www.kwai.com/@alvo/video/${KWAI_ID_ALVO}`);
    },
    async () => {
      const media = await tryKwai('https://k.kwai.com/AbC123');
      assert.ok(media);
      assert.equal(media.directVideoUrl, 'https://ak-br-cdn.kwai.net/upic/alvo_b.mp4?tag=abc');
      assert.equal(media.author, '@alvo');
      assert.equal(media.sourceUrl, 'https://k.kwai.com/AbC123');
    }
  );
  assert.deepEqual(pedidos, ['https://k.kwai.com/AbC123']);
});

test('Fetcher Telegram: pede o embed=1 do canal público', async () => {
  const pedidos: string[] = [];
  await comFetchMockado(
    (url) => {
      pedidos.push(url);
      return respostaHtml(TELEGRAM_VIDEO_HTML, url);
    },
    async () => {
      const media = await tryTelegram('https://t.me/s/canal/42');
      assert.ok(media);
      assert.equal(media.directVideoUrl, 'https://cdn4.telesco.pe/file/video42.mp4?token=abc');
    }
  );
  assert.deepEqual(pedidos, ['https://t.me/canal/42?embed=1']);
});

test('Fetcher Pinterest: ampliação do og:image só fica se responder', async () => {
  const html = `<html><head>
  <meta property="og:title" content="Pin pela prévia">
  <meta property="og:image" content="https://i.pinimg.com/736x/xy/zw/foto.jpg">
  </head><body></body></html>`;

  // /originals/ responde: fica a ampliada.
  await comFetchMockado(
    (url) =>
      url.includes('pinterest.com')
        ? respostaHtml(html, url)
        : new Response('x', { status: 206 }),
    async () => {
      const media = await tryPinterest('https://www.pinterest.com/pin/123456789/');
      assert.ok(media);
      assert.equal(media.imageUrl, 'https://i.pinimg.com/originals/xy/zw/foto.jpg');
    }
  );

  // /originals/ não responde, /736x/ responde: volta pra que veio.
  await comFetchMockado(
    (url) => {
      if (url.includes('pinterest.com')) return respostaHtml(html, url);
      return new Response('x', { status: url.includes('/originals/') ? 404 : 206 });
    },
    async () => {
      const media = await tryPinterest('https://www.pinterest.com/pin/123456789/');
      assert.ok(media);
      assert.equal(media.imageUrl, 'https://i.pinimg.com/736x/xy/zw/foto.jpg');
      assert.equal(media.thumbnail, 'https://i.pinimg.com/736x/xy/zw/foto.jpg');
    }
  );
});

test('Fetcher: falha de rede e URL inválida viram null, nunca exceção', async () => {
  await comFetchMockado(
    () => {
      throw new Error('rede caiu');
    },
    async () => {
      assert.equal(await tryKwai(`https://www.kwai.com/@alvo/video/${KWAI_ID_ALVO}`), null);
      assert.equal(await tryTelegram('https://t.me/canal/42'), null);
      assert.equal(await tryPinterest('https://pin.it/AbC123'), null);
      assert.equal(await tryPlataformasNovas('https://exemplo.com/post/1'), null);
    }
  );
  assert.equal(await tryKwai('https://exemplo.com/video/1'), null);
  assert.equal(await tryTelegram('https://t.me/c/123/42'), null);
  assert.equal(await tryPinterest('https://exemplo.com/pin/123456789/'), null);
});

test('Despachante: URL desconhecida cai na rede genérica', async () => {
  const html = `<html><head>
  <meta property="og:title" content="Post qualquer">
  <meta property="og:image" content="https://cdn.exemplo.com/capa.jpg">
  <meta property="og:video" content="https://cdn.exemplo.com/video.mp4">
  </head><body></body></html>`;
  await comFetchMockado(
    (url) => respostaHtml(html, url),
    async () => {
      const media = await tryPlataformasNovas('https://exemplo.com/post/9');
      assert.ok(media);
      assert.equal(media.platform, 'web');
      assert.equal(media.directVideoUrl, 'https://cdn.exemplo.com/video.mp4');
    }
  );
});
