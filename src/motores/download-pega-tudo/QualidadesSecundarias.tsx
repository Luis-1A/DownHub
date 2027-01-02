import { ChevronDown, ChevronUp, Download } from 'lucide-react';
import { urlDownloadQualidade } from './urlsDownload';

export function QualidadesSecundarias(props: any) {
  const { media, avancadoAberto, showAllQualities, setShowAllQualities } = props;
  return (
    <>
      {/* Secondary Available Qualities Toggle */}
              {media.qualities && media.qualities.length > 2 && !media.botChallenge && (avancadoAberto || media.mediaType === 'image' || media.mediaType === 'audio') && (
                <div className="mt-1">
                  <button
                    type="button"
                    onClick={() => setShowAllQualities(!showAllQualities)}
                    className="w-full flex items-center justify-center gap-1.5 text-xs text-[var(--muted)] hover:text-white py-2"
                  >
                    <span>{showAllQualities ? 'Ocultar outras qualidades' : `Ver todas as ${media.qualities.length} resoluções disponíveis`}</span>
                    {showAllQualities ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {showAllQualities && (
                    <div className="grid gap-1.5 mt-2 pt-2 border-t border-[var(--line)]">
                      {media.qualities.map((q, idx) => (
                        <a
                          key={`${q.quality}-${idx}`}
                          href={urlDownloadQualidade(media, q)}
                          download={`${(media.title || 'video').replace(/["\r\n/\\]/g, '_')}_${q.quality}.mp4`}
                          className="flex items-center justify-between p-3 rounded-xl bg-white/5 hover:bg-white/10 text-xs border border-[var(--line)] text-[var(--ink)] transition-colors"
                        >
                          <span className="font-semibold">{q.label}</span>
                          <span className="text-[var(--muted)] flex items-center gap-1">
                            <Download className="w-3 h-3" /> Baixar
                          </span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

</>
  );
}