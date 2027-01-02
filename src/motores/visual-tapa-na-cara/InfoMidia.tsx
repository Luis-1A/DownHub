import { Clock, Music } from 'lucide-react';

export function InfoMidia(props: any) {
  const { media, ehFoto, musicaPublicacao, ehPhotoMode, videosDoCarrossel, fotosDoCarrossel, ratioConteudo, formatTime } = props;
  return (
    <>
{/* MEDIA INFORMATION */}
            {ehFoto ? (
              <div className="px-5 pt-4 pb-1">
                <p className="text-sm font-semibold truncate">
                  {media.somenteCapa ? 'Só a capa disponível' : `Foto${musicaPublicacao ? ' com música' : ''} do ${media.platformLabel}`}
                  {media.author ? <span className="text-[var(--muted)] font-normal"> • {media.author}</span> : null}
                </p>
                {media.somenteCapa && media.title && !/só capa/i.test(media.title) && <p className="text-xs text-[var(--muted)] mt-0.5 truncate">{media.title}</p>}
                {media.musica && <p className="text-xs text-[var(--muted)] mt-0.5 truncate">🎵 {media.musica}</p>}
                {media.somenteCapa && media.note && <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">{media.note}</p>}
              </div>
            ) : (
            <div className="px-5 pt-4 pb-4">
              {(
              <div className="flex items-center gap-2 flex-wrap mb-2.5">
                <span className="res-badge px-3 py-1 rounded-full text-xs font-bold">
                  {media.platformLabel}
                </span>

                {media.mediaType === 'image' && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--peach)] text-[#1c1815] flex items-center gap-1">
                    <span>🖼️</span>
                    <span>Foto{musicaPublicacao ? ' com música' : ''}</span>
                  </span>
                )}
                {media.mediaType === 'audio' && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--peach)] text-[#1c1815] flex items-center gap-1">
                    <Music className="w-3 h-3" />
                    <span>Áudio{media.audioBitrateKbps ? ` • ${media.audioBitrateKbps} kbps` : ''}</span>
                  </span>
                )}

                {ehPhotoMode && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--peach)] text-[#1c1815] flex items-center gap-1">
                    <span>✨</span>
                    <span>Photo Mode ({media.photoCount} fotos{media.audioUrl ? ' + música' : ''})</span>
                  </span>
                )}
                {(videosDoCarrossel.length > 0 || fotosDoCarrossel.length > 0) && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--peach)] text-[#1c1815] flex items-center gap-1">
                    <span>🖼️</span>
                    <span>{videosDoCarrossel.length} vídeo{videosDoCarrossel.length !== 1 ? 's' : ''} + {fotosDoCarrossel.length} foto{fotosDoCarrossel.length !== 1 ? 's' : ''}</span>
                  </span>
                )}

                {ratioConteudo && (
                  <span className="px-2 py-0.5 res-badge-suave px-3 py-1 rounded-full text-xs font-mono">
                    {ratioConteudo < 0.8 ? 'Vertical' : (ratioConteudo <= 1.2 ? 'Quadrado' : 'Horizontal')}
                  </span>
                )}

                {media.duration > 0 && (
                  <span className="px-2 py-0.5 res-badge-suave px-3 py-1 rounded-full text-xs flex items-center gap-1.5 font-mono">
                    <Clock className="w-3 h-3" />
                    {formatTime(media.duration)}
                  </span>
                )}
              </div>
              )}

              <h2 className="text-lg font-bold leading-snug tracking-tight text-balance">
                {media.title}
              </h2>

              <p className="text-sm text-[var(--muted)] mt-1">
                {[media.platformLabel, media.author].filter(Boolean).join(' • ')}
              </p>
              {media.musica && <p className="text-xs text-[var(--muted)] mt-0.5 truncate">🎵 {media.musica}</p>}

              {media.note && (
                <div className="mt-3 p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-[var(--muted)] leading-relaxed flex items-start gap-2">
                  <span className="text-[var(--lilac)] text-sm">ℹ️</span>
                  <span>{media.note}</span>
                </div>
              )}
            </div>
            )}
</>
  );
}
