export function MusicaFoto(props:any){const {musicaPublicacao,media,Music,Download,dispararHumor,mostrarAvisoMusicaFoto}=props.deps; return (<>
                  {musicaPublicacao ? (
                    <div className="grid gap-1.5">
                      <span className="text-xs font-bold text-[var(--peach)] flex items-center gap-1.5">
                        <Music className="w-3.5 h-3.5" /> {media.musicaTrechoPublico ? 'Música achada pelo nome — trecho pode não ser o exato do post' : 'Música da publicação'}{media.audioBitrateKbps && !media.musicaTrechoPublico ? ` • ${media.audioBitrateKbps} kbps` : ''}
                      </span>
                      <audio src={musicaPublicacao} controls loop className="w-full h-9" />
                      {/* A música baixa separada também (Photo Mode é
                          fotos + música; nenhum dos dois fica preso). */}
                      <a
                        href={musicaPublicacao}
                        download={`${(media.title || 'musica').replace(/["\r\n/\\]/g, '_')}.mp3`}
                        onClick={() => dispararHumor('festa', 'Baixando a música da publicação! 🎵', 3500)}
                        className="flex items-center justify-center gap-2 bg-white/10 hover:bg-white/15 border border-[var(--line)] text-[var(--ink)] p-3 rounded-2xl font-bold active:scale-[0.99]"
                      >
                        <Download className="w-4 h-4" />
                        Baixar a música{media.audioBitrateKbps ? ` (${media.audioBitrateKbps} kbps)` : ''}
                      </a>
                    </div>
                  ) : mostrarAvisoMusicaFoto(media) ? (
                    <p className="text-xs text-[var(--muted)] leading-relaxed">
                      A música da publicação não veio junto (a plataforma não entrega o áudio da foto sem login). As fotos baixam normalmente aqui embaixo.
                    </p>
                  ) : null}
</>);}
