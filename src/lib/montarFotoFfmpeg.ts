// Fallback forte foto+musica: ffmpeg.wasm single-thread, lazy no clique.
// Sem COOP/COEP (core single nao precisa de SharedArrayBuffer), sem
// travar a home: core (~31MB) so baixa quando este caminho e chamado e
// fica em cache HTTP immutable + Cache Storage. Peso nao e veto (Luis,
// 23/12/2026); o custo real e a primeira espera, mostrada na tela.
//
// Licenca: wrapper @ffmpeg/ffmpeg MIT; core @ffmpeg/core 0.12.x
// GPL-2.0-or-later (libx264/x265). Repo publico + aviso de licenca com
// link da fonte correspondente sao obrigatorios ao servir o core.
// Nunca usar core 0.11.x (nonfree/libfdk-aac, nao redistribuivel).
//
// Uso: so quando Mediabunny/WebCodecs nao entrega H.264+AAC (Safari
// antigo, Firefox sem AAC mesmo com @mediabunny/aac-encoder, falha de
// encode). Foto continua baixavel se isto falhar; MediaRecorder e o
// ultimo recurso depois daqui.

type Entrada = {
  fotos: Blob[];            // todas as fotos, em sequencia
  audio: Blob | null;       // musica original/previsao, ja baixada via proxy
  duracaoSeg: number;       // teto 60
  largura: number;          // tier: 540 ou 720
  altura: number;           // tier: 960 ou 1280
  fps: number;              // tier: 15/24/30
  aoProgresso?: (pct: number, etapa: 'baixando-motor' | 'montando') => void;
};

let motor: any = null;

async function carregarMotor(aoProgresso?: Entrada['aoProgresso']) {
  if (motor) return motor;
  const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
    import('@ffmpeg/ffmpeg'),
    import('@ffmpeg/util'),
  ]);
  const ff = new FFmpeg();
  ff.on('progress', ({ progress }: any) => {
    aoProgresso?.(Math.min(99, Math.round(progress * 100)), 'montando');
  });
  // Core servido da propria origem (public/ffmpeg/), com
  // Cache-Control immutable no vercel.json: baixa 1x, depois cache.
  // toBlobURL evita problema de worker cross-origin.
  const base = '/ffmpeg/0.12.10';
  aoProgresso?.(0, 'baixando-motor');
  await ff.load({
    coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm'),
  });
  motor = ff;
  return ff;
}

export async function montarFotoFfmpeg(e: Entrada): Promise<Blob> {
  const ff = await carregarMotor(e.aoProgresso);
  const dur = Math.max(1, Math.min(60, e.duracaoSeg));
  const porFoto = dur / Math.max(1, e.fotos.length);

  // Fotos ja vem compostas 9:16 (fundo desfocado) do canvas, ou cruas:
  // scale+pad garante dimensao par e sem deformar.
  for (let i = 0; i < e.fotos.length; i++) {
    await ff.writeFile(`foto${i}.jpg`, new Uint8Array(await e.fotos[i].arrayBuffer()));
  }
  if (e.audio) {
    await ff.writeFile('musica.audio', new Uint8Array(await e.audio.arrayBuffer()));
  }

  const entradas: string[] = [];
  e.fotos.forEach((_, i) => entradas.push('-loop', '1', '-t', String(porFoto), '-i', `foto${i}.jpg`));
  if (e.audio) entradas.push('-stream_loop', '-1', '-i', 'musica.audio');

  const n = e.fotos.length;
  const filtros = e.fotos
    .map((_, i) => `[${i}:v]scale=${e.largura}:${e.altura}:force_original_aspect_ratio=decrease,pad=${e.largura}:${e.altura}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${e.fps}[v${i}]`)
    .join(';');
  const concat = `${e.fotos.map((_, i) => `[v${i}]`).join('')}concat=n=${n}:v=1:a=0[vout]`;

  const args = [
    ...entradas,
    '-filter_complex', `${filtros};${concat}`,
    '-map', '[vout]',
    ...(e.audio ? ['-map', `${n}:a`, '-af', `atrim=0:${dur},afade=t=out:st=${Math.max(0, dur - 1)}:d=1`, '-c:a', 'aac', '-b:a', '128k'] : []),
    '-t', String(dur),
    // Foto parada: x264 e barato (quadros repetidos), tune stillimage
    // + preset veryfast = qualidade melhor que encoder de hardware no
    // mesmo tamanho, sem o custo de re-encode de video real.
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage',
    '-crf', '20', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    'saida.mp4',
  ];

  const codigo = await ff.exec(args);
  if (codigo !== 0) throw new Error('ffmpeg-montagem-falhou');
  const dados = await ff.readFile('saida.mp4');
  // Limpeza da memoria virtual (aba nao acumula)
  for (let i = 0; i < n; i++) await ff.deleteFile(`foto${i}.jpg`).catch(() => {});
  if (e.audio) await ff.deleteFile('musica.audio').catch(() => {});
  await ff.deleteFile('saida.mp4').catch(() => {});
  return new Blob([dados as BlobPart], { type: 'video/mp4' });
}
