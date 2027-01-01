      import type { Dispatch, RefObject, SetStateAction } from 'react';
import { ArrowRight, ChevronDown, ListVideo, Menu, Moon, Smartphone, Sparkles, Sun, X } from 'lucide-react';
import type { HistoryItem } from '../download-pega-tudo/tipos';

type Props = {
  menuAberto: boolean; setMenuAberto: Dispatch<SetStateAction<boolean>>; menuRef: RefObject<HTMLDivElement | null>;
  alternarTema: () => void; tema: string; melhoriaAutomatica: boolean; alternarMelhoriaAutomatica: () => void;
  formato: 'mp4' | 'mp3'; handleFormatoChange: (f: 'mp4' | 'mp3') => void; redeDetectada: string;
  setMostrarAvisoYouTube: Dispatch<SetStateAction<boolean>>; dispararHumor: (...args: any[]) => void;
  setLoteAberto: Dispatch<SetStateAction<boolean>>; loteSecaoRef: RefObject<HTMLElement | null>;
  arquivoLocalMelhorarRef: RefObject<HTMLInputElement | null>; melhorarArquivoLocal: (f: File) => void;
  instalarApp: () => void; setHistoryOpen: Dispatch<SetStateAction<boolean>>; history: HistoryItem[];
  nomeUrso: string; youtubeAvisoUrso: string;
};

export function CabecalhoSite({ menuAberto, setMenuAberto, menuRef, alternarTema, tema, melhoriaAutomatica, alternarMelhoriaAutomatica, formato, handleFormatoChange, redeDetectada, setMostrarAvisoYouTube, dispararHumor, setLoteAberto, loteSecaoRef, arquivoLocalMelhorarRef, melhorarArquivoLocal, instalarApp, setHistoryOpen, history, nomeUrso, youtubeAvisoUrso }: Props) {
  const NOME_URSO = nomeUrso;
  const YOUTUBE_AVISO_URSO = youtubeAvisoUrso;
  return (
    <header className="w-full max-w-[620px] mx-auto pt-6 px-5 flex justify-between items-center z-10">
        <div className="font-extrabold text-[1.2rem] tracking-tight flex items-center gap-2">
          <span>DownHub</span>
          <span className="text-[var(--peach)]">.</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--glass)] border border-[var(--line)] text-[var(--muted)] font-medium">
            Fast Multimedia
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* MENU HAMBÚRGUER — agrupa tema, formato, plataformas, lote e instalar app.
              A home fica só com logo, Histórico, hambúrguer, urso, título e campo de baixar. */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuAberto((v) => !v)}
              className="flex items-center gap-1.5 bg-[var(--glass)] border border-[var(--line)] text-[var(--ink)] text-sm px-3 py-1.5 rounded-full cursor-pointer backdrop-blur-md hover:bg-white/10 transition-colors"
              aria-label={menuAberto ? 'Fechar menu' : 'Abrir menu'}
              aria-expanded={menuAberto}
              title="Menu"
            >
              {menuAberto ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            {menuAberto && (
              <div className="menu-painel" role="menu" aria-label="Menu do DownHub">
                <div className="flex items-center justify-between px-1 pb-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Menu</span>
                  <button
                    type="button"
                    onClick={() => setMenuAberto(false)}
                    className="mini-btn"
                    aria-label="Fechar menu"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* TEMA CLARO/ESCURO */}
                <button
                  type="button"
                  onClick={() => {
                    alternarTema();
                    setMenuAberto(false);
                  }}
                  className="menu-linha"
                >
                  {tema === 'escuro' ? <Sun className="w-4 h-4 text-[var(--peach)]" /> : <Moon className="w-4 h-4 text-[var(--peach)]" />}
                  <span className="flex-1 text-left">{tema === 'escuro' ? 'Modo claro' : 'Modo escuro'}</span>
                  <span className="text-xs text-[var(--muted)]">{tema === 'escuro' ? 'Escuro agora' : 'Claro agora'}</span>
                </button>

                {/* MELHORIA AUTOMÁTICA: liga/desliga a melhoria de vídeo.
                    O áudio é sempre o melhor, ligado ou desligado. */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={melhoriaAutomatica}
                  onClick={alternarMelhoriaAutomatica}
                  className="menu-linha"
                >
                  <Sparkles className="w-4 h-4 text-[var(--peach)]" />
                  <span className="flex-1 text-left">
                    Melhoria automática
                    <span className="block text-xs font-normal text-[var(--muted)]">
                      {melhoriaAutomatica ? 'Melhora o vídeo ao baixar' : 'Baixa o original, sem melhorar'}
                      {' • áudio sempre o melhor'}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`relative flex-none w-11 h-6 rounded-full transition-colors ${melhoriaAutomatica ? 'bg-[var(--lilac)]' : 'bg-white/15'}`}
                  >
                    <span
                      className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${melhoriaAutomatica ? 'left-[22px]' : 'left-0.5'}`}
                    />
                  </span>
                </button>

                {/* FORMATO: VÍDEO / ÁUDIO */}
                <div className="menu-secao">
                  <span className="menu-rotulo">Baixar como</span>
                  <div className="seg-box w-full" role="group" aria-label="Formato de saída">
                    <button
                      type="button"
                      data-fmt="mp4"
                      aria-pressed={formato === 'mp4'}
                      onClick={() => {
                        handleFormatoChange('mp4');
                        setMenuAberto(false);
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5"
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>Vídeo</span>
                    </button>
                    <button
                      type="button"
                      data-fmt="mp3"
                      aria-pressed={formato === 'mp3'}
                      onClick={() => {
                        handleFormatoChange('mp3');
                        setMenuAberto(false);
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5"
                    >
                      <Music className="w-3.5 h-3.5" />
                      <span>Áudio</span>
                    </button>
                  </div>
                  <div className="text-xs text-[var(--muted)] mt-2 flex items-center gap-1.5">
                    {redeDetectada ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-[var(--ok)] animate-pulse" />
                        <span><b className="text-[var(--ok)] font-semibold">{redeDetectada}</b> reconhecido</span>
                      </>
                    ) : (
                      <span>Compatível com TikTok e Instagram</span>
                    )}
                  </div>
                </div>

                {/* PLATAFORMAS */}
                <div className="menu-secao">
                  <span className="menu-rotulo">Plataformas</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-[var(--lilac)] text-[#14301f]">TikTok ✓</span>
                    <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-[var(--lilac)] text-[#14301f]">Instagram ✓</span>
                    <button
                      type="button"
                      onClick={() => {
                        setMostrarAvisoYouTube(true);
                        dispararHumor('triste', YOUTUBE_AVISO_URSO, 12000);
                        setMenuAberto(false);
                      }}
                      className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white/5 border border-[var(--line)] text-[var(--muted)] cursor-pointer"
                      title={`YouTube indisponível no momento — toque para ver o aviso do ${NOME_URSO}`}
                    >
                      YouTube — indisponível 🐻
                    </button>
                  </div>
                </div>

                {/* DOWNLOAD EM LOTE */}
                <button
                  type="button"
                  onClick={() => {
                    setLoteAberto(true);
                    setMenuAberto(false);
                    setTimeout(() => loteSecaoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
                  }}
                  className="menu-linha"
                >
                  <ListVideo className="w-4 h-4 text-[var(--lilac)]" />
                  <span className="flex-1 text-left">Baixar vários links de uma vez</span>
                  <ChevronDown className="w-4 h-4 text-[var(--muted)]" />
                </button>

                {/* MELHORAR VÍDEO DO APARELHO (NÚCLEO DE RESTAURAÇÃO) */}
                <button
                  type="button"
                  onClick={() => {
                    setMenuAberto(false);
                    arquivoLocalMelhorarRef.current?.click();
                  }}
                  className="menu-linha"
                >
                  <Sparkles className="w-4 h-4 text-[var(--peach)]" />
                  <span className="flex-1 text-left">Melhorar / desborrar vídeo do aparelho</span>
                  <ArrowRight className="w-4 h-4 text-[var(--muted)]" />
                </button>
                <input
                  ref={arquivoLocalMelhorarRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) melhorarArquivoLocal(f);
                  }}
                />

                {/* INSTALAR O APP */}
                <div className="menu-secao">
                  <div className="flex items-center gap-3">
                    <img src="/icons/bear.svg" alt={`${NOME_URSO}, urso mascote do DownHub`} className="w-12 h-12 flex-none rounded-2xl" />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm text-[var(--ink)] leading-snug">Leve o DownHub com você 🐻</p>
                      <p className="text-xs text-[var(--muted)] leading-relaxed mt-0.5">
                        Instale como aplicativo — abre direto, sem barra do navegador.
                        O APK Android está a caminho: veja o passo a passo em{' '}
                        <a
                          href="https://github.com/Luis-1A/DownHub/blob/main/docs/apk-android.md"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline text-[var(--lilac)]"
                        >
                          docs/apk-android.md
                        </a>
                        .
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      instalarApp();
                      setMenuAberto(false);
                    }}
                    className="mt-3 w-full py-2.5 rounded-2xl bg-[var(--lilac)] text-[#14301f] text-sm font-bold cursor-pointer hover:bg-[#c3e8ae] flex items-center justify-center gap-1.5"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Instalar app</span>
                  </button>
                </div>
              </div>
            )}
          </div>
          <button
            onClick={() => {
              setMenuAberto(false);
              setHistoryOpen(true);
            dispararHumor('atento', 'Vamos ver o que você já baixou…', 3000);
          }}
          className="flex items-center gap-2 bg-[var(--glass)] border border-[var(--line)] text-[var(--ink)] text-sm px-3.5 py-1.5 rounded-full cursor-pointer backdrop-blur-md hover:bg-white/10 transition-colors"
          aria-label="Abrir histórico"
        >
          <span>Histórico</span>
          <b className="bg-[var(--lilac)] text-[#14301f] rounded-full min-w-[20px] h-5 grid place-items-center text-xs px-1.5 font-bold">
            {history.length}
          </b>
          </button>
        </div>
      </header>
  );
}

