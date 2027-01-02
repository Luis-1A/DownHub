import { Download } from 'lucide-react';

export function BotoesFoto(props: any) {
  const { media, fotoAtual, dispararHumor, fotoMaximaPct, cancelarFotoRef, baixarFotoMaxima, fotosPublicacao, fotoIndice } = props;
  return (
    <>
                  <a
                    href={fotoAtual}
                    download={`${(media.title || 'foto').replace(/["\r\n/\\]/g, '_')}.jpg`}
                    onClick={() => dispararHumor('festa', media.somenteCapa ? 'Baixando a capa JPG! 🖼️' : 'Baixando só a foto! 🖼️', 3500)}
                    className="order-2 flex items-center justify-between gap-3 bg-[#29243D] hover:bg-[#332C4D] border border-[var(--line)] text-[var(--ink)] p-4 rounded-2xl font-bold transition-all active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-white/10 grid place-items-center">🖼️</div>
                      <div>
                        <div className="leading-tight">{media.somenteCapa ? 'Baixar capa JPG' : 'Baixar só a foto'}</div>
                        <div className="text-xs text-[var(--muted)] font-normal">
                          {media.somenteCapa ? 'Capa do reel • JPG' : fotosPublicacao.length > 1 ? `Foto ${Math.min(fotoIndice, fotosPublicacao.length - 1) + 1} de ${fotosPublicacao.length} • JPG` : 'Imagem original • JPG'}
                        </div>
                      </div>
                    </div>
                    <Download className="w-4 h-4" />
                  </a>


                  {!media.somenteCapa && (<button
                    type="button"
                    onClick={fotoMaximaPct ? () => cancelarFotoRef.current?.abort() : baixarFotoMaxima}
                    className="order-2 flex items-center justify-between gap-3 bg-white/10 hover:bg-white/15 border border-[var(--line)] text-[var(--ink)] p-4 rounded-2xl font-bold transition-all active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-white/10 grid place-items-center">✨</div>
                      <div className="text-left">
                        <div className="leading-tight">{fotoMaximaPct ? `Qualidade máxima… ${fotoMaximaPct}% (tocar pra cancelar)` : 'Baixar foto em qualidade máxima'}</div>
                        <div className="text-xs text-[var(--muted)] font-normal">Limpa e amplia no seu aparelho • pode demorar um pouco</div>
                      </div>
                    </div>
                    <Download className="w-4 h-4" />
                  </button>)}
    </>
  );
}
