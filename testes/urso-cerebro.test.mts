// Testes do cérebro do urso (src/motores/teddy-urso-fofoqueiro/ursoCerebro.ts).
// Rodar com: npx tsx --test testes/urso-cerebro.test.mts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  CHAVE_MEMORIA_URSO,
  CONTEXTOS_FALA,
  FALAS_POR_CONTEXTO,
  HUMOR_POR_CONTEXTO,
  LIMIARES_SUGESTAO,
  escolherFala,
  falaErro,
  falaPlataformaDetectada,
  falaSaudacao,
  falaSucesso,
  humorDoContexto,
  lerMemoriaUrso,
  memoriaVazia,
  normalizarMemoria,
  periodoDaHora,
  proximaFala,
  registrarDownload,
  registrarErro,
  registrarFavorito,
  registrarUso,
  salvarMemoriaUrso,
  sugestaoDoUrso,
} from '../src/motores/teddy-urso-fofoqueiro/ursoCerebro.ts';
import type {
  ArmazenamentoMinimo,
  ContextoFala,
  MemoriaUrso,
  Plataforma,
} from '../src/motores/teddy-urso-fofoqueiro/ursoCerebro.ts';

const AGORA = new Date('2026-12-20T12:00:00').getTime();
const DIA = 24 * 60 * 60 * 1000;

/** Memória válida com os campos sobrescritos que o teste pedir. */
function memoria(parcial: Partial<MemoriaUrso>): MemoriaUrso {
  return { ...memoriaVazia(), ultimoUso: AGORA, ...parcial };
}

/** Armazenamento falso em memória, igualzinho ao localStorage. */
function armazenamentoFalso(inicial: Record<string, string> = {}) {
  const dados = new Map(Object.entries(inicial));
  const loja: ArmazenamentoMinimo = {
    getItem: (chave) => dados.get(chave) ?? null,
    setItem: (chave, valor) => {
      dados.set(chave, valor);
    },
  };
  return { loja, dados };
}

describe('banco de falas', () => {
  it('cada contexto tem pelo menos 3 falas, sem duplicatas nem vazias', () => {
    for (const contexto of CONTEXTOS_FALA) {
      const falas = FALAS_POR_CONTEXTO[contexto];
      assert.ok(falas.length >= 3, `${contexto} tem só ${falas.length} fala(s)`);
      assert.equal(new Set(falas).size, falas.length, `${contexto} tem fala repetida`);
      for (const fala of falas) {
        assert.equal(typeof fala, 'string');
        assert.ok(fala.trim().length > 0, `${contexto} tem fala vazia`);
      }
    }
  });

  it('cobre saudação, colou link, plataformas, sucesso, erro e o resto', () => {
    const esperados: ContextoFala[] = [
      'saudacao:manha',
      'saudacao:tarde',
      'saudacao:noite',
      'saudacao:madrugada',
      'colouLink',
      'plataformaDetectada:tiktok',
      'plataformaDetectada:instagram',
      'plataformaDetectada:kwai',
      'plataformaDetectada:telegram',
      'plataformaDetectada:pinterest',
      'plataformaDetectada:facebook',
      'plataformaDetectada:soundcloud',
      'plataformaDetectada:threads',
      'plataformaDetectada:bluesky',
      'plataformaDetectada:streamable',
      'plataformaDetectada:archive',
      'plataformaDetectada:wikimedia',
      'plataformaDetectada:x',
      'plataformaDetectada:youtube-pausado',
      'plataformaDetectada:desconhecida',
      'procurando',
      'sucesso:video',
      'sucesso:foto',
      'sucesso:audio',
      'sucesso:carrossel',
      'erro:linkInvalido',
      'erro:naoEntregou',
      'erro:privado',
      'baixando',
      'favorito',
      'historico',
      'sugestao',
    ];
    assert.deepEqual([...CONTEXTOS_FALA].sort(), [...esperados].sort());
    assert.deepEqual(Object.keys(FALAS_POR_CONTEXTO).sort(), [...esperados].sort());
  });

  it('saudação combina com o período do dia', () => {
    assert.equal(periodoDaHora(5), 'manha');
    assert.equal(periodoDaHora(11), 'manha');
    assert.equal(periodoDaHora(12), 'tarde');
    assert.equal(periodoDaHora(17), 'tarde');
    assert.equal(periodoDaHora(18), 'noite');
    assert.equal(periodoDaHora(22), 'noite');
    assert.equal(periodoDaHora(23), 'madrugada');
    assert.equal(periodoDaHora(0), 'madrugada');
    assert.equal(periodoDaHora(4), 'madrugada');
    for (const periodo of ['manha', 'tarde', 'noite', 'madrugada'] as const) {
      const fala = falaSaudacao(periodo, null, () => 0);
      assert.ok(FALAS_POR_CONTEXTO[`saudacao:${periodo}`].includes(fala));
    }
    assert.match(FALAS_POR_CONTEXTO['saudacao:manha'][0], /Bom dia/);
    assert.match(FALAS_POR_CONTEXTO['saudacao:tarde'][0], /Boa tarde/);
    assert.match(FALAS_POR_CONTEXTO['saudacao:noite'][0], /Boa noite/);
  });
});

describe('plataforma detectada', () => {
  const nomes: Record<Plataforma, RegExp> = {
    tiktok: /TikTok/,
    instagram: /Instagram/,
    kwai: /Kwai/,
    telegram: /Telegram/,
    pinterest: /Pinterest/,
    facebook: /Facebook/,
    soundcloud: /SoundCloud/,
    threads: /Threads/,
    bluesky: /Bluesky/,
    streamable: /Streamable/,
    archive: /Internet Archive/,
    wikimedia: /Wikimedia Commons/,
    x: /\bX\b/,
    'youtube-pausado': /YouTube/,
    desconhecida: /não conheço|misterioso|novo pra mim|Não sei|diferente/,
  };

  it('cada plataforma tem falas próprias que citam a plataforma', () => {
    for (const [plataforma, padrao] of Object.entries(nomes) as [Plataforma, RegExp][]) {
      const falas = FALAS_POR_CONTEXTO[`plataformaDetectada:${plataforma}`];
      assert.ok(falas.length >= 3, plataforma);
      for (const fala of falas) assert.match(fala, padrao, `${plataforma}: ${fala}`);
      const escolhida = falaPlataformaDetectada(plataforma, null, () => 0.5);
      assert.ok(falas.includes(escolhida));
    }
  });

  it('YouTube pausado explica o bloqueio e oferece alternativa', () => {
    for (const fala of FALAS_POR_CONTEXTO['plataformaDetectada:youtube-pausado']) {
      assert.match(fala, /pausad|bloqueando/);
      assert.match(fala, /TikTok|Instagram|Kwai/);
    }
    assert.equal(humorDoContexto('plataformaDetectada:youtube-pausado'), 'triste');
  });

  it('plataforma desconhecida não bloqueia: o urso tenta mesmo assim', () => {
    const falas = FALAS_POR_CONTEXTO['plataformaDetectada:desconhecida'];
    assert.ok(falas.some((fala) => /tento|tentar|desiste/.test(fala)));
    assert.equal(humorDoContexto('plataformaDetectada:desconhecida'), 'atento');
    assert.equal(humorDoContexto('plataformaDetectada:tiktok'), 'feliz');
  });

  it('atalhos de sucesso e erro devolvem falas do contexto certo', () => {
    for (const tipo of ['video', 'foto', 'audio', 'carrossel'] as const) {
      assert.ok(FALAS_POR_CONTEXTO[`sucesso:${tipo}`].includes(falaSucesso(tipo, null, () => 0)));
      assert.equal(humorDoContexto(`sucesso:${tipo}`), 'festa');
    }
    for (const tipo of ['linkInvalido', 'naoEntregou', 'privado'] as const) {
      assert.ok(FALAS_POR_CONTEXTO[`erro:${tipo}`].includes(falaErro(tipo, null, () => 0)));
    }
    assert.equal(humorDoContexto('erro:linkInvalido'), 'confuso');
    assert.equal(humorDoContexto('erro:naoEntregou'), 'triste');
    assert.equal(humorDoContexto('erro:privado'), 'triste');
  });
});

describe('humor por contexto', () => {
  it('todo contexto tem um humor válido do App', () => {
    const validos = new Set([
      'normal',
      'feliz',
      'festa',
      'cocegas',
      'pensando',
      'atento',
      'surpreso',
      'confuso',
      'triste',
      'sono',
      'tonto',
    ]);
    for (const contexto of CONTEXTOS_FALA) {
      assert.ok(validos.has(HUMOR_POR_CONTEXTO[contexto]), contexto);
      assert.equal(humorDoContexto(contexto), HUMOR_POR_CONTEXTO[contexto]);
    }
    assert.equal(humorDoContexto('procurando'), 'pensando');
    assert.equal(humorDoContexto('saudacao:madrugada'), 'sono');
    assert.equal(humorDoContexto('colouLink'), 'atento');
    assert.equal(humorDoContexto('favorito'), 'feliz');
    assert.equal(humorDoContexto('historico'), 'atento');
  });
});

describe('anti-repetição', () => {
  it('nunca repete a última fala do mesmo contexto (mapa da memória)', () => {
    for (const contexto of CONTEXTOS_FALA) {
      for (const ultima of FALAS_POR_CONTEXTO[contexto]) {
        for (const sorteio of [0, 0.25, 0.5, 0.75, 0.999]) {
          const fala = escolherFala(contexto, { [contexto]: ultima }, () => sorteio);
          assert.notEqual(fala, ultima, `${contexto} repetiu com rng=${sorteio}`);
          assert.ok(FALAS_POR_CONTEXTO[contexto].includes(fala));
        }
      }
    }
  });

  it('nunca repete a última fala do mesmo contexto (lista recente)', () => {
    const contexto: ContextoFala = 'sucesso:video';
    const banco = FALAS_POR_CONTEXTO[contexto];
    // Histórico misturado: a última fala DESTE contexto é banco[2].
    const historico = [banco[0], 'fala de outro contexto', banco[2]];
    for (const sorteio of [0, 0.5, 0.999]) {
      const fala = escolherFala(contexto, historico, () => sorteio);
      assert.notEqual(fala, banco[2]);
      assert.notEqual(fala, banco[0], 'também evita a penúltima do contexto');
    }
  });

  it('sem histórico, ou com histórico vazio, escolhe do banco', () => {
    for (const historico of [undefined, null, {}, []] as const) {
      const fala = escolherFala('colouLink', historico, () => 0);
      assert.equal(fala, FALAS_POR_CONTEXTO.colouLink[0]);
    }
  });

  it('rng injetado torna a escolha determinística e fica dentro do banco', () => {
    const banco = FALAS_POR_CONTEXTO.procurando;
    assert.equal(escolherFala('procurando', null, () => 0), banco[0]);
    assert.equal(escolherFala('procurando', null, () => 0.999), banco[banco.length - 1]);
    // rng fora do intervalo não quebra nem sai do banco.
    assert.ok(banco.includes(escolherFala('procurando', null, () => 1)));
    assert.ok(banco.includes(escolherFala('procurando', null, () => -1)));
    assert.ok(banco.includes(escolherFala('procurando', null, () => Number.NaN)));
  });

  it('última fala de outro contexto não bloqueia este', () => {
    const fala = escolherFala(
      'baixando',
      { colouLink: FALAS_POR_CONTEXTO.baixando[0] },
      () => 0,
    );
    assert.equal(fala, FALAS_POR_CONTEXTO.baixando[0]);
  });

  it('proximaFala devolve fala, humor e memória já atualizada', () => {
    const primeira = proximaFala(memoriaVazia(), 'favorito', () => 0, AGORA);
    assert.equal(primeira.fala, FALAS_POR_CONTEXTO.favorito[0]);
    assert.equal(primeira.humor, 'feliz');
    assert.equal(primeira.memoria.ultimasFalas.favorito, primeira.fala);
    assert.equal(primeira.memoria.ultimoUso, AGORA);

    const segunda = proximaFala(primeira.memoria, 'favorito', () => 0, AGORA);
    assert.notEqual(segunda.fala, primeira.fala);
  });
});

describe('memória local', () => {
  it('salva e lê de volta na chave certa, sem dado pessoal', () => {
    const { loja, dados } = armazenamentoFalso();
    let m = memoriaVazia();
    m = registrarDownload(m, 'tiktok', 'mp4', AGORA);
    m = registrarDownload(m, 'tiktok', 'mp3', AGORA);
    m = registrarDownload(m, 'instagram', 'mp4', AGORA);
    m = registrarFavorito(m, AGORA);

    assert.equal(salvarMemoriaUrso(m, loja), true);
    assert.ok(dados.has(CHAVE_MEMORIA_URSO));
    assert.equal(CHAVE_MEMORIA_URSO, 'downhub:urso-memoria');

    const lida = lerMemoriaUrso(loja);
    assert.deepEqual(lida, normalizarMemoria(m));
    assert.equal(lida.downloadsPorPlataforma.tiktok, 2);
    assert.deepEqual(lida.formatosPorPlataforma.tiktok, { mp4: 1, mp3: 1 });
    assert.equal(lida.totalDownloads, 3);
    assert.equal(lida.totalFavoritos, 1);
    assert.equal(lida.sequenciaSucessos, 3);
    assert.equal(lida.ultimoUso, AGORA);
    assert.equal(lida.ultimoDownload, AGORA);
  });

  it('registrar não altera a memória recebida e erro zera a sequência', () => {
    const original = memoriaVazia();
    const depois = registrarDownload(original, 'kwai', 'mp4', AGORA);
    assert.equal(original.totalDownloads, 0);
    assert.equal(depois.totalDownloads, 1);
    assert.equal(depois.sequenciaSucessos, 1);
    assert.equal(registrarErro(depois, AGORA).sequenciaSucessos, 0);
    assert.equal(registrarUso(original, AGORA).ultimoUso, AGORA);
  });

  it('memória corrompida não quebra: volta vazia ou normalizada', () => {
    const casos: string[] = [
      'lixo{{{',
      '',
      '"só um texto"',
      '42',
      'null',
      '[]',
      '{"versao":99}',
      '{"totalDownloads":"muitos","ultimoUso":"ontem"}',
      '{"downloadsPorPlataforma":{"tiktok":"muito","plataforma-inventada":9}}',
      '{"ultimasFalas":{"colouLink":42,"contexto-inventado":"oi"}}',
      '{"formatosPorPlataforma":{"tiktok":{"mp4":-3,"mp3":2.9}}}',
    ];
    for (const bruto of casos) {
      const { loja } = armazenamentoFalso({ [CHAVE_MEMORIA_URSO]: bruto });
      const lida = lerMemoriaUrso(loja);
      assert.equal(lida.versao, 1, bruto);
      assert.ok(Number.isInteger(lida.totalDownloads) && lida.totalDownloads >= 0, bruto);
    }

    const { loja } = armazenamentoFalso({
      [CHAVE_MEMORIA_URSO]: JSON.stringify({
        totalDownloads: 7.9,
        downloadsPorPlataforma: { tiktok: 5, 'plataforma-inventada': 9 },
        ultimasFalas: { colouLink: 'Colou!', 'contexto-inventado': 'oi' },
        formatosPorPlataforma: { tiktok: { mp4: -3, mp3: 2.9 } },
        campoInventado: 'some daqui',
      }),
    });
    const lida = lerMemoriaUrso(loja);
    assert.equal(lida.totalDownloads, 7);
    assert.deepEqual(lida.downloadsPorPlataforma, { tiktok: 5 });
    assert.deepEqual(lida.ultimasFalas, { colouLink: 'Colou!' });
    assert.deepEqual(lida.formatosPorPlataforma, { tiktok: { mp4: 0, mp3: 2 } });
    assert.ok(!('campoInventado' in lida));
  });

  it('armazenamento que lança erro ou nem existe não quebra', () => {
    const quebrado: ArmazenamentoMinimo = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('cheio');
      },
    };
    assert.deepEqual(lerMemoriaUrso(quebrado), memoriaVazia());
    assert.equal(salvarMemoriaUrso(memoriaVazia(), quebrado), false);
    assert.deepEqual(lerMemoriaUrso(null), memoriaVazia());
    assert.equal(salvarMemoriaUrso(memoriaVazia(), null), false);
    // Sem argumento e sem localStorage (ambiente de teste): também não quebra.
    assert.deepEqual(lerMemoriaUrso(), memoriaVazia());
    assert.equal(salvarMemoriaUrso(memoriaVazia()), false);
  });

  it('normalizarMemoria aceita qualquer lixo', () => {
    for (const lixo of [undefined, null, 0, 'oi', [], () => 1]) {
      assert.deepEqual(normalizarMemoria(lixo), memoriaVazia());
    }
  });
});

describe('sugestões do urso', () => {
  it('retorno depois de dias comemora a volta (limiar de 3 dias)', () => {
    const base = memoria({ totalDownloads: 4, totalFavoritos: 1, sequenciaSucessos: 1 });
    const tresDias = { ...base, ultimoUso: AGORA - LIMIARES_SUGESTAO.diasDeAusencia * DIA };
    assert.match(sugestaoDoUrso(tresDias, AGORA) ?? '', /saudade/i);

    const doisDias = { ...base, ultimoUso: AGORA - 2 * DIA };
    assert.equal(sugestaoDoUrso(doisDias, AGORA), null);
  });

  it('sequência de sucessos é comemorada (limiar de 5)', () => {
    const cinco = memoria({ totalDownloads: 9, totalFavoritos: 2, sequenciaSucessos: 5 });
    const sugestao = sugestaoDoUrso(cinco, AGORA) ?? '';
    assert.match(sugestao, /5 downloads seguidos/);

    const quatro = memoria({ totalDownloads: 9, totalFavoritos: 2, sequenciaSucessos: 4 });
    assert.equal(sugestaoDoUrso(quatro, AGORA), null);
  });

  it('quem nunca baixou recebe o convite da estreia', () => {
    assert.match(sugestaoDoUrso(memoriaVazia(), AGORA) ?? '', /Primeira vez/);
    assert.match(
      sugestaoDoUrso(memoria({ totalDownloads: 0 }), AGORA) ?? '',
      /Primeira vez/,
    );
  });

  it('muito TikTok em mp4 sem nunca baixar só o som sugere o mp3', () => {
    const soVideo = memoria({
      totalDownloads: 6,
      totalFavoritos: 1,
      sequenciaSucessos: 2,
      downloadsPorPlataforma: { tiktok: 6 },
      formatosPorPlataforma: { tiktok: { mp4: 5, mp3: 0 } },
    });
    assert.match(sugestaoDoUrso(soVideo, AGORA) ?? '', /só o som em mp3/);

    // Já baixou só o som uma vez: a dica some.
    const jaTestou = memoria({
      ...soVideo,
      formatosPorPlataforma: { tiktok: { mp4: 9, mp3: 1 } },
    });
    assert.equal(sugestaoDoUrso(jaTestou, AGORA), null);

    // Abaixo do limiar: nenhuma dica ainda.
    const poucos = memoria({
      totalDownloads: 4,
      totalFavoritos: 1,
      sequenciaSucessos: 2,
      downloadsPorPlataforma: { tiktok: 4 },
      formatosPorPlataforma: { tiktok: { mp4: 4, mp3: 0 } },
    });
    assert.equal(sugestaoDoUrso(poucos, AGORA), null);
  });

  it('quem baixa e nunca favoritou recebe a dica da estrelinha', () => {
    const semFavorito = memoria({
      totalDownloads: LIMIARES_SUGESTAO.downloadsSemFavoritar,
      totalFavoritos: 0,
      sequenciaSucessos: 1,
      downloadsPorPlataforma: { instagram: 2, kwai: 1 },
    });
    assert.match(sugestaoDoUrso(semFavorito, AGORA) ?? '', /estrelinha/);

    const comFavorito = memoria({ ...semFavorito, totalFavoritos: 1 });
    assert.equal(sugestaoDoUrso(comFavorito, AGORA), null);
  });

  it('quase tudo de uma plataforma só sugere conhecer os outros cantinhos', () => {
    const soInstagram = memoria({
      totalDownloads: 10,
      totalFavoritos: 3,
      sequenciaSucessos: 2,
      downloadsPorPlataforma: { instagram: 9, kwai: 1 },
      formatosPorPlataforma: { instagram: { mp4: 8, mp3: 1 } },
    });
    const sugestao = sugestaoDoUrso(soInstagram, AGORA) ?? '';
    assert.match(sugestao, /adora o Instagram/);
    assert.match(sugestao, /TikTok/);

    // Bem distribuído: nenhuma dica.
    const distribuido = memoria({
      totalDownloads: 12,
      totalFavoritos: 3,
      sequenciaSucessos: 2,
      downloadsPorPlataforma: { instagram: 5, tiktok: 4, kwai: 3 },
      formatosPorPlataforma: { tiktok: { mp4: 3, mp3: 1 } },
    });
    assert.equal(sugestaoDoUrso(distribuido, AGORA), null);
  });

  it('prioridade: retorno vence sequência, sequência vence as outras dicas', () => {
    const voltouComSequencia = memoria({
      totalDownloads: 20,
      totalFavoritos: 0,
      sequenciaSucessos: 8,
      ultimoUso: AGORA - 10 * DIA,
      formatosPorPlataforma: { tiktok: { mp4: 20, mp3: 0 } },
    });
    assert.match(sugestaoDoUrso(voltouComSequencia, AGORA) ?? '', /saudade/i);

    const sequenciaComDicaPendente = memoria({
      totalDownloads: 20,
      totalFavoritos: 0,
      sequenciaSucessos: 8,
      formatosPorPlataforma: { tiktok: { mp4: 20, mp3: 0 } },
    });
    assert.match(sugestaoDoUrso(sequenciaComDicaPendente, AGORA) ?? '', /seguidos/);
  });

  it('sem motivo para dica, devolve null; memória corrompida não quebra', () => {
    const tranquilo = memoria({
      totalDownloads: 2,
      totalFavoritos: 1,
      sequenciaSucessos: 1,
      downloadsPorPlataforma: { tiktok: 1, instagram: 1 },
      formatosPorPlataforma: { tiktok: { mp4: 1, mp3: 0 } },
    });
    assert.equal(sugestaoDoUrso(tranquilo, AGORA), null);
    assert.equal(
      sugestaoDoUrso('lixo' as unknown as MemoriaUrso, AGORA) !== undefined,
      true,
    );
  });
});
