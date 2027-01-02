
import { Download } from 'lucide-react';

export function ItensCarrossel(props: any) {
  const { videosDoCarrossel, fotosDoCarrossel, media, dispararHumor } = props;
  return (
    <>
      {/* CARROSSEL MISTO: fotos ao lado do vídeo, uma a uma.
                  Nunca impedir baixar — foto do post tem botão próprio
                  mesmo quando o vídeo principal veio junto. */}
              {(videosDoCarrossel.length > 0 || fotosDoCarrossel.length > 0) && (
                <div className="grid gap-2.5 p-3 rounded-2xl bg-[rgba(255,194,142,0.08)] border border-[rgba(255,194,142,0.25)]">
                  <span className="text-xs font-bold text-[var(--peach)] flex items-center gap-1.5">
                    🖼️ Itens do carrossel ({videosDoCarrossel.length + fotosDoCarrossel.length})
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {videosDoCarrossel.map((item, i) => (<a key={'video-' + i} href={item.url} download target="_blank" rel="noreferrer" className="group relative overflow-hidden rounded-xl border border-white/10 bg-white/5"><img src={item.thumbnail || media?.thumbnail || ''} alt={'Vídeo ' + (i + 1)} loading="lazy" className="h-24 w-full object-cover" /><span className="flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold text-white/80 group-hover:text-white"><Download size={14} /> Vídeo {i + 1}</span></a>))} {fotosDoCarrossel.map((foto, i) => (
                      <a
                        key={`${foto}-${i}`}
                        href={foto}
                        download={`${(media.title || 'foto').replace(/["\r\n/\\]/g, '_')}_${i + 1}.jpg`}
                        onClick={() => dispararHumor('festa', `Baixando a foto ${i + 1} do carrossel! 🖼️`, 3500)}
                        className="grid gap-1.5 p-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-[var(--line)] text-[var(--ink)] transition-colors"
                        aria-label={`Baixar foto ${i + 1} de ${fotosDoCarrossel.length}`}
                      >
                        <img
                          src={foto}
                          alt={`Foto ${i + 1} do carrossel`}
                          loading="lazy"
                          className="w-full aspect-square object-cover rounded-lg bg-black"
                        />
                        <span className="flex items-center justify-center gap-1 text-xs font-bold">
                          <Download className="w-3.5 h-3.5" /> Foto {i + 1}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

</>
  );
}