import { Download, ExternalLink, Film } from 'lucide-react';

export function BotaoVideoPrincipal(props: any) {
  const { media, bestVideoUrl, dispararHumor, baixarVideo, melhorando, remontandoAudio, selectedQuality, maxAvailableHeight, melhoriaAutomatica, planoAparelho, downloadSpecs, topQualityLabel } = props;
  return (
    <>
      {/* Primary Video Action */}
              {media.mediaType !== 'image' && media.mediaType !== 'audio' && ((!bestVideoUrl || media.botChallenge) ? (
                <a
                  href={media.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => dispararHumor('festa', `Abrindo em ${media.platformLabel}! 🚀`, 3500)}
                  className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#e6683c] to-[#bc1888] text-white p-4 rounded-2xl font-bold transition-all shadow-md active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-white/20 grid place-items-center">
                      <ExternalLink className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="leading-tight">Abrir na Plataforma ({media.platformLabel})</div>
                      <div className="text-xs opacity-90 font-medium">Assista em alta definição no app ou navegador</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-xs uppercase tracking-wider bg-black/20 px-2.5 py-1 rounded-full">
                    <span>Abrir</span>
                  </div>
                </a>
              ) : (
                <a
                  href={bestVideoUrl}
                  download={`${(media.title || 'video').replace(/["\r\n/\\]/g, '_')}.mp4`}
                  onClick={baixarVideo}
                  className="res-primario flex items-center justify-between gap-3 font-bold transition-all active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-9 h-9 flex-none rounded-full bg-white/20 grid place-items-center">
                      <Film className="w-4.5 h-4.5" />
                    </div>
                    <div>
                      <div className="text-[16px] leading-tight whitespace-nowrap">
                        {melhorando
                          ? `Melhorando automaticamente… ${melhorando}% (tocar pra cancelar)`
                          : remontandoAudio ? 'Preparando…' : 'Baixar Vídeo MP4'}
                      </div>
                      <div className="text-[13px] opacity-90 font-normal mt-0.5">
                        {selectedQuality === 'auto'
                          ? `Automática${maxAvailableHeight ? ` • ${maxAvailableHeight}p` : ''} • ${melhoriaAutomatica ? `Melhoria automática${planoAparelho?.estimativa ? ` ${planoAparelho.estimativa}` : ''}` : 'Original • Melhor áudio'}`
                          : selectedQuality === 'max'
                            ? `Máxima${maxAvailableHeight ? ` • ${maxAvailableHeight}p` : ''} • ${melhoriaAutomatica ? `Melhoria automática${planoAparelho?.estimativa ? ` ${planoAparelho.estimativa}` : ''}` : 'Original • Melhor áudio'}`
                            : `${selectedQuality.toUpperCase()} • ${downloadSpecs?.resLabel || topQualityLabel} • Original sem perda`}
                      </div>
                    </div>
                  </div>
                  <span className="res-pill"><Download className="w-3.5 h-3.5" />{selectedQuality === 'auto' ? 'AUTO' : selectedQuality === 'max' ? 'MAX' : selectedQuality.toUpperCase()}</span>
                </a>
              ))}

</>
  );
}