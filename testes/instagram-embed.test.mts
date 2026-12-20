// Testes do conserto do embed + página de áudio do Instagram.
// Fixtures sanitizadas no formato real medido em 20/12/2026: o JSON do
// embed vem escapado dentro de contextJSON e só entrega com UA simples
// + Accept: text/html. Foto/carrossel são montados aqui no mesmo
// formato contextJSON (sintéticos, rotulados). Nenhum teste bate na
// rede: fetch e sonda são mockados.
//
// Rodar: npx tsx --test testes/instagram-embed.test.mts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  extrairShortcodeMediaEmbed,
  tryInstagramEmbed,
  tryInstagramAudio,
  UA_SIMPLES_INSTAGRAM
} from '../nucleo/extractors.ts';

const fixture = (nome: string) =>
  readFileSync(new URL(`./fixtures/instagram/${nome}`, import.meta.url), 'utf8');

/** Monta HTML de embed no formato real: contextJSON escapado. */
function embedHtml(media: Record<string, unknown>, copyrightBlocked = false): string {
  const ctx = JSON.stringify({
    context: { type: 'GraphVideo', shortcode: media.shortcode, copyright_blocked: copyrightBlocked },
    gql_data: { shortcode_media: media }
  });
  return `<html><body><script type="application/json">${JSON.stringify({ contextJSON: ctx, isEmbed: true })}</script></body></html>`;
}

function mockFetch(corpo: string, registro?: { url: string; headers: any }[]): typeof fetch {
  return (async (url: string, init?: any) => {
    registro?.push({ url: String(url), headers: init?.headers });
    return { ok: true, status: 200, text: async () => corpo };
  }) as typeof fetch;
}

const sondaFalsa = (async () => ({
  temAudio: true,
  temVideo: true,
  audioBitrateKbps: 96,
  width: 720,
  height: 1280,
  duration: 16
})) as any;

// --- Parser contextJSON ------------------------------------------------------

test('extrairShortcodeMediaEmbed: decodifica contextJSON escapado (reel)', () => {
  const media = extrairShortcodeMediaEmbed(fixture('embed-reel-musica.html'));
  assert.ok(media);
  assert.equal(media.shortcode, 'AAAABBBB111');
  assert.equal(media.is_video, true);
  assert.match(media.video_url, /cdninstagram\.com/);
  assert.equal(media.clips_music_attribution_info.artist_name, 'Strawberry Guy');
  assert.equal(media.clips_music_attribution_info.song_name, 'Mrs Magic');
});

test('extrairShortcodeMediaEmbed: copyright marca o bloqueio; casca devolve null', () => {
  const media = extrairShortcodeMediaEmbed(fixture('embed-reel-copyright.html'));
  assert.ok(media);
  assert.equal(media.__copyrightBlocked, true);
  assert.equal(media.video_url, undefined);
  assert.equal(extrairShortcodeMediaEmbed(fixture('pagina-casca-login.html')), null);
  assert.equal(extrairShortcodeMediaEmbed('<html>casca</html>'), null);
  assert.equal(extrairShortcodeMediaEmbed(''), null);
});

test('extrairShortcodeMediaEmbed: formato antigo solto continua lido (reserva)', () => {
  const html = '<script>{"shortcode_media":{"shortcode":"ABC12345","is_video":false,"display_url":"https://scontent-x.cdninstagram.com/f.jpg"}}</script>';
  const media = extrairShortcodeMediaEmbed(html);
  assert.ok(media);
  assert.equal(media.shortcode, 'ABC12345');
});

// --- tryInstagramEmbed -------------------------------------------------------

test('tryInstagramEmbed reel: UA simples + Accept, vídeo com bitrate medido', async () => {
  const registro: { url: string; headers: any }[] = [];
  const media = await tryInstagramEmbed(
    'https://www.instagram.com/reel/AAAABBBB111/',
    'AAAABBBB111',
    mockFetch(fixture('embed-reel-musica.html'), registro),
    sondaFalsa
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'video');
  assert.match(media.directVideoUrl, /cdninstagram\.com.*\.mp4/);
  assert.equal(media.audioBitrateKbps, 96);
  assert.equal(media.qualities[0].audioBitrateKbps, 96);
  assert.equal(media.width, 720);
  assert.equal(media.height, 1280);
  assert.equal(media.author, '@perfil.exemplo');
  assert.equal(registro.length, 1);
  assert.equal(registro[0].headers['User-Agent'], UA_SIMPLES_INSTAGRAM);
  assert.equal(registro[0].headers['User-Agent'], 'Mozilla/5.0');
  assert.equal(registro[0].headers.Accept, 'text/html');
  assert.match(registro[0].url, /\/reel\/AAAABBBB111\/embed\/captioned\/$/);
});

test('tryInstagramEmbed foto (sintético): imagem baixável com aviso honesto', async () => {
  const html = embedHtml({
    __typename: 'GraphImage',
    shortcode: 'FotoExemplo1',
    is_video: false,
    display_url: 'https://scontent-exemplo.cdninstagram.com/foto.jpg?oh=falsa',
    owner: { username: 'perfil.exemplo' },
    edge_media_to_caption: { edges: [{ node: { text: 'Uma foto' } }] }
  });
  const media = await tryInstagramEmbed(
    'https://www.instagram.com/p/FotoExemplo1/', 'FotoExemplo1', mockFetch(html), sondaFalsa
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'image');
  assert.match(media.imageUrl || '', /foto\.jpg/);
  assert.equal(media.title, 'Uma foto');
  assert.match(media.note || '', /foto/);
});

test('tryInstagramEmbed carrossel (sintético): fotos na ordem + vídeo filho', async () => {
  const filho = (n: number, video = false) => ({
    is_video: video,
    display_url: `https://scontent-exemplo.cdninstagram.com/item${n}.jpg?oh=falsa`,
    ...(video ? { video_url: `https://scontent-exemplo.cdninstagram.com/item${n}.mp4?oh=falsa` } : {})
  });
  const html = embedHtml({
    __typename: 'GraphSidecar',
    shortcode: 'CarrosselEx1',
    is_video: false,
    display_url: 'https://scontent-exemplo.cdninstagram.com/item1.jpg?oh=falsa',
    owner: { username: 'perfil.exemplo' },
    edge_sidecar_to_children: { edges: [{ node: filho(1) }, { node: filho(2, true) }, { node: filho(3) }] }
  });
  const media = await tryInstagramEmbed(
    'https://www.instagram.com/p/CarrosselEx1/', 'CarrosselEx1', mockFetch(html), sondaFalsa
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'video');
  assert.match(media.directVideoUrl, /item2\.mp4/);
  assert.equal(media.images?.length, 3);
  assert.match(media.images?.[0] || '', /item1\.jpg/);
  assert.match(media.images?.[2] || '', /item3\.jpg/);
  assert.equal(media.photoCount, 3);
  assert.equal(media.audioBitrateKbps, 96);
});

test('tryInstagramEmbed: vídeo sem arquivo (copyright) devolve null pras probes', async () => {
  const media = await tryInstagramEmbed(
    'https://www.instagram.com/reel/GGGGHHHH444/',
    'GGGGHHHH444',
    mockFetch(fixture('embed-reel-copyright.html')),
    sondaFalsa
  );
  assert.equal(media, null);
});

test('tryInstagramEmbed: shortcode de outro post e host estranho são recusados', async () => {
  const outro = await tryInstagramEmbed(
    'https://www.instagram.com/reel/ZZZZYYYY999/',
    'ZZZZYYYY999',
    mockFetch(fixture('embed-reel-musica.html')),
    sondaFalsa
  );
  assert.equal(outro, null);

  const htmlEstranho = embedHtml({
    shortcode: 'EstranhoEx1',
    is_video: true,
    display_url: 'https://evil.example.com/capa.jpg',
    video_url: 'https://evil.example.com/video.mp4',
    owner: { username: 'perfil.exemplo' }
  });
  const estranho = await tryInstagramEmbed(
    'https://www.instagram.com/reel/EstranhoEx1/', 'EstranhoEx1', mockFetch(htmlEstranho), sondaFalsa
  );
  assert.equal(estranho, null);
});

test('tryInstagramEmbed: casca/erro de rede devolve null, nunca lança', async () => {
  const casca = await tryInstagramEmbed(
    'https://www.instagram.com/reel/AAAABBBB111/',
    'AAAABBBB111',
    mockFetch(fixture('pagina-casca-login.html')),
    sondaFalsa
  );
  assert.equal(casca, null);
  const quebra = (async () => { throw new Error('rede caiu'); }) as unknown as typeof fetch;
  assert.equal(
    await tryInstagramEmbed('https://www.instagram.com/reel/AAAABBBB111/', 'AAAABBBB111', quebra, sondaFalsa),
    null
  );
});

// --- tryInstagramAudio (UA simples, sem crawler) -----------------------------

const URL_AUDIO = 'https://www.instagram.com/reels/audio/920174334995519/';

test('tryInstagramAudio: UA simples, título limpo, artista e contagem de reels', async () => {
  const registro: { url: string; headers: any }[] = [];
  const media = await tryInstagramAudio(
    URL_AUDIO,
    mockFetch(fixture('pagina-og-sem-grade.html'), registro)
  );
  assert.ok(media);
  assert.equal(media.title, 'Strawberry Guy | Mrs Magic');
  assert.equal(media.author, 'Strawberry Guy');
  assert.equal(media.mediaType, 'audio');
  assert.equal(media.hasAudio, false);
  assert.equal(media.audioUrl, undefined);
  assert.match(media.thumbnail, /fbcdn\.net/);
  assert.match(media.note || '', /336K reels/);
  assert.match(media.note || '', /cole o link de um reel público/);
  // Uma leitura só, com UA simples honesto — nada de fingir crawler.
  assert.equal(registro.length, 1);
  assert.equal(registro[0].headers['User-Agent'], 'Mozilla/5.0');
  assert.equal(registro[0].headers.Accept, 'text/html');
  assert.doesNotMatch(JSON.stringify(registro), /facebookexternalhit|Chrome/);
});

test('tryInstagramAudio: casca de login e rede quebrada caem na capa de reserva', async () => {
  const casca = await tryInstagramAudio(URL_AUDIO, mockFetch(fixture('pagina-casca-login.html')));
  assert.ok(casca);
  assert.equal(casca.title, 'Áudio do Instagram');
  assert.equal(casca.thumbnail, '/icons/bear.svg');
  assert.equal(casca.hasAudio, false);

  const quebra = (async () => { throw new Error('rede caiu'); }) as unknown as typeof fetch;
  const semRede = await tryInstagramAudio(URL_AUDIO, quebra);
  assert.ok(semRede);
  assert.equal(semRede.thumbnail, '/icons/bear.svg');
});

test('tryInstagramAudio: rota de áudio com id inválido ganha capa de reserva', async () => {
  const media = await tryInstagramAudio(
    'https://www.instagram.com/reels/audio/abc/',
    mockFetch('')
  );
  assert.ok(media);
  assert.equal(media.mediaType, 'audio');
  assert.equal(media.thumbnail, '/icons/bear.svg');
  assert.match(media.note || '', /código do áudio não veio válido/);
  // Link que não é áudio não é assunto deste extrator.
  assert.equal(
    await tryInstagramAudio('https://www.instagram.com/reel/AAAABBBB111/', mockFetch('')),
    null
  );
});
