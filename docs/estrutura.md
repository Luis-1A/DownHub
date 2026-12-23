# Mapa da estrutura do DownHub

Onde fica cada coisa, pra ninguém se perder. Regra: arquivo novo entra na pasta do assunto dele; raiz só tem configuração e entrada do site.

```
DownHub/
├── index.html          entrada do site (Vite)
├── package.json        dependências e comandos (npm é o oficial)
├── package-lock.json   trava de versões do npm (único lockfile)
├── vite.config.ts      configuração do Vite/Tailwind
├── tsconfig.json       configuração do TypeScript
├── vercel.json         build, rotas e cache na Vercel
├── server.ts           servidor local de desenvolvimento (Express)
├── .env.example        exemplo de variáveis (sem segredo de verdade)
│
├── src/                FRONT (roda no aparelho de quem baixa)
│   ├── main.tsx        ponto de partida do React
│   ├── App.tsx         tela principal e fluxo de download
│   ├── index.css       estilos
│   └── lib/            ferramentas do front
│       ├── capacidade.ts        tier do aparelho (fraco/médio/forte)
│       ├── clientResolver.ts    resolução de link no cliente
│       ├── enhanceVideoQuality.ts  melhorado via WebCodecs/WebGL
│       ├── melhorarQualidade.ts    plano de força do melhorado
│       ├── melhorarViaVideo.ts     melhorado via player/canvas
│       ├── melhorarFotoMaxima.ts   foto em qualidade máxima (neural)
│       ├── montarFotoFfmpeg.ts     foto+música via ffmpeg.wasm (reserva)
│       ├── remuxAudio.ts           remontar vídeo+áudio no cliente
│       ├── midiaTela.ts            prévia/mídia na tela
│       └── ursoCerebro.ts          comportamento do urso mascote
│
├── api/                ENTRADAS serverless da Vercel (fininhas)
│   ├── resolve.ts      cola o link, devolve candidatos medidos
│   ├── proxy.ts        entrega o arquivo em streaming
│   ├── remux.ts        entrega vídeo+áudio remontados
│   ├── batch.ts        vários links de uma vez
│   └── stream.ts       streaming auxiliar
│
├── nucleo/             CÉREBRO no servidor (Node/TypeScript puro)
│   ├── extractors.ts   extratores principais + sonda MP4 + ranking
│   ├── tiktok-proprio.ts, facebook.ts, threads.ts, bluesky.ts,
│   │   soundcloud.ts, streamable.ts, archive.ts, wikimedia.ts,
│   │   plataformas-novas.ts, abertas-comum.ts   extratores por plataforma
│   ├── slideshow.ts    post de foto/carrossel com música
│   ├── remux.ts        juntar melhor vídeo + melhor áudio sem recodificar
│   ├── proxy.ts        entrega com Range/206
│   └── README.md       detalhe do núcleo
│
├── public/             arquivos servidos direto (sem build)
│   ├── icons/          ícones do PWA e do urso
│   ├── manifest.webmanifest, sw.js   PWA (instalar no aparelho)
│   ├── robots.txt, sitemap.xml       busca
│   └── assets/         imagens usadas pelo site
│       (public/ffmpeg/ é gerado no build e fica fora do git)
│
├── scripts/            tarefas de manutenção/build
│   ├── copiar-motor.mjs      copia o core ffmpeg.wasm no build
│   └── generate-bear-png.py  gera os PNGs do urso
│
├── bin/yt-dlp          motor de extração usado no servidor
├── testes/             testes + fixtures (respostas gravadas das plataformas)
└── docs/               documentação (este mapa, APK Android, auth YouTube)
```

## Convenções

- **Um lockfile só:** `package-lock.json` (npm). Não commitar `bun.lock`/`yarn.lock`.
- **Nada de resíduo em `public/`:** tudo ali é servido pra internet. Print, zip e rascunho ficam fora do repo.
- **Front x servidor:** código que roda no aparelho vai em `src/`; código que roda na Vercel vai em `nucleo/` com entrada fina em `api/`.
- **Teste novo** entra em `testes/` com fixture em `testes/fixtures/<plataforma>/`.
- **Segredo nunca:** só `.env.example` com nome da variável, sem valor.

## Pendente de decisão do dono

Itens sem referência no código, mantidos até o Luis decidir apagar (conteúdo único não some sem ele):

- `public/assets/aistudio/` — HTML, print e zip antigos servidos publicamente (~1,7 MB).
- `public/assets/urso-novo.webp` — sem referência encontrada.
- `metadata.json` — resíduo de gerador antigo, sem referência.
- Dependências sem uso aparente no `package.json` (`btch-downloader`,
  `instagram-url-direct`, `snapsave-media-downloader`, `ultra-igdl`,
  `motion`, `autoprefixer`): remover exige regenerar o lockfile e testar o
  build, então fica pra uma rodada própria.
