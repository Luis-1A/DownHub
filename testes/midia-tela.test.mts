// Testes das regras de tela (src/motores/visual-tapa-na-cara/midiaTela.ts) — ressalvas da
// tela ao vivo de 20/12/2026: carrossel misto do Threads sem botão
// pras fotos, aviso de música em foto do Threads/Bluesky e
// histórico local repetindo a mesma mídia.
// Rodar: npx tsx --test testes/midia-tela.test.mts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fotosDaPublicacao,
  fotosAoLadoDoVideo,
  ehFotoPrincipal,
  ehSlideshowFotos,
  ehPhotoModeTikTok,
  musicaDaPublicacao,
  mostrarAvisoMusicaFoto,
  mostrarSomDoVideo,
  canonicalizarUrlHistorico,
  mesclarHistorico,
  limparDuplicadosHistorico
} from '../src/motores/visual-tapa-na-cara/midiaTela.ts';

// --- (a) carrossel misto: fotos ao lado do vídeo ----------------------------

test('Threads carrossel misto: vídeo + fotos viram botões ao lado', () => {
  // Forma real do resolve de threads.com/@mosseri/post/Dg0aShEEuzX
  // (+ proxyImages que o api/resolve monta a partir de images).
  const media = {
    platform: 'threads',
    mediaType: 'video',
    directVideoUrl: 'https://scontent.cdninstagram.com/v.mp4',
    images: ['https://scontent.cdninstagram.com/1.jpg', 'https://scontent.cdninstagram.com/2.jpg'],
    proxyImages: ['/api/proxy?url=1&filename=a_1.jpg', '/api/proxy?url=2&filename=a_2.jpg']
  };
  assert.equal(ehFotoPrincipal(media), false); // player continua sendo o vídeo
  assert.deepEqual(fotosAoLadoDoVideo(media), media.proxyImages);
});

test('Instagram carrossel misto (isPhotoMode): vídeo de verdade, fotos ao lado', () => {
  const media = {
    platform: 'instagram',
    mediaType: 'video',
    isPhotoMode: true,
    photoCount: 3,
    directVideoUrl: 'https://scontent.cdninstagram.com/v.mp4',
    images: ['https://scontent.cdninstagram.com/1.jpg']
  };
  // isPhotoMode aqui não é slideshow: não pode trocar o vídeo pelo
  // /api/slideshow nem esconder as fotos atrás da foto principal.
  assert.equal(ehSlideshowFotos(media), false);
  assert.equal(ehFotoPrincipal(media), false);
  assert.deepEqual(fotosAoLadoDoVideo(media), media.images);
});

test('vídeo comum só com capa: nenhuma foto inventada ao lado', () => {
  const media = {
    platform: 'telegram',
    mediaType: 'video',
    directVideoUrl: 'https://cdn.telegram.org/v.mp4',
    imageUrl: 'https://cdn.telegram.org/capa.jpg',
    proxyImageUrl: '/api/proxy?url=capa&filename=a.jpg'
  };
  assert.deepEqual(fotosAoLadoDoVideo(media), []);
});

test('foto principal, áudio e slideshow não duplicam seção de fotos', () => {
  assert.deepEqual(fotosAoLadoDoVideo({
    platform: 'bluesky', mediaType: 'image', images: ['https://cdn.bsky.app/1.jpg']
  }), []);
  assert.deepEqual(fotosAoLadoDoVideo({
    platform: 'soundcloud', mediaType: 'audio', images: ['https://i1.sndcdn.com/capa.jpg']
  }), []);
  assert.deepEqual(fotosAoLadoDoVideo({
    platform: 'tiktok', isPhotoMode: true, directVideoUrl: '/api/slideshow/123.mp4',
    images: ['https://p16.tiktokcdn.com/1.jpg']
  }), []);
  assert.deepEqual(fotosAoLadoDoVideo(null), []);
});

test('ehFotoPrincipal: foto sim, slideshow TikTok sim, vídeo não', () => {
  assert.equal(ehFotoPrincipal({ platform: 'threads', mediaType: 'image' }), true);
  assert.equal(ehFotoPrincipal({ platform: 'bluesky', mediaType: 'image', isPhotoMode: true }), true);
  // TikTok Photo Mode via tikwm não traz mediaType.
  assert.equal(ehFotoPrincipal({
    platform: 'tiktok', isPhotoMode: true, directVideoUrl: '/api/slideshow/123.mp4'
  }), true);
  assert.equal(ehFotoPrincipal({ platform: 'tiktok', mediaType: 'video' }), false);
  assert.equal(ehFotoPrincipal(null), false);
});

test('fotosDaPublicacao: carrossel sem proxyImages não encolhe pra 1 foto', () => {
  const media = {
    platform: 'instagram',
    mediaType: 'image',
    imageUrl: 'https://scontent.cdninstagram.com/1.jpg',
    proxyImageUrl: '/api/proxy?url=1&filename=a.jpg',
    images: [
      'https://scontent.cdninstagram.com/1.jpg',
      'https://scontent.cdninstagram.com/2.jpg',
      'https://scontent.cdninstagram.com/3.jpg'
    ]
  };
  assert.equal(fotosDaPublicacao(media).length, 3);
  assert.deepEqual(
    fotosDaPublicacao({ ...media, proxyImages: ['/api/proxy?url=1', '/api/proxy?url=2'] }),
    ['/api/proxy?url=1', '/api/proxy?url=2']
  );
});

test('TikTok Photo Mode (forma nova): fotos + música, nenhum vídeo prometido', () => {
  // Forma que os extratores entregam desde 20/12/2026: mediaType
  // 'image', directVideoUrl vazio, fotos na ordem e música separada.
  // Nenhum caminho da tela pode montar /api/slideshow a partir daqui
  // (a rota não existe em produção).
  const media = {
    platform: 'tiktok',
    mediaType: 'image',
    isPhotoMode: true,
    photoCount: 3,
    directVideoUrl: '',
    imageUrl: 'https://p16.tiktokcdn.com/1.jpg',
    images: [
      'https://p16.tiktokcdn.com/1.jpg',
      'https://p16.tiktokcdn.com/2.jpg',
      'https://p16.tiktokcdn.com/3.jpg'
    ],
    proxyImages: ['/api/proxy?url=1', '/api/proxy?url=2', '/api/proxy?url=3'],
    audioUrl: 'https://sf16.tiktokcdn.com/musica.mp3',
    proxyAudioUrl: '/api/proxy?url=musica&filename=a.mp3'
  };
  assert.equal(ehPhotoModeTikTok(media), true);
  assert.equal(ehFotoPrincipal(media), true); // player é foto, não vídeo
  assert.deepEqual(fotosDaPublicacao(media), media.proxyImages); // ordem mantida
  assert.deepEqual(fotosAoLadoDoVideo(media), []); // sem seção duplicada
  assert.equal(musicaDaPublicacao(media), media.proxyAudioUrl); // música baixável
  assert.equal(mostrarAvisoMusicaFoto(media), false);
  // Sem música: fotos continuam baixáveis e o aviso aparece.
  const semMusica = { ...media, audioUrl: undefined, proxyAudioUrl: undefined };
  assert.equal(ehFotoPrincipal(semMusica), true);
  assert.equal(fotosDaPublicacao(semMusica).length, 3);
  assert.equal(mostrarAvisoMusicaFoto(semMusica), true);
  // Resposta velha em cache com URL de slideshow também cai em fotos.
  const velha = { ...media, mediaType: undefined, directVideoUrl: '/api/slideshow/123.mp4' };
  assert.equal(ehPhotoModeTikTok(velha), true);
  assert.equal(ehFotoPrincipal(velha), true);
});

test('bloco "Som do vídeo": fora de foto/Photo Mode, só com vídeo de verdade', () => {
  // Ressalva da tela de 20/12/2026: no Photo Mode real
  // (@adventurers00/photo/7684712891978665249) o seletor de som do
  // vídeo construído aparecia sem existir vídeo pra baixar.
  assert.equal(mostrarSomDoVideo({
    platform: 'tiktok', mediaType: 'image', isPhotoMode: true, directVideoUrl: '',
    images: ['https://p16.tiktokcdn.com/1.jpg'],
    audioUrl: 'https://sf16.tiktokcdn.com/musica.mp3'
  }), false);
  // Resposta velha em cache com URL de slideshow também não é vídeo.
  assert.equal(mostrarSomDoVideo({
    platform: 'tiktok', isPhotoMode: true, directVideoUrl: '/api/slideshow/123.mp4'
  }), false);
  // Post de fotos de qualquer plataforma, mesmo se vier URL solta.
  assert.equal(mostrarSomDoVideo({ platform: 'instagram', mediaType: 'image' }), false);
  assert.equal(mostrarSomDoVideo({
    platform: 'threads', mediaType: 'image',
    directVideoUrl: 'https://scontent.cdninstagram.com/v.mp4'
  }), false);
  // Sem directVideoUrl, áudio e ausência de mídia: sem bloco.
  assert.equal(mostrarSomDoVideo({ platform: 'tiktok', mediaType: 'video' }), false);
  assert.equal(mostrarSomDoVideo({
    platform: 'soundcloud', mediaType: 'audio',
    directVideoUrl: 'https://cf-media.sndcdn.com/a.m4a'
  }), false);
  assert.equal(mostrarSomDoVideo(null), false);
  // Vídeo de verdade continua podendo mostrar (comportamento atual
  // do fluxo de vídeo não muda), inclusive carrossel misto do IG.
  assert.equal(mostrarSomDoVideo({
    platform: 'tiktok', mediaType: 'video',
    directVideoUrl: 'https://v16.tiktokcdn.com/v.mp4'
  }), true);
  assert.equal(mostrarSomDoVideo({
    platform: 'instagram', mediaType: 'video', isPhotoMode: true,
    directVideoUrl: 'https://scontent.cdninstagram.com/v.mp4',
    images: ['https://scontent.cdninstagram.com/1.jpg']
  }), true);
});

// --- (b) aviso de música só onde foto pode ter música -----------------------

test('foto Threads/Bluesky/Facebook/Pinterest: sem aviso de música', () => {
  for (const platform of ['threads', 'bluesky', 'facebook', 'pinterest', 'telegram', 'kwai']) {
    assert.equal(
      mostrarAvisoMusicaFoto({ platform, mediaType: 'image', imageUrl: 'x.jpg' }),
      false,
      platform
    );
  }
});

test('foto Instagram/TikTok sem áudio: aviso continua; com áudio, player', () => {
  assert.equal(mostrarAvisoMusicaFoto({ platform: 'instagram', mediaType: 'image' }), true);
  assert.equal(mostrarAvisoMusicaFoto({
    platform: 'tiktok', mediaType: 'image', isPhotoMode: true
  }), true);
  const comMusica = {
    platform: 'instagram',
    mediaType: 'image',
    audioUrl: 'https://scontent.cdninstagram.com/musica.m4a',
    proxyAudioUrl: '/api/proxy?url=musica&filename=a.mp3'
  };
  assert.equal(mostrarAvisoMusicaFoto(comMusica), false);
  assert.equal(musicaDaPublicacao(comMusica), comMusica.proxyAudioUrl);
});

test('proxyAudioUrl derivado do vídeo não vira "música da publicação"', () => {
  // api/resolve monta proxyAudioUrl com asAudio a partir do MP4 quando
  // não há audioUrl: isso é o som do vídeo, não música da foto.
  const media = {
    platform: 'instagram',
    mediaType: 'video',
    isPhotoMode: true,
    directVideoUrl: 'https://scontent.cdninstagram.com/v.mp4',
    proxyAudioUrl: '/api/proxy?url=v.mp4&filename=a.mp3&asAudio=true'
  };
  assert.equal(musicaDaPublicacao(media), '');
});

// --- (c) histórico sem repetir a mesma mídia --------------------------------

const audioIg = (url: string) => ({
  id: '920174334995519',
  title: 'Strawberry Guy | Mrs Magic',
  platform: 'instagram',
  url
});

test('canonicalizar: variações do mesmo link de áudio do Instagram', () => {
  const esperado = canonicalizarUrlHistorico(
    'https://www.instagram.com/reels/audio/920174334995519/'
  );
  for (const variante of [
    'https://instagram.com/reels/audio/920174334995519',
    'https://m.instagram.com/reels/audio/920174334995519/?igsh=abc123&utm_source=share',
    'http://www.instagram.com/reels/audio/920174334995519#comentarios'
  ]) {
    assert.equal(canonicalizarUrlHistorico(variante), esperado, variante);
  }
});

test('canonicalizar: reel x post, Threads /t/ x permalink, .net x .com', () => {
  assert.equal(
    canonicalizarUrlHistorico('https://www.instagram.com/reel/DKPtUL_S9Nh/?igsh=x'),
    canonicalizarUrlHistorico('https://instagram.com/p/DKPtUL_S9Nh')
  );
  assert.equal(
    canonicalizarUrlHistorico('https://www.threads.net/t/Dg0aShEEuzX?xmt=abc'),
    canonicalizarUrlHistorico('https://www.threads.com/@mosseri/post/Dg0aShEEuzX')
  );
});

test('canonicalizar: parâmetro que identifica a mídia continua separando', () => {
  assert.notEqual(
    canonicalizarUrlHistorico('https://www.facebook.com/watch/?v=111'),
    canonicalizarUrlHistorico('https://www.facebook.com/watch/?v=222')
  );
  assert.notEqual(
    canonicalizarUrlHistorico('https://www.facebook.com/photo/?fbid=111'),
    canonicalizarUrlHistorico('https://www.facebook.com/photo/?fbid=222')
  );
});

test('mesclarHistorico: reextrair a mesma mídia move pro topo sem repetir', () => {
  let historico = [audioIg('https://www.instagram.com/reels/audio/920174334995519/')];
  historico = mesclarHistorico(historico, {
    id: 'DhJg2yelp_H', title: 'Foto', platform: 'threads',
    url: 'https://www.threads.com/@flamengo/post/DhJg2yelp_H'
  });
  historico = mesclarHistorico(
    historico,
    audioIg('https://instagram.com/reels/audio/920174334995519?igsh=outro')
  );
  assert.equal(historico.length, 2);
  assert.equal(historico[0].title, 'Strawberry Guy | Mrs Magic');
  assert.equal(
    historico.filter((h) => h.title === 'Strawberry Guy | Mrs Magic').length,
    1
  );
});

test('limparDuplicadosHistorico: colapsa repetições já gravadas', () => {
  const gravado = [
    audioIg('https://www.instagram.com/reels/audio/920174334995519/?igsh=a'),
    { id: 'x1', title: 'Outro', platform: 'tiktok', url: 'https://www.tiktok.com/@a/video/1' },
    audioIg('https://instagram.com/reels/audio/920174334995519'),
    audioIg('https://www.instagram.com/reels/audio/920174334995519/')
  ];
  const limpo = limparDuplicadosHistorico(gravado);
  assert.equal(limpo.length, 2);
  assert.equal(limpo[0].url, gravado[0].url); // mantém a mais recente
});

test('mesma mídia por id+título: Bluesky handle x DID não repete', () => {
  const historico = [{
    id: '3n2m24be4e223', title: 'Foto do Bluesky', platform: 'bluesky',
    url: 'https://bsky.app/profile/bsky.app/post/3n2m24be4e223'
  }];
  const mesclado = mesclarHistorico(historico, {
    id: '3n2m24be4e223', title: 'Foto do Bluesky', platform: 'bluesky',
    url: 'https://bsky.app/profile/did:plc:z72i7hdynmk6r22z27h6tvur/post/3n2m24be4e223'
  });
  assert.equal(mesclado.length, 1);
});

test('posts diferentes com mesmo título não são mesclados', () => {
  const historico = [{
    id: 'CodigoA1', title: 'Mesma legenda', platform: 'threads',
    url: 'https://www.threads.com/@a/post/CodigoA1'
  }];
  const mesclado = mesclarHistorico(historico, {
    id: 'CodigoB2', title: 'Mesma legenda', platform: 'threads',
    url: 'https://www.threads.com/@b/post/CodigoB2'
  });
  assert.equal(mesclado.length, 2);
});

test('id de reserva (timestamp) não identifica mídia', () => {
  const historico = [{
    id: '1798000000000', title: 'Genérico', platform: 'web',
    url: 'https://exemplo.com/video/1'
  }];
  const mesclado = mesclarHistorico(historico, {
    id: '1798000000000', title: 'Genérico', platform: 'web',
    url: 'https://exemplo.com/video/2'
  });
  assert.equal(mesclado.length, 2);
});
