import { Clock, Download, Film } from 'lucide-react';

export function CriarVideoFoto(props: any) {
  const { MOSTRAR_CRIAR_VIDEO, media, duracaoVideoFoto, setDuracaoVideoFoto, construirVideoFoto, construindoVideo, progressoVideoFoto, rotuloVideoFoto, fotosPublicacao, musicaPublicacao, erroVideoFoto, videoFotoUrl, videoFotoExt, dispararHumor } = props;
  return (
    <>
                  {MOSTRAR_CRIAR_VIDEO && !media.somenteCapa && (<div className="order-1 grid gap-2.5">
                  <div>
                    <label className="text-xs font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5 mb-2">
                      <Clock className="w-3.5 h-3.5 text-[var(--peach)]" />
                      <span>Quanto tempo o vídeo vai ter?</span>
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {[5, 10, 15, 30].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setDuracaoVideoFoto(sec)}
                          className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${
                            duracaoVideoFoto === sec
                              ? 'bg-[var(--peach)] border-[var(--peach)] text-[#1c1815] font-bold'
                              : 'bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={duracaoVideoFoto}
                        onChange={(e) => setDuracaoVideoFoto(Math.min(60, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                        className="w-20 py-2 px-2 rounded-xl bg-black/20 border border-[var(--line)] text-xs text-[var(--ink)] outline-none"
                        aria-label="Duração do vídeo em segundos"
                      />
                      <span className="self-center text-xs text-[var(--muted)]">segundos</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={construirVideoFoto}
                    disabled={construindoVideo}
                    className="flex items-center justify-between gap-3 bg-[#39C978] hover:bg-[#45D986] text-[#0D120F] min-h-[58px] px-4 py-3 rounded-2xl font-bold text-base transition-all shadow-md active:scale-[0.99] cursor-pointer disabled:opacity-70"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-[#14301f]/10 grid place-items-center">
                        <Film className="w-4 h-4" />
                      </div>
                      <div className="text-left">
                        <div className="leading-tight">{construindoVideo ? `Montando vídeo das fotos… ${progressoVideoFoto}%` : rotuloVideoFoto}</div>
                        <div className="text-xs opacity-75 font-medium">
                          {duracaoVideoFoto}s{fotosPublicacao.length > 1 ? ` • ${fotosPublicacao.length} fotos em sequência` : ''}{musicaPublicacao ? (media.musicaTrechoPublico ? ' com a música achada pelo nome (trecho pode não ser o exato)' : ' com a música da publicação') : ' • sem som'} • {estimativaVideoFoto}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs uppercase tracking-wider bg-[#14301f]/15 px-2.5 py-1 rounded-full">{duracaoVideoFoto}s</span>
                  </button>

                  {construindoVideo && (
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-[var(--peach)] transition-all" style={{ width: `${progressoVideoFoto}%` }} />
                    </div>
                  )}
                  {erroVideoFoto && <p className="text-xs text-[var(--bad)]">⚠️ {erroVideoFoto}</p>}
                  {videoFotoUrl && (
                    <div className="grid gap-2">
                      <video src={videoFotoUrl} controls playsInline className="w-full max-h-72 rounded-xl bg-black object-contain" />
                      <a
                        href={videoFotoUrl}
                        download={`${(media.title || 'foto').replace(/["\r\n/\\]/g, '_')}.${videoFotoExt}`}
                        onClick={() => dispararHumor('festa', 'Baixando o vídeo construído! 🎬', 3500)}
                        className="flex items-center justify-center gap-2 bg-[var(--peach)] text-[#1c1815] p-3.5 rounded-2xl font-bold active:scale-[0.99]"
                      >
                        <Download className="w-4 h-4" /> Baixar vídeo construído ({videoFotoExt.toUpperCase()})
                      </a>
                    </div>
                  )}
                  </div>)}
                </div>
              )}
    </>
  );
}
