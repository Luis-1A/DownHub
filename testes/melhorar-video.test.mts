import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import {
  analisarFrameLuma,
  classificarDesfoque,
  classificarCompressao,
  classificarRuido,
  classificarContraste,
  planejarRestauracaoVideo,
  verificarFerramentasVideo,
  melhorarVideoComFfmpeg,
} from '../nucleo/melhorar-video.ts';

import {
  EFICIENCIA,
  analisarBlurRgba,
  planejarMelhoria,
} from '../src/motores/download-pega-tudo/melhorarQualidade.ts';

const execFileAsync = promisify(execFile);

function gerarFrameNitido(w: number, h: number): Uint8Array {
  const buf = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Xadrez de alto contraste com barras finas para gerar bordas nítidas
      const celula = ((Math.floor(x / 16) + Math.floor(y / 16)) % 2) === 0;
      const barra = (x % 32) < 2 || (y % 32) < 2;
      buf[y * w + x] = barra ? 245 : celula ? 210 : 35;
    }
  }
  return buf;
}

function aplicarBlurBox(src: Uint8Array, w: number, h: number, raio: number, passos: number): Uint8Array {
  let atual = new Uint8Array(src);
  for (let p = 0; p < passos; p++) {
    const tmp = new Uint8Array(w * h);
    // Passada horizontal
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let soma = 0;
        let cont = 0;
        for (let k = -raio; k <= raio; k++) {
          const xx = Math.max(0, Math.min(w - 1, x + k));
          soma += atual[row + xx];
          cont++;
        }
        tmp[row + x] = Math.round(soma / cont);
      }
    }
    const proximo = new Uint8Array(w * h);
    // Passada vertical
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let soma = 0;
        let cont = 0;
        for (let k = -raio; k <= raio; k++) {
          const yy = Math.max(0, Math.min(h - 1, y + k));
          soma += tmp[yy * w + x];
          cont++;
        }
        proximo[y * w + x] = Math.round(soma / cont);
      }
    }
    atual = proximo;
  }
  return atual;
}

function gerarFrameBlocagem8x8(w: number, h: number): Uint8Array {
  const buf = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Valor constante por bloco 8x8 com degrau forte na borda do bloco
      const bx = Math.floor(x / 8);
      const by = Math.floor(y / 8);
      buf[y * w + x] = ((bx + by) % 2 === 0) ? 185 : 70;
    }
  }
  return buf;
}

test('analisarFrameLuma e classificarDesfoque distinguem frame nítido de frame borrado', () => {
  const w = 160;
  const h = 120;
  const nitido = gerarFrameNitido(w, h);
  const borrado = aplicarBlurBox(nitido, w, h, 3, 3);

  const mNitido = analisarFrameLuma(nitido, w, h);
  const mBorrado = analisarFrameLuma(borrado, w, h);

  assert.ok(mNitido.nitidez > mBorrado.nitidez * 5, `Esperava nitidez muito maior: ${mNitido.nitidez} vs ${mBorrado.nitidez}`);
  assert.ok(mNitido.energiaBorda > mBorrado.energiaBorda * 1.5);
  assert.equal(classificarDesfoque(mNitido), 'nenhum');
  assert.ok(
    classificarDesfoque(mBorrado) === 'grave' || classificarDesfoque(mBorrado) === 'medio',
    `Desfoque esperado grave/medio, obtido: ${classificarDesfoque(mBorrado)} (nitidez=${mBorrado.nitidez}, borda=${mBorrado.energiaBorda})`,
  );
});

test('analisarFrameLuma e classificarCompressao detectam blocagem 8x8', () => {
  const w = 160;
  const h = 120;
  const blocky = gerarFrameBlocagem8x8(w, h);
  const liso = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      liso[y * w + x] = Math.round((x / w) * 200 + 25);
    }
  }

  const mBlocky = analisarFrameLuma(blocky, w, h);
  const mLiso = analisarFrameLuma(liso, w, h);

  assert.ok(mBlocky.blocagem > 1.28, `Esperava blocagem > 1.28, obtido ${mBlocky.blocagem}`);
  assert.equal(classificarCompressao(0.2, mBlocky.blocagem), 'grave');
  assert.ok(mLiso.blocagem < 1.15);
  assert.equal(classificarCompressao(0.2, mLiso.blocagem), 'nenhuma');
});

test('classificadores de ruído e contraste cobrem faixas corretamente', () => {
  assert.equal(classificarRuido(1.0), 'baixo');
  assert.equal(classificarRuido(3.0), 'medio');
  assert.equal(classificarRuido(6.0), 'alto');

  assert.equal(classificarContraste({
    nitidez: 100, energiaBorda: 10, blocagem: 1, ruido: 1, contraste: 20, brilhoMedio: 120, saturacaoClipping: 0,
  }), 'baixo');
  assert.equal(classificarContraste({
    nitidez: 100, energiaBorda: 10, blocagem: 1, ruido: 1, contraste: 60, brilhoMedio: 120, saturacaoClipping: 0.2,
  }), 'estourado');
  assert.equal(classificarContraste({
    nitidez: 100, energiaBorda: 10, blocagem: 1, ruido: 1, contraste: 55, brilhoMedio: 120, saturacaoClipping: 0.01,
  }), 'bom');
});

test('planejarRestauracaoVideo aplica desborrado forte mesmo em vídeo de bitrate alto', () => {
  const plano = planejarRestauracaoVideo({
    largura: 1280,
    altura: 720,
    fps: 30,
    desfoque: 'grave',
    compressao: 'nenhuma',
    ruido: 'baixo',
    contraste: 'bom',
    bppEfetivo: 0.14,
  }, { modo: 'auto' });

  assert.ok(plano.deblurLargo >= 1.0);
  assert.ok(plano.deblurMedio >= 0.9);
  assert.ok(plano.casForca >= 0.6);
  assert.equal(plano.deblockForca, 0);
  assert.equal(plano.debandForca, 0);
  assert.ok(plano.filtros.some((f) => f.startsWith('unsharp=lx=9:ly=9')));
  assert.ok(plano.filtros.some((f) => f.startsWith('cas=')));
});

test('planejarRestauracaoVideo ativa deblock, denoise e upscale Lanczos em vídeo comprimido pequeno', () => {
  const plano = planejarRestauracaoVideo({
    largura: 480,
    altura: 270,
    fps: 30,
    desfoque: 'medio',
    compressao: 'grave',
    ruido: 'medio',
    contraste: 'baixo',
    bppEfetivo: 0.018,
  }, { modo: 'restaurar' });

  assert.ok(plano.larguraSaida > 480 && plano.larguraSaida % 2 === 0);
  assert.ok(plano.alturaSaida > 270 && plano.alturaSaida % 2 === 0);
  assert.ok(plano.deblockForca >= 0.65);
  assert.ok(plano.denoiseForca >= 0.4);
  assert.ok(plano.debandForca >= 0.4);
  assert.ok(plano.filtros.some((f) => f.startsWith('deblock=')));
  assert.ok(plano.filtros.some((f) => f.startsWith('hqdn3d=')));
  assert.ok(plano.filtros.some((f) => f.includes('lanczos')));
  assert.ok(plano.filtros.some((f) => f.startsWith('gradfun=')));
});

test('planejarRestauracaoVideo no modo desborrado respeita travas e reduz deband', () => {
  const plano = planejarRestauracaoVideo({
    largura: 1920,
    altura: 1080,
    fps: 60,
    desfoque: 'grave',
    compressao: 'grave',
    ruido: 'baixo',
    contraste: 'bom',
    bppEfetivo: 0.02,
  }, { modo: 'desborrado' });

  assert.ok(plano.deblurLargo <= 1.6);
  assert.ok(plano.deblurMedio <= 1.4);
  assert.ok(plano.deblurFino <= 1.1);
  assert.ok(plano.casForca <= 0.92);
  assert.ok(plano.debandForca <= 0.2);
  assert.equal(plano.crf, 17);
  assert.equal(plano.larguraSaida, 1920);
  assert.equal(plano.alturaSaida, 1080);

  // Vídeo já nítido no modo desborrado não deve sofrer excesso de nitidez/halo
  const planoNitido = planejarRestauracaoVideo({
    largura: 1280,
    altura: 720,
    fps: 30,
    desfoque: 'nenhum',
    compressao: 'nenhuma',
    ruido: 'baixo',
    contraste: 'bom',
    bppEfetivo: 0.12,
  }, { modo: 'desborrado' });
  assert.ok(planoNitido.deblurLargo <= 0.4, `Esperava deblurLargo suave em vídeo já nítido, obtido ${planoNitido.deblurLargo}`);
  assert.ok(planoNitido.casForca <= 0.5, `Esperava casForca suave em vídeo já nítido, obtido ${planoNitido.casForca}`);
  assert.equal(planoNitido.crf, 20);
});

test('src/lib/melhorarQualidade: analisarBlurRgba, EFICIENCIA e planejarMelhoria', () => {
  assert.ok(EFICIENCIA.av1 > EFICIENCIA.hevc);
  assert.ok(EFICIENCIA.hevc > EFICIENCIA.h264);

  const w = 96;
  const h = 96;
  const sharpY = gerarFrameNitido(w, h);
  const blurY = aplicarBlurBox(sharpY, w, h, 3, 3);
  const toRgba = (yBuf: Uint8Array) => {
    const out = new Uint8Array(yBuf.length * 4);
    for (let i = 0; i < yBuf.length; i++) {
      out[i * 4] = yBuf[i];
      out[i * 4 + 1] = yBuf[i];
      out[i * 4 + 2] = yBuf[i];
      out[i * 4 + 3] = 255;
    }
    return out;
  };

  const bSharp = analisarBlurRgba(toRgba(sharpY), w, h);
  const bBlur = analisarBlurRgba(toRgba(blurY), w, h);
  assert.ok(bSharp.nitidez > bBlur.nitidez * 5);
  assert.equal(bSharp.desfoque, 'nenhuma');
  assert.ok(bBlur.desfoque === 'media' || bBlur.desfoque === 'grave');

  // Bitrate alto mas borrado precisa ativar deblur forte e segurar deband
  const planoBlur = planejarMelhoria({
    width: 1280,
    height: 720,
    fps: 30,
    videoKbps: 6000,
    codec: 'avc1.640028',
    nitidez: bBlur.nitidez,
    modo: 'desborrado',
  });
  assert.equal(planoBlur.severidade, 'nenhuma');
  assert.ok(planoBlur.desfoque === 'media' || planoBlur.desfoque === 'grave');
  assert.ok(planoBlur.deblur >= 0.8);
  assert.equal(planoBlur.deband, 0);

  // Codec AV1 deve ter bpp efetivo maior que H.264 no mesmo bitrate
  const planoH264 = planejarMelhoria({ width: 1280, height: 720, fps: 30, videoKbps: 1200, codec: 'h264' });
  const planoAv1 = planejarMelhoria({ width: 1280, height: 720, fps: 30, videoKbps: 1200, codec: 'av01.0.05M.08' });
  assert.ok(planoAv1.bpp > planoH264.bpp * 1.8);
});

test('integração FFmpeg: melhora objetivamente um vídeo borrado preservando áudio e dimensões pares', async () => {
  const tools = await verificarFerramentasVideo();
  assert.equal(tools.disponivel, true, 'FFmpeg precisa estar disponível para o teste de integração');
  assert.ok(tools.ffmpeg);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'downhub_test_enh_'));
  const inputBlur = path.join(tmpDir, 'borrado.mp4');
  let outputPath = '';

  try {
    // Gera um vídeo sintético rico em textura + áudio, já propositalmente borrado (gblur=sigma=3.5)
    await execFileAsync(tools.ffmpeg, [
      '-y', '-hide_banner', '-v', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=size=480x270:rate=25:duration=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-vf', 'gblur=sigma=3.5',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k',
      '-shortest',
      inputBlur,
    ], { timeout: 30_000 });

    const resultado = await melhorarVideoComFfmpeg(inputBlur, {
      modo: 'desborrado',
      tmpDir,
    });
    outputPath = resultado.outputPath;

    assert.ok(fs.existsSync(outputPath));
    assert.ok(resultado.tamanhoBytes > 10_000);
    assert.equal(resultado.larguraSaida % 2, 0);
    assert.equal(resultado.alturaSaida % 2, 0);
    assert.ok(resultado.larguraSaida > 480, 'Vídeo 480x270 deveria receber upscale');
    assert.ok(
      resultado.metricasDepois.nitidez > resultado.diagnosticoAntes.metricas.nitidez,
      `Nitidez deveria subir: antes=${resultado.diagnosticoAntes.metricas.nitidez}, depois=${resultado.metricasDepois.nitidez}`,
    );
    assert.ok(resultado.ganhoNitidezPct > 0, `ganhoNitidezPct esperado > 0, obtido ${resultado.ganhoNitidezPct}`);

    // Verifica via ffprobe que o áudio e a duração foram preservados
    if (tools.ffprobe) {
      const { stdout } = await execFileAsync(tools.ffprobe, [
        '-v', 'error', '-show_streams', '-show_format', '-of', 'json', outputPath,
      ]);
      const probe = JSON.parse(stdout);
      const v = probe.streams.find((s: any) => s.codec_type === 'video');
      const a = probe.streams.find((s: any) => s.codec_type === 'audio');
      assert.ok(v, 'Saída precisa ter stream de vídeo');
      assert.ok(a, 'Saída precisa preservar stream de áudio');
      const dur = Number(probe.format?.duration || 0);
      assert.ok(dur >= 1.8 && dur <= 2.3, `Duração inesperada: ${dur}s`);
    }
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});
