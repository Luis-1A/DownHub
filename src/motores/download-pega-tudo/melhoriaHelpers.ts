import { registrarDownloadGlobal } from './contadorDownloads';

export const lerRelatorioHeader = (resp: Response, modoMelhoria: string) => {
    const raw = resp.headers.get('X-DownHub-Enhance-Stats');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(decodeURIComponent(raw));
      return {
        motor: 'servidor' as const,
        modo: String(parsed.modo || modoMelhoria),
        resumoAntes: typeof parsed.resumoAntes === 'string' ? parsed.resumoAntes : undefined,
        nitidezAntes: typeof parsed.nitidezAntes === 'number' ? parsed.nitidezAntes : undefined,
        nitidezDepois: typeof parsed.nitidezDepois === 'number' ? parsed.nitidezDepois : undefined,
        ganhoNitidezPct: typeof parsed.ganhoNitidezPct === 'number' ? parsed.ganhoNitidezPct : undefined,
        larguraAntes: typeof parsed.larguraAntes === 'number' ? parsed.larguraAntes : undefined,
        alturaAntes: typeof parsed.alturaAntes === 'number' ? parsed.alturaAntes : undefined,
        larguraSaida: typeof parsed.larguraSaida === 'number' ? parsed.larguraSaida : undefined,
        alturaSaida: typeof parsed.alturaSaida === 'number' ? parsed.alturaSaida : undefined,
        etapas: Array.isArray(parsed.etapas) ? parsed.etapas : undefined,
      };
    } catch {
      return null;
    }
  };

  export const dispararDownloadBlob = (blob: Blob, nomeBase: string, ext: string, sufixo = 'melhorado') => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(nomeBase || 'video').replace(/["\r\n/\\]/g, '_')}-${sufixo}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    registrarDownloadGlobal();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  // Saída menor que a fonte nunca é "melhorada": sem dimensão sondável
  // ou abaixo de 90% da largura/altura da fonte, a saída é rejeitada e
  // o fluxo cai pro próximo caminho/original rotulado.
  export const sondarDimensoes = (blob: Blob) => new Promise<{ dur: number; w: number; h: number }>((resolve) => {
    const v = document.createElement('video');
    const u = URL.createObjectURL(blob);
    let feito = false;
    const fim = (r: { dur: number; w: number; h: number }) => {
      if (!feito) { feito = true; URL.revokeObjectURL(u); resolve(r); }
    };
    setTimeout(() => fim({ dur: 0, w: 0, h: 0 }), 5000);
    v.onloadedmetadata = () => fim({ dur: v.duration || 0, w: v.videoWidth || 0, h: v.videoHeight || 0 });
    v.onerror = () => fim({ dur: 0, w: 0, h: 0 });
    v.src = u;
  });
  export const dimensoesOk = (sonda: { w: number; h: number }, largFonte: number, altFonte: number) =>
    sonda.w > 0 && sonda.h > 0
    && (!largFonte || sonda.w >= largFonte * 0.9)
    && (!altFonte || sonda.h >= altFonte * 0.9);
  export const duracaoOk = (durSaida: number, durFonte: number) =>
    !durFonte || (durSaida > 0 && isFinite(durSaida)
      && Math.abs(durSaida - durFonte) <= Math.max(1, durFonte * 0.05));
  export const melhorarArquivoLocal = async (file: File, deps: any) => {
const { melhorando, cancelarMelhoriaRef, setMelhorando, setRelatorioMelhoria, setError, dispararHumor, modoMelhoria } = deps;
    if (melhorando) return;
    const controle = new AbortController();
    cancelarMelhoriaRef.current = controle;
    setMelhorando(8);
    setRelatorioMelhoria(null);
    setError(null);
    dispararHumor('pensando', `Analisando e melhorando "${file.name}"… ✨`);
    const baseNome = file.name.replace(/\.[^.]+$/, '') || 'video';
    try {
      const resp = await fetch(`/api/enhance?mode=${encodeURIComponent(modoMelhoria)}&upscale=auto&filename=${encodeURIComponent(baseNome + '-melhorado.mp4')}`, {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'video/mp4' },
        body: file,
        signal: controle.signal,
      });
      if (!resp.ok) {
        let msg = 'Não foi possível melhorar este vídeo no servidor.';
        try {
          const j = await resp.json();
          if (j?.error) msg = j.error;
        } catch {}
        throw new Error(msg);
      }
      setMelhorando(85);
      const stats = lerRelatorioHeader(resp, modoMelhoria);
      const blob = await resp.blob();
      if (blob.size < 1024) throw new Error('Vídeo melhorado saiu vazio.');
      const sondaArquivo = await sondarDimensoes(file);
      const sondaSaidaLocal = await sondarDimensoes(blob);
      if (!dimensoesOk(sondaSaidaLocal, sondaArquivo.w, sondaArquivo.h)
        || !duracaoOk(sondaSaidaLocal.dur, sondaArquivo.dur)) {
        throw new Error('O vídeo melhorado saiu menor que o original, então não baixei como melhorado. Seu arquivo original continua no aparelho.');
      }
      if (stats) setRelatorioMelhoria(stats);
      dispararDownloadBlob(blob, baseNome, 'mp4', modoMelhoria === 'desborrado' ? 'desborrado' : 'melhorado');
      const ganhoTxt = stats && typeof stats.ganhoNitidezPct === 'number' && stats.ganhoNitidezPct > 0
        ? ` (nitidez +${stats.ganhoNitidezPct}%)`
        : '';
      dispararHumor('festa', `Vídeo melhorado baixando${ganhoTxt}! ✨`, 5000);
    } catch (err: any) {
      if (controle.signal.aborted) {
        dispararHumor('triste', 'Melhoria cancelada.', 3000);
      } else {
        setError(String(err?.message || 'Erro ao melhorar o vídeo local.'));
        dispararHumor('triste', 'Não consegui melhorar esse arquivo 😢', 4000);
      }
    } finally {
      setMelhorando(0);
      cancelarMelhoriaRef.current = null;
    }
  };
