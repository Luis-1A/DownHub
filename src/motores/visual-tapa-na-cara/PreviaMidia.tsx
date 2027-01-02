import { Play } from 'lucide-react';

export function PreviaMidia(props: any) {
  const { playerStyle, ehFoto, fotoAtual, media, fotosPublicacao, fotoIndice, setFotoIndice, setVideoFotoUrl, setVideoDims, setAspectRatio, videoRef, handleVideoMetadata, detectarBarras, setIsPlaying, setCurrentTime, isMuted, recorteConteudo, handleVideoTap, setIsMuted, isPlaying } = props;
  return (
    <>
{/* ADAPTIVE IN-SITE VIDEO PLAYER */}
            <div className="resultado-player relative flex items-center justify-center overflow-hidden">
              <div
                className="player-adaptive relative w-full"
                style={playerStyle}
              >
                {ehFoto && fotoAtual ? (
                  // Post de foto: foto grande no site (+ música se veio)
                  <div className="relative w-full h-full flex items-center justify-center bg-black">
                    <img
                      src={fotoAtual}
                      alt={media.title}
                      className="w-full h-full object-contain"
                      onLoad={(e) => {
                        const el = e.currentTarget;
                        if (el.naturalWidth && el.naturalHeight) {
                          setVideoDims({ width: el.naturalWidth, height: el.naturalHeight });
                          setAspectRatio(el.naturalWidth / el.naturalHeight);
                        }
                      }}
                    />
                    {fotosPublicacao.length > 1 && (
                      <>
                        <button
                          type="button"
                          aria-label="Foto anterior"
                          onClick={() => { setFotoIndice((i) => (i - 1 + fotosPublicacao.length) % fotosPublicacao.length); setVideoFotoUrl(null); }}
                          className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 text-white grid place-items-center cursor-pointer"
                        >‹</button>
                        <button
                          type="button"
                          aria-label="Próxima foto"
                          onClick={() => { setFotoIndice((i) => (i + 1) % fotosPublicacao.length); setVideoFotoUrl(null); }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 text-white grid place-items-center cursor-pointer"
                        >›</button>
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/60 text-white text-[11px] font-mono">
                          {Math.min(fotoIndice, fotosPublicacao.length - 1) + 1}/{fotosPublicacao.length}
                        </span>
                      </>
                    )}
                  </div>
                ) : media.botChallenge || (media.embedUrl && !media.directVideoUrl) ? (
                  // Embedded player iframe with responsive proportions
                  <iframe
                    src={media.embedUrl || media.directVideoUrl}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    title={media.title}
                  />
                ) : media.directVideoUrl ? (
                  // HTML5 video player with dynamic aspect ratio and custom controls
                  <div className="relative w-full h-full group flex items-center justify-center bg-black">
                    <video
                      ref={videoRef}
                      src={media.streamUrl || media.proxyVideoUrl || media.directVideoUrl}
                      poster={media.thumbnail}
                      onLoadedMetadata={handleVideoMetadata}
                      onLoadedData={(e) => detectarBarras(e.currentTarget)}
                      onCanPlay={(e) => detectarBarras(e.currentTarget)}
                      onSeeked={(e) => detectarBarras(e.currentTarget)}
                      onPlay={() => setIsPlaying(true)}
                      onPause={() => setIsPlaying(false)}
                      onTimeUpdate={() => {
                        if (videoRef.current) {
                          setCurrentTime(videoRef.current.currentTime);
                          detectarBarras(videoRef.current);
                        }
                      }}
                      onEnded={() => setIsPlaying(false)}
                      playsInline
                      preload="metadata" muted={isMuted} className="object-contain cursor-pointer"
                      style={recorteConteudo ? {
                        position: 'absolute',
                        width: `${100 / recorteConteudo.w}%`,
                        height: `${100 / recorteConteudo.h}%`,
                        left: `${-100 * recorteConteudo.x / recorteConteudo.w}%`,
                        top: `${-100 * recorteConteudo.y / recorteConteudo.h}%`,
                        maxWidth: 'none',
                      } : { width: '100%', height: '100%' }}
                      onClick={handleVideoTap} onVolumeChange={(e) => setIsMuted(e.currentTarget.muted)}
                    />

                    {/* Quick overlay play/pause button when paused */}
                    {!isPlaying && (
                      <button
                        onClick={handleVideoTap}
                        className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white grid place-items-center cursor-pointer hover:scale-105 active:scale-95 transition-transform"
                        aria-label="Reproduzir vídeo"
                      >
                        <Play className="w-8 h-8 fill-current ml-1" />
                      </button>
                    )}

                    </div>
                  ) : (
                  // Fallback poster image
                  <img
                    src={media.thumbnail || 'https://images.unsplash.com/photo-1536240478700-b869070f9279?w=800&auto=format&fit=crop&q=80'}
                    alt={media.title}
                    className="w-full h-full object-contain"
                  />
                )}
              </div>
            </div>

</>
  );
}
