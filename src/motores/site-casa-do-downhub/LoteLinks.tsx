
import { Download, X } from 'lucide-react';

export function LoteLinks(props: any) {
  const { loteAberto, loteSecaoRef, setLoteAberto, loteTexto, setLoteTexto, processarLote, loteCarregando, loteResultados } = props;
  return (
    <>
        {/* DOWNLOAD EM LOTE — só aparece quando aberto pelo menu hambúrguer */}
        {loteAberto && (
          <div className="mt-5" ref={loteSecaoRef} id="secao-lote">
            <div className="p-4 rounded-2xl bg-[var(--glass)] border border-[var(--line)] animate-entrance">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="lote" className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                  Cole até 15 links, um por linha (TikTok e Instagram)
                </label>
                <button
                  type="button"
                  onClick={() => setLoteAberto(false)}
                  className="mini-btn flex-none"
                  aria-label="Fechar download em lote"
                  title="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <textarea
                id="lote"
                value={loteTexto}
                onChange={(e) => setLoteTexto(e.target.value)}
                placeholder={'https://www.tiktok.com/@alguem/video/123...\nhttps://www.instagram.com/reel/abc...'}
                rows={4}
                className="w-full mt-2 p-3 rounded-xl bg-black/20 border border-[var(--line)] text-sm text-[var(--ink)] placeholder:text-[var(--muted)] outline-none focus:border-[var(--lilac)] resize-y"
              />
              <button
                type="button"
                onClick={processarLote}
                disabled={loteCarregando}
                className="mt-3 w-full py-3 rounded-2xl bg-[var(--peach)] text-[#3a1a0a] font-bold text-sm cursor-pointer disabled:opacity-70"
              >
                {loteCarregando ? 'Resolvendo links…' : `Resolver ${loteTexto.split(/\n+/).filter((l) => l.trim()).length || ''} link(s) em lote`.trim()}
              </button>
              {loteResultados.length > 0 && (
                <div className="grid gap-2 mt-3">
                  {loteResultados.map((r, i) => (
                    <div key={`${r.url}-${i}`} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white/5 border border-[var(--line)] text-xs">
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold truncate text-[var(--ink)]">{r.titulo || r.url}</div>
                        <div className="text-[var(--muted)] truncate">{r.ok ? `${r.plataforma || 'Vídeo'} • pronto para baixar` : r.erro}</div>
                      </div>
                      {r.ok && r.downloadUrl ? (
                        <a href={r.downloadUrl} download className="flex-none px-3 py-2 rounded-xl bg-[var(--lilac)] text-[#14301f] font-bold flex items-center gap-1">
                          <Download className="w-3.5 h-3.5" /> Baixar
                        </a>
                      ) : (
                        <span className="flex-none text-[var(--bad)] font-semibold">Falhou</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
    </>
  );
}
