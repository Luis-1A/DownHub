export function detectarBarrasDe(deps: any, ...args: any[]) {
  const { amostrasBarrasRef, ultimaAmostraRef, setRecorteConteudo } = deps;
  const [v] = args;
  const detectarBarras = (v: any) => detectarBarrasDe(deps, v);
    if (!v.videoWidth || !v.videoHeight || v.readyState < 2) return;
    if (amostrasBarrasRef.current.length >= 6) return;
    const agora = performance.now();
    if (agora - ultimaAmostraRef.current < 700) return;
    ultimaAmostraRef.current = agora;
    try {
      const W = 72;
      const H = Math.max(24, Math.round(W * v.videoHeight / v.videoWidth));
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(v, 0, 0, W, H);
      const px = ctx.getImageData(0, 0, W, H).data;
      const escuro = (i: number) => px[i] < 20 && px[i + 1] < 20 && px[i + 2] < 20;
      const linhaPreta = (y: number) => {
        let n = 0;
        for (let x = 0; x < W; x++) if (escuro((y * W + x) * 4)) n++;
        return n / W >= 0.98;
      };
      const colunaPreta = (x: number) => {
        let n = 0;
        for (let y = 0; y < H; y++) if (escuro((y * W + x) * 4)) n++;
        return n / H >= 0.98;
      };
      let topo = 0; while (topo < H && linhaPreta(topo)) topo++;
      let base = 0; while (base < H - topo && linhaPreta(H - 1 - base)) base++;
      let esq = 0; while (esq < W && colunaPreta(esq)) esq++;
      let dir = 0; while (dir < W - esq && colunaPreta(W - 1 - dir)) dir++;
      let recorte: { x: number; y: number; w: number; h: number } | null = null;
      const simetrico = (a: number, b: number, total: number) => Math.abs(a - b) / total <= 0.06;
      if (topo / H >= 0.08 && base / H >= 0.08 && simetrico(topo, base, H) && (H - topo - base) / H >= 0.3) {
        recorte = { x: 0, y: topo / H, w: 1, h: (H - topo - base) / H };
      } else if (esq / W >= 0.08 && dir / W >= 0.08 && simetrico(esq, dir, W) && (W - esq - dir) / W >= 0.3) {
        recorte = { x: esq / W, y: 0, w: (W - esq - dir) / W, h: 1 };
      }
      amostrasBarrasRef.current.push(recorte);
      // Sem play só há o quadro parado: confirma com uma segunda
      // amostra dele pra prévia já abrir sem as barras.
      if (amostrasBarrasRef.current.length <= 2 && amostrasBarrasRef.current.filter(Boolean).length < 2) {
        const fonte = v.currentSrc;
        setTimeout(() => {
          if (v.isConnected && v.currentSrc === fonte) {
            ultimaAmostraRef.current = 0;
            detectarBarras(v);
          }
        }, 900);
      }
      const validas = amostrasBarrasRef.current.filter(Boolean) as Array<{ x: number; y: number; w: number; h: number }>;
      // 2 amostras concordando já bastam; sem barras, nada muda.
      if (validas.length >= 2) {
        const a = validas[validas.length - 2], b = validas[validas.length - 1];
        if (Math.abs(a.y - b.y) < 0.04 && Math.abs(a.h - b.h) < 0.04 && Math.abs(a.x - b.x) < 0.04 && Math.abs(a.w - b.w) < 0.04) {
          setRecorteConteudo(b);
          amostrasBarrasRef.current = new Array(6).fill(b);
        }
      }
    } catch { /* quadro de outra origem sem CORS: mantém proporção do arquivo */ }
}
