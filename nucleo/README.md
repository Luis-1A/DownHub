# Núcleo do DownHub 🐻

É aqui que o DownHub pensa. Todo o trabalho pesado mora nesta pasta,
em Node/TypeScript, sem dependência pesada.

## Como funciona, passo a passo

1. **Você cola o link** (TikTok ou Instagram) e o site chama `/api/resolve`.
2. **Extratores** (`extractors.ts`) perguntam pra plataforma quais arquivos
   existem pra aquele link: vídeo em várias qualidades, foto, música.
3. **Sonda MP4**: pra cada candidato, o núcleo lê só o começo do arquivo
   (o `moov`) e mede a verdade — resolução real e bitrate real de vídeo
   e de áudio. Nada de confiar no nome do campo ("HD" que é mentira
   perde).
4. **Ranking**: cada candidato ganha uma nota. Resolução manda, mas
   áudio fraco é penalizado pesado: vídeo bonito com som de radinho
   perde pra vídeo um pouco menor com som limpo.
5. **Áudio melhor possível** (`remux.ts`): se todos os vídeos vêm com
   áudio ruim e existe uma faixa de áudio separada bem melhor do mesmo
   corte, o núcleo junta o melhor vídeo com o melhor áudio por cópia de
   bytes — sem recodificar, sem perder qualidade. Se algo falhar, entrega
   o vídeo normal. **Nunca impede de baixar**, nem que seja só a foto.
6. **Entrega** (`proxy.ts`): o arquivo desce em streaming, com suporte a
   pausa/retomada (Range), sem recompressão.

## Arquivos

- `extractors.ts` — extratores, sonda MP4 e ranking de qualidade.
- `slideshow.ts` — foto do TikTok (slideshow) com música.
- `proxy.ts` — proxy de download (streaming, Range/206).
- `remux.ts` — melhor vídeo + melhor áudio por cópia de bytes.

As entradas da Vercel ficam em `api/` porque a Vercel exige essa pasta
pras functions; elas só chamam o núcleo. O `server.ts` da raiz é o
servidor local de desenvolvimento.

## Quer ajudar?

Issues e pull requests são bem-vindos no repositório. Ideias: novos
extratores, ranking ainda mais esperto, testes.
