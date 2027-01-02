export function RelatorioMelhoria(props: any) {
  const { media, bestVideoUrl, relatorioMelhoria } = props;
  return (
    <>
      {media.mediaType !== 'image' && media.mediaType !== 'audio' && bestVideoUrl && !media.botChallenge && relatorioMelhoria && (
                  <div className="p-3 rounded-xl bg-[rgba(143,227,192,0.08)] border border-[rgba(143,227,192,0.28)] text-xs text-[var(--ink)] leading-relaxed">
                    <div className="font-bold text-[var(--ok)] mb-0.5">
                      ✓ Melhoria aplicada ({relatorioMelhoria.motor === 'servidor' ? 'Núcleo FFmpeg' : 'Navegador'} • {relatorioMelhoria.modo})
                    </div>
                    {relatorioMelhoria.resumoAntes && (
                      <div className="text-[var(--muted)]">Diagnóstico: {relatorioMelhoria.resumoAntes}</div>
                    )}
                    {typeof relatorioMelhoria.nitidezAntes === 'number' && typeof relatorioMelhoria.nitidezDepois === 'number' && (
                      <div>
                        Nitidez: <b>{relatorioMelhoria.nitidezAntes.toFixed(1)}</b> → <b>{relatorioMelhoria.nitidezDepois.toFixed(1)}</b>
                        {typeof relatorioMelhoria.ganhoNitidezPct === 'number' && (
                          <span className={relatorioMelhoria.ganhoNitidezPct >= 0 ? ' text-[var(--ok)] font-bold' : ''}>
                            {' '}({relatorioMelhoria.ganhoNitidezPct >= 0 ? '+' : ''}{relatorioMelhoria.ganhoNitidezPct}%)
                          </span>
                        )}
                      </div>
                    )}
                    {relatorioMelhoria.larguraSaida && relatorioMelhoria.alturaSaida && (
                      <div className="text-[var(--muted)]">
                        Resolução: {relatorioMelhoria.larguraAntes}x{relatorioMelhoria.alturaAntes} → <b className="text-[var(--ink)]">{relatorioMelhoria.larguraSaida}x{relatorioMelhoria.alturaSaida}</b>
                      </div>
                    )}
                    {relatorioMelhoria.etapas && relatorioMelhoria.etapas.length > 0 && (
                      <div className="text-[var(--muted)] mt-0.5">Etapas: {relatorioMelhoria.etapas.join(' → ')}</div>
                    )}
                  </div>
              )}

</>
  );
}