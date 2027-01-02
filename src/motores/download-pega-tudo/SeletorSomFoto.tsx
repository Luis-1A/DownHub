import { Music } from 'lucide-react';
import { mostrarSomDoVideo } from '../visual-tapa-na-cara/midiaTela';

// Seletor de som do video da foto (JSX movido do App, mesmas classes/textos).
export function SeletorSomFoto({ mostrar, media, audioEnviado, setAudioEnviado, setFonteSom, setVideoFotoUrl, musicaPublicacao, somVideoFoto }: any) {
  const MOSTRAR_CRIAR_VIDEO = mostrar;
  return (<>
{MOSTRAR_CRIAR_VIDEO && mostrarSomDoVideo(media) && (
                  <div className="grid gap-1.5">
                    <span className="text-xs font-bold text-[var(--peach)] flex items-center gap-1.5">
                      <Music className="w-3.5 h-3.5" /> Som do vídeo
                    </span>
                    {audioEnviado ? (
                      <div className="grid gap-1.5">
                        <span className="text-xs text-[var(--muted)] truncate">🎵 {audioEnviado.nome}</span>
                        <audio src={audioEnviado.url} controls loop className="w-full h-9" />
                        <div className="flex gap-1.5">
                          <label className="flex-1 text-center py-2 px-3 rounded-xl text-xs font-semibold border bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10 cursor-pointer">
                            Trocar áudio
                            <input
                              type="file"
                              accept="audio/*,.mp3,.m4a,.wav,.ogg"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                setAudioEnviado((ant) => { if (ant) URL.revokeObjectURL(ant.url); return { nome: f.name, url: URL.createObjectURL(f) }; });
                                setFonteSom('enviado');
                                setVideoFotoUrl(null);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => { URL.revokeObjectURL(audioEnviado.url); setAudioEnviado(null); setFonteSom(null); setVideoFotoUrl(null); }}
                            className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold border bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10"
                          >
                            Remover
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="text-center py-2.5 px-3 rounded-xl text-xs font-semibold border border-dashed bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10 cursor-pointer">
                        🎵 Enviar áudio do aparelho (mp3, m4a, wav, ogg)
                        <input
                          type="file"
                          accept="audio/*,.mp3,.m4a,.wav,.ogg"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            setAudioEnviado({ nome: f.name, url: URL.createObjectURL(f) });
                            setFonteSom('enviado');
                            setVideoFotoUrl(null);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    )}
                    {(musicaPublicacao || audioEnviado) && (
                      <div className="flex flex-wrap gap-1.5">
                        {musicaPublicacao && (
                          <button type="button" onClick={() => setFonteSom('publicacao')}
                            className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${somVideoFoto === musicaPublicacao ? 'bg-[var(--peach)] border-[var(--peach)] text-[#1c1815] font-bold' : 'bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10'}`}>
                            Música da publicação
                          </button>
                        )}
                        {audioEnviado && (
                          <button type="button" onClick={() => setFonteSom('enviado')}
                            className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${somVideoFoto === audioEnviado.url ? 'bg-[var(--peach)] border-[var(--peach)] text-[#1c1815] font-bold' : 'bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10'}`}>
                            Meu áudio
                          </button>
                        )}
                        <button type="button" onClick={() => setFonteSom('nenhum')}
                          className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${!somVideoFoto ? 'bg-[var(--peach)] border-[var(--peach)] text-[#1c1815] font-bold' : 'bg-white/5 border-[var(--line)] text-[var(--ink)] hover:bg-white/10'}`}>
                          Sem som
                        </button>
                      </div>
                    )}
                    <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                      O som é cortado no tempo do vídeo, com fade no fim. Se for mais curto que o vídeo, repete em loop.
                    </p>
                  </div>
                  )}
</>);
}
