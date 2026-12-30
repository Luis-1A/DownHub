# Coisas pra arrumar — DownHub

Lista levantada em 30/12/2026. O site voltou pro original que funcionava;
nada daqui foi aplicado. Arrumar um item por vez, testando no celular.

## Decisão do Luis (vale até ele mudar)
- Por enquanto: melhorar apenas o áudio e entregar o vídeo original
  mais real possível. Melhoria de vídeo pausada até ele pensar como fazer.

## Qualidade de vídeo (quando voltar)
- [ ] Melhoria piorava o vídeo: letra colorida perdia a cor
      (letra preta caiu de 10,1% pra 1,5% dos pixels no caso
      https://vt.tiktok.com/YSJL3YMsWD/) e criava mancha/franja verde.
- [ ] Cor carimbada errada no melhorado (sRGB full em vez de
      BT.709 limited) — player Android deslocava a cor pro verde.
- [ ] Melhorado só pode sair se for realmente melhor que o original;
      se piorar cor/qualidade, entregar original rotulado.
- [ ] `/api/enhance` não existe no servidor (405) — a "melhoria no
      servidor" nunca rodou; melhorar arquivo local sempre falhava.

## Áudio
- [ ] Melhorado saía com áudio fraco/diferente (32 kbps) em vez da
      faixa melhor da fonte (129–134 kbps), falhando em silêncio.
- [ ] Junção do melhor áudio falha em navegador sem encoder AAC
      (Chromium Linux); no Galaxy A17 funciona. Precisa rota reserva.
- [ ] Casos pra testar sempre: YSJY5UVuPx, YSJL3YMsWD, YSJLvwyG2C.

## Rótulos e tela
- [ ] Rótulos inventados: 576x1024 aparecia como "1024p / SD 720p".
      Mostrar dimensão medida de verdade.
- [ ] Painel dizia "melhoria aplicada" entregando original.
- [ ] Seletor de volume na tela sem efeito no download:
      remover ou implementar (decisão do Luis).
- [ ] "Baixar foto em qualidade máxima": manter ou tirar
      (decisão do Luis).

## Resolve e plataformas
- [ ] YouTube Short podendo sair mudo; `mode:'audio'` ignorado.
- [ ] Vídeo disfarçado de MP3; batch com proxy quebrado e
      resolves demais em paralelo.
- [ ] Carrossel Instagram com vários vídeos só entrega o primeiro.
- [ ] Timeouts em resolve/proxy/stream; erros engolidos em silêncio
      precisam deixar rastro no console.

## Download e foto com música
- [ ] Clique de download engolido; fallback saindo do site.
- [ ] Photo Mode perdendo fotos; música sumindo ou mudo fingindo.
- [ ] Capa disfarçada de "Vídeo MP4"; marca d'água vencendo limpa.
- [ ] Nomes/extensões frágeis; download cancelado no Android.

## Regras que não se quebram
- Nunca impedir de baixar, nem foto/capa.
- Original sempre disponível e rotulado.
- Foto com música: todas as fotos em sequência, nunca mudo fingindo.
- Teddy literal, cenário natural sem quadrado, mesversário dia 27,
  madrugada 23h–05:57.
