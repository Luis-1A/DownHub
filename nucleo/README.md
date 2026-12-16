# Núcleo do DownHub

Todo o núcleo do sistema mora nesta pasta:

- `extractors.ts` — extratores (TikTok, Instagram, etc.), sonda de MP4
  (parser do `moov`: stsz/mdhd/esds/btrt), score/ranking de candidatos
  (resolução + qualidade de áudio) e `resolveMediaUrl`.
- `slideshow.ts` — foto do TikTok (slideshow) com música.
- `proxy.ts` — proxy de download (streaming, Range/206, sem recompressão).
- `remux.ts` — melhor vídeo + melhor áudio por cópia de bytes (sem
  recodificar): quando o áudio embutido é ruim (<64 kbps) e a faixa
  separada do mesmo corte é bem melhor, `/api/remux` entrega o MP4
  remontado com faststart; qualquer falha cai no vídeo normal.

As entradas da Vercel ficam em `api/` (`resolve.ts`, `batch.ts`,
`proxy.ts`, `remux.ts`) porque a Vercel exige essa pasta para as functions; elas só
chamam o núcleo. O `server.ts` da raiz é o servidor local de
desenvolvimento.

O núcleo fica em Node/TypeScript (decisão do Luis, 15/12/2026): é o que
a Vercel executa nas functions.
