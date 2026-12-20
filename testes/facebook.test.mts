// Testes do extrator Facebook. Fixtures sanitizadas no formato real
// medido em 20/12/2026 (hosts/assinaturas trocados). Nenhum teste bate
// na rede: fetch é mockado.
//
// Rodar: npx tsx --test testes/facebook.test.mts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseFacebookUrl,
  parseFacebookHtml,
  tituloLimpo,
  tryFacebook,
  type FetchFn
} from '../nucleo/facebook.ts';

const fixture = (nome: string) =>
  readFileSync(new URL(`./fixtures/facebook/${nome}`, import.meta.url), 'utf8');

test('parseFacebookUrl: formatos aceitos e recusas', () => {
  assert.deepEqual(parseFacebookUrl('https://www.facebook.com/reel/971079585630556'), {
    tipo: 'reel', id: '971079585630556'
  });
  assert.deepEqual(parseFacebookUrl('https://www.facebook.com/watch/?v=1686472756520976'), {
    tipo: 'video', id: '1686472756520976'
  });
  assert.deepEqual(parseFacebookUrl('https://www.facebook.com/NASA/videos/1405567966467612/'), {
    tipo: 'video', id: '1405567966467612', pagina: 'NASA'
  });
  assert.deepEqual(
    parseFacebookUrl('https://www.facebook.com/facebook/videos/how-to-share/10153231379946729/'),
    { tipo: 'video', id: '10153231379946729', pagina: 'facebook' }
  );
  assert.equal(parseFacebookUrl('https://www.facebook.com/share/r/14kojewgfLR/')?.tipo, 'share-reel');
  assert.equal(parseFacebookUrl('https://www.facebook.com/share/v/19VA5DLvtG/')?.tipo, 'share-video');
  assert.equal(parseFacebookUrl('https://www.facebook.com/share/p/AbC123/')?.tipo, 'share-post');
  assert.equal(parseFacebookUrl('https://fb.watch/AbC123/')?.tipo, 'curto');
  assert.deepEqual(parseFacebookUrl('https://www.facebook.com/photo/?fbid=1675983760563660'), {
    tipo: 'foto', id: '1675983760563660'
  });
  assert.equal(parseFacebookUrl('https://m.facebook.com/reel/971079585630556')?.tipo, 'reel');
  // Recusas: perfil, host falso, lixo
  assert.equal(parseFacebookUrl('https://www.facebook.com/NASA'), null);
  assert.equal(parseFacebookUrl('https://facebook.com.evil.com/reel/123'), null);
  assert.equal(parseFacebookUrl('https://evilfacebook.com/reel/123'), null);
  assert.equal(parseFacebookUrl('não é url'), null);
});

test('tituloLimpo tira métricas e sufixo', () => {
  assert.equal(
    tituloLimpo('10 mil visualizações · 387 reações | Legenda boa | Facebook'),
    'Legenda boa'
  );
  assert.equal(tituloLimpo('Título simples'), 'Título simples');
});

test('parser reel: HD+SD+capa+duração', () => {
  const r = parseFacebookHtml(
    fixture('reel.html'),
    'https://www.facebook.com/reel/971079585630556',
    parseFacebookUrl('https://www.facebook.com/reel/971079585630556')
  );
  assert.ok(r);
  assert.equal(r.mediaType, 'video');
  assert.equal(r.qualities.length, 2);
  assert.equal(r.qualities[0].quality, 'hd');
  assert.match(r.directVideoUrl, /HDfixture\.mp4/);
  assert.match(r.thumbnail, /t51\.71878-15/);
  assert.equal(r.duration, 69);
  assert.equal(r.title, 'Legenda do reel de exemplo');
  assert.equal(r.platform, 'facebook');
});

test('parser vídeo sem og:image: vídeo sai, capa NÃO é thumb de outro vídeo', () => {
  const url = 'https://www.facebook.com/facebook/videos/10153231379946729/';
  const r = parseFacebookHtml(fixture('video-sem-capa.html'), url, parseFacebookUrl(url));
  assert.ok(r);
  assert.equal(r.mediaType, 'video');
  assert.equal(r.thumbnail, '');
  assert.match(r.note || '', /não anunciou a capa/);
});

test('parser embed de vídeo: hd_src/sd_src', () => {
  const url = 'https://www.facebook.com/reel/971079585630556';
  const r = parseFacebookHtml(fixture('embed-video.html'), url, parseFacebookUrl(url));
  assert.ok(r);
  assert.equal(r.qualities.length, 2);
});

test('parser embed de foto: imagem do post, não avatar', () => {
  const url = 'https://www.facebook.com/photo/?fbid=1675983760563660';
  const r = parseFacebookHtml(fixture('embed-foto.html'), url, parseFacebookUrl(url));
  assert.ok(r);
  assert.equal(r.mediaType, 'image');
  assert.match(r.imageUrl || '', /t39\.30808-6/);
  assert.equal(r.somenteCapaDefinitiva, true);
});

test('parser só capa: fallback capa garantido', () => {
  const url = 'https://www.facebook.com/reel/123456789012345';
  const r = parseFacebookHtml(fixture('so-capa.html'), url, parseFacebookUrl(url));
  assert.ok(r);
  assert.equal(r.mediaType, 'image');
  assert.match(r.imageUrl || '', /capa_n\.jpg/);
  assert.match(r.note || '', /capa continua baixável/);
});

test('parser login/vazio: null, sem lançar', () => {
  assert.equal(parseFacebookHtml(fixture('login.html'), 'https://www.facebook.com/reel/1'), null);
  assert.equal(parseFacebookHtml('', 'https://www.facebook.com/reel/1'), null);
});

function fetchMock(rotas: Record<string, { status?: number; url?: string; html: string }>): FetchFn {
  return async (url: string) => {
    for (const [trecho, rota] of Object.entries(rotas)) {
      if (url.includes(trecho)) {
        return {
          status: rota.status ?? 200,
          url: rota.url ?? url,
          text: async () => rota.html
        };
      }
    }
    return { status: 404, url, text: async () => '' };
  };
}

test('tryFacebook reel: página principal resolve', async () => {
  const r = await tryFacebook(
    'https://www.facebook.com/reel/971079585630556',
    fetchMock({ '/reel/': { html: fixture('reel.html') } })
  );
  assert.equal(r?.mediaType, 'video');
});

test('tryFacebook: página só capa -> embed entrega vídeo e mantém capa', async () => {
  const r = await tryFacebook(
    'https://www.facebook.com/reel/971079585630556',
    fetchMock({
      'plugins/video.php': { html: fixture('embed-video.html') },
      '/reel/': { html: fixture('so-capa.html') }
    })
  );
  assert.equal(r?.mediaType, 'video');
  assert.match(r?.thumbnail || '', /capa_n\.jpg/);
});

test('tryFacebook: login na principal -> embed; foto -> plugins/post', async () => {
  const r = await tryFacebook(
    'https://www.facebook.com/reel/971079585630556',
    fetchMock({
      'plugins/video.php': { html: fixture('embed-video.html') },
      '/reel/': { html: fixture('login.html'), url: 'https://www.facebook.com/login/?next=x' }
    })
  );
  assert.equal(r?.mediaType, 'video');

  const f = await tryFacebook(
    'https://www.facebook.com/photo/?fbid=1675983760563660',
    fetchMock({ 'plugins/post.php': { html: fixture('embed-foto.html') } })
  );
  assert.equal(f?.mediaType, 'image');
});

test('tryFacebook nunca lança: rede caída e url recusada viram null', async () => {
  const quebrado: FetchFn = async () => {
    throw new Error('rede');
  };
  assert.equal(await tryFacebook('https://www.facebook.com/reel/971079585630556', quebrado), null);
  assert.equal(await tryFacebook('https://www.facebook.com/NASA', quebrado), null);
});
