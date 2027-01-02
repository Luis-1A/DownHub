export function MaisOpcoesFoto(props:any){const {media,MusicaFoto,musicaPublicacao,Music,Download,dispararHumor,mostrarAvisoMusicaFoto,SeletorSomFoto,MOSTRAR_CRIAR_VIDEO,audioEnviado,setAudioEnviado,setFonteSom,somVideoFoto,setVideoFotoUrl}=props.deps; return (<>
                  {!media.somenteCapa && (<details className="order-3 rounded-2xl border border-[var(--line)] bg-white/5 px-4 py-3">
                    <summary className="text-sm font-semibold cursor-pointer text-[var(--muted)]">Mais opções</summary>
                    <div className="grid gap-2.5 pt-3">
                  <MusicaFoto deps={{musicaPublicacao,media,Music,Download,dispararHumor,mostrarAvisoMusicaFoto}} />
                  {/* Som do aparelho: seletor de som do vídeo construído.
                      Só com criar-vídeo visível E vídeo de verdade —
                      em Photo Mode/post de fotos ele prometia um vídeo
                      que não existe pra baixar (ressalva de 20/12/2026). */}
                  <SeletorSomFoto mostrar={MOSTRAR_CRIAR_VIDEO} media={media} audioEnviado={audioEnviado} setAudioEnviado={setAudioEnviado} setFonteSom={setFonteSom} setVideoFotoUrl={setVideoFotoUrl} musicaPublicacao={musicaPublicacao} somVideoFoto={somVideoFoto} />

                    </div>
                  </details>)}
</>);}
