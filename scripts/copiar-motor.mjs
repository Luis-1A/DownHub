// Copia o core single-thread do ffmpeg.wasm (dependencia @ffmpeg/core
// 0.12.x, GPL-2.0-or-later) pra public/ffmpeg/0.12.10/, servido da
// propria origem com cache immutable (vercel.json). O binario (~31 MB)
// nao entra no git: ele vem do npm install e e copiado em todo build.
// So baixa no aparelho quando a montagem foto+musica cai neste caminho.
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const origem = join(raiz, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm');
const destino = join(raiz, 'public', 'ffmpeg', '0.12.10');
mkdirSync(destino, { recursive: true });
for (const arquivo of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) {
  cpSync(join(origem, arquivo), join(destino, arquivo));
}
console.log('motor de montagem copiado pra public/ffmpeg/0.12.10/');
