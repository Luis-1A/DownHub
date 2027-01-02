import { Check, ChevronDown, ChevronRight, Link2, Settings2, Star, Volume2 } from 'lucide-react';

export function ConfiguracoesAvancadas(props: any) {
  const { media, bestVideoUrl, bestAudioUrl, avancadoAberto, setAvancadoAberto, selectedVolume, setSelectedVolume, copiarLinkDireto, linkCopiado, alternarFavorito, favoritoDaMidia, ehFavorito } = props;
  return (
    <>
      {/* Configuracoes avancadas (foto Gemini): volume, copiar
                  e favoritar moram aqui dentro. Sem Compartilhar. */}
              {!media.botChallenge && (bestVideoUrl || bestAudioUrl) && (
                <div className="grid gap-3">
                  <button
                    type="button"
                    onClick={() => setAvancadoAberto(!avancadoAberto)}
                    aria-expanded={avancadoAberto}
                    className="res-avancado"
                  >
                    <Settings2 className="w-6 h-6 flex-none text-[var(--muted)]" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[16px] font-bold leading-tight whitespace-nowrap">Configurações avançadas</span>
                      <span className="block text-[13px] text-[var(--muted)] mt-0.5">Opções e melhorias (Volume, Melhorar, Copiar link)</span>
                    </span>
                    {avancadoAberto ? <ChevronDown className="w-5 h-5 flex-none text-[var(--muted)]" /> : <ChevronRight className="w-5 h-5 flex-none text-[var(--muted)]" />}
                  </button>

                  {avancadoAberto && (
                    <div className="grid gap-3 px-1">
                      <div>
                        <label className="text-xs font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5 mb-2">
                          <Volume2 className="w-3.5 h-3.5 text-[var(--peach)]" />
                          <span>Volume do Áudio</span>
                          <span className="normal-case tracking-normal font-medium">
                            {selectedVolume === '100' ? '· Original' : `· ${selectedVolume}%`}
                          </span>
                        </label>
                        <div className="flex gap-1 p-1 rounded-xl bg-white/5 border border-[var(--line)]">
                          {(['50', '75', '100', '125', '150'] as const).map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setSelectedVolume(val)}
                              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                selectedVolume === val
                                  ? 'bg-[var(--peach)] text-[#1c1815] font-bold shadow-sm'
                                  : 'text-[var(--ink)] hover:bg-white/10'
                              }`}
                            >
                              {val}%
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={copiarLinkDireto}
                          className="flex flex-1 items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold bg-white/5 border border-[var(--line)] text-[var(--ink)] hover:bg-white/10 cursor-pointer"
                        >
                          {linkCopiado ? <Check className="w-4 h-4 text-[var(--ok)]" /> : <Link2 className="w-4 h-4" />}
                          {linkCopiado ? 'Link copiado!' : 'Copiar link'}
                        </button>
                        <button
                          type="button"
                          onClick={() => alternarFavorito(favoritoDaMidia(media))}
                          className="flex flex-1 items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold bg-white/5 border border-[var(--line)] text-[var(--ink)] hover:bg-white/10 cursor-pointer"
                          aria-pressed={ehFavorito(media.sourceUrl)}
                        >
                          <Star className={`w-4 h-4 ${ehFavorito(media.sourceUrl) ? 'fill-[var(--peach)] text-[var(--peach)]' : ''}`} />
                          {ehFavorito(media.sourceUrl) ? 'Favoritado ⭐' : 'Favoritar'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
</>
  );
}