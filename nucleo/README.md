# Núcleo do DownHub

Todo o núcleo do sistema mora nesta pasta:

- `extractors.ts` — extratores (TikTok, Instagram, etc.), sonda de MP4
  (parser do `moov`: stsz/mdhd/esds/btrt), score/ranking de candidatos
  (resolução + qualidade de áudio) e `resolveMediaUrl`.
- `slideshow.ts` — foto do TikTok (slideshow) com música.
- `proxy.ts` — proxy de download (streaming, Range/206, sem recompressão).

As entradas da Vercel ficam em `api/` (`resolve.ts`, `batch.ts`,
`proxy.ts`) porque a Vercel exige essa pasta para as functions; elas só
chamam o núcleo. O `server.ts` da raiz é o servidor local de
desenvolvimento.

O núcleo fica em Node/TypeScript (decisão do Luis, 15/12/2026): é o que
a Vercel executa nas functions.
