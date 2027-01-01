export function AvisoYouTube(props: any) {
  const { mostrarAvisoYouTube, nomeUrso, setMostrarAvisoYouTube, inputRef } = props;
  const NOME_URSO = nomeUrso;
  return (
    <>
        {/* AVISO DO URSO: YOUTUBE DESATIVADO */}
        {mostrarAvisoYouTube && (
          <div className="yt-aviso mt-5 animate-entrance" role="status" aria-live="polite">
            <img src="/icons/bear.svg" alt={`${NOME_URSO}, urso mascote do DownHub`} className="yt-aviso-urso" />
            <div className="flex-1">
              <p className="font-bold text-[var(--ink)] text-sm leading-snug">
                Oi, sou eu, o urso do DownHub! 🐻
              </p>
              <p className="text-sm text-[var(--muted)] leading-relaxed mt-1">
                O <b className="text-[var(--ink)]">YouTube tá indisponível no momento</b> —
                o antibot dele barra nossos downloads de forma intermitente, sem culpa do seu link.
                Se tentar mesmo assim, pode cair só no <b className="text-[var(--ink)]">player e na capa</b>.
                <b className="text-[var(--ink)]"> TikTok</b> e <b className="text-[var(--ink)]">Instagram</b> eu baixo pra você. 💚
              </p>
              <div className="flex gap-2 mt-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setMostrarAvisoYouTube(false);
                    inputRef.current?.focus();
                  }}
                  className="text-xs font-bold px-3 py-2 rounded-xl bg-[var(--lilac)] text-[#14301f] cursor-pointer"
                >
                  Entendi 🐻
                </button>
                <button
                  type="button"
                  onClick={() => setMostrarAvisoYouTube(false)}
                  className="text-xs px-3 py-2 rounded-xl bg-white/10 text-[var(--ink)] cursor-pointer"
                >
                  Fechar aviso
                </button>
              </div>
            </div>
          </div>
        )}
    </>
  );
}
