import { Sparkles } from 'lucide-react';

export function SeletoresQualidade(props: any) {
  const { media, maxAvailableHeight, selectedQuality, setSelectedQuality } = props;
  return (
    <>
{/* ============================================================
               QUALITY & VOLUME & PHOTO DURATION SELECTORS
               ============================================================ */}
            {!media.botChallenge && media.mediaType !== 'image' && media.mediaType !== 'audio' && (
              <div className="res-qualidade">
                <div className="flex items-center justify-between gap-3 pr-5 mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> Qualidade do vídeo
                  </span>
                  {maxAvailableHeight > 0 && (
                    <span className="text-xs text-[var(--muted)]">Original: <b className="text-[var(--ink)]">{maxAvailableHeight}p</b></span>
                  )}
                </div>
                <div className="res-qualidade-fileira">
                  {[
                    { key: 'auto', label: 'Automática', desc: 'Melhor real', minH: 0 },
                    { key: 'max', label: 'Máxima', desc: maxAvailableHeight ? `${maxAvailableHeight}p Nativa` : 'Original', minH: 0 },
                    { key: '1080p', label: '1080p', desc: 'Full HD', minH: 1080 },
                    { key: '720p', label: '720p', desc: 'Boa HD', minH: 720 },
                    { key: '480p', label: '480p', desc: 'Média SD', minH: 480 },
                    { key: '360p', label: '360p', desc: 'Econômica', minH: 360 }
                  ]
                    .filter((opt) => opt.minH === 0 || maxAvailableHeight >= opt.minH)
                    .map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setSelectedQuality(opt.key as any)}
                        className={`res-chip ${selectedQuality === opt.key ? 'sel' : ''}`}
                        aria-pressed={selectedQuality === opt.key}
                      >
                        <b>{opt.label}</b>
                        <small>{opt.desc}</small>
                      </button>
                    ))}
                </div>
              </div>
            )}

</>
  );
}
