      import React from 'react';
import { Download, Play, Star, Trash2, X } from 'lucide-react';

export function HistoricoDrawer(props: any) {
  const { historyOpen, abaDrawer, favoritos, history, setHistoryOpen, dispararHumor, setAbaDrawer, limparHistoricoTotal, erroBiblioteca, buscaBiblioteca, setBuscaBiblioteca, setLimiteLista, filtroPlataforma, setFiltroPlataforma, plataformasBiblioteca, filtroData, setFiltroData, itensBiblioteca, setAssistindo, alternarFavorito, ehFavorito, setUrl, handleUrlChange, processarLink, removerDoHistorico, limiteLista } = props;
  return (
    <aside className={`painel-drawer ${historyOpen ? 'aberto' : ''}`} aria-label="Histórico de downloads">
        <header className="flex justify-between items-center mb-4 pb-2 border-b border-[var(--line)]">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-lg">{abaDrawer === 'favoritos' ? 'Favoritos' : 'Histórico de Downloads'}</h3>
            <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--lilac)] text-[#14301f] font-bold">
              {abaDrawer === 'favoritos' ? favoritos.length : history.length}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setHistoryOpen(false);
              dispararHumor('normal');
            }}
            className="mini-btn text-xs text-[var(--muted)] hover:text-white"
          >
            Fechar
          </button>
        </header>

        {/* Abas Histórico / Favoritos */}
        <div className="flex gap-2 mb-4" role="tablist" aria-label="Abas do painel">
          <button
            type="button"
            role="tab"
            aria-selected={abaDrawer === 'historico'}
            onClick={() => setAbaDrawer('historico')}
            className={`flex-1 py-2 rounded-xl text-sm font-bold cursor-pointer ${abaDrawer === 'historico' ? 'bg-[var(--lilac)] text-[#14301f]' : 'bg-white/5 text-[var(--ink)] border border-[var(--line)]'}`}
          >
            Histórico
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={abaDrawer === 'favoritos'}
            onClick={() => setAbaDrawer('favoritos')}
            className={`flex-1 py-2 rounded-xl text-sm font-bold cursor-pointer ${abaDrawer === 'favoritos' ? 'bg-[var(--lilac)] text-[#14301f]' : 'bg-white/5 text-[var(--ink)] border border-[var(--line)]'}`}
          >
            Favoritos ⭐
          </button>
        </div>

        {/* Limpar histórico local */}
        <div className="flex items-center justify-between mb-4 px-1">
          <span className="text-xs text-[var(--muted)]">
            Histórico e favoritos ficam só neste aparelho.
          </span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={limparHistoricoTotal}
              className="text-xs text-[var(--bad)] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar Histórico</span>
            </button>
          )}
        </div>

        {erroBiblioteca && (
          <p className="text-xs text-[var(--bad)] mb-3 px-1" role="alert">{erroBiblioteca}</p>
        )}

        {/* Ver nomes: busca e filtros da biblioteca */}
        <div className="space-y-2 mb-3">
          <input
            type="search"
            value={buscaBiblioteca}
            onChange={(e) => { setBuscaBiblioteca(e.target.value); setLimiteLista(60); }}
            placeholder="Pesquisar na biblioteca…"
            aria-label="Pesquisar na biblioteca"
            className="biblioteca-busca"
          />
          <div className="flex gap-2">
            <select
              value={filtroPlataforma}
              onChange={(e) => { setFiltroPlataforma(e.target.value); setLimiteLista(60); }}
              aria-label="Filtrar por plataforma"
              className="biblioteca-filtro flex-1"
            >
              <option value="">Todas as plataformas</option>
              {plataformasBiblioteca.map((plat) => (
                <option key={plat} value={plat}>{plat}</option>
              ))}
            </select>
            <input
              type="date"
              value={filtroData}
              onChange={(e) => { setFiltroData(e.target.value); setLimiteLista(60); }}
              aria-label="Filtrar por data"
              className="biblioteca-filtro flex-1"
            />
          </div>
          <button
            type="button"
            disabled={itensBiblioteca.length === 0}
            onClick={() => setAssistindo({ itens: itensBiblioteca, indice: 0 })}
            className="w-full py-3 rounded-2xl bg-[var(--lilac)] text-[#14301f] font-bold cursor-pointer disabled:opacity-40"
          >
            ▶ {abaDrawer === 'favoritos' ? 'Assistir favoritos' : 'Assistir tudo'}
            {itensBiblioteca.length > 0 ? ` (${itensBiblioteca.length})` : ''}
          </button>
        </div>

        {/* List of items (Ver nomes, carregamento progressivo) */}
        <div className="space-y-2">
          {itensBiblioteca.length === 0 ? (
            <p className="text-sm text-[var(--muted)] py-8 text-center">
              {(abaDrawer === 'favoritos' ? favoritos.length : history.length) === 0
                ? (abaDrawer === 'favoritos'
                  ? 'Nada favoritado ainda. Toque na estrela ⭐ de um vídeo para guardá-lo aqui.'
                  : 'Seus downloads e links analisados aparecerão aqui.')
                : 'Nada encontrado com essa busca/filtro.'}
            </p>
          ) : (
            itensBiblioteca.slice(0, limiteLista).map((item) => (
              <div
                key={`${item.url}-${item.timestamp}`}
                className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/5 border border-[var(--line)]"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--muted)] mb-0.5">
                    <span className="font-semibold text-[var(--lilac)]">{item.platformLabel}</span>
                    <span>•</span>
                    <span>{new Date(item.timestamp).toLocaleDateString('pt-BR')}</span>
                  </div>
                  <div className="text-sm font-medium truncate text-[var(--ink)]">
                    {item.title}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-none">
                  <button
                    type="button"
                    onClick={() => alternarFavorito(item)}
                    className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[var(--ink)]"
                    title={ehFavorito(item.url) ? 'Remover dos favoritos' : 'Favoritar'}
                    aria-label="Favoritar"
                  >
                    <Star className={`w-4 h-4 ${ehFavorito(item.url) ? 'fill-[var(--peach)] text-[var(--peach)]' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssistindo({ itens: itensBiblioteca, indice: itensBiblioteca.indexOf(item) })}
                    className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[var(--ink)]"
                    title="Assistir"
                    aria-label="Assistir"
                  >
                    <Play className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUrl(item.url);
                      setHistoryOpen(false);
                      handleUrlChange(item.url);
                      processarLink(item.url);
                    }}
                    className="text-xs px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[var(--ink)]"
                  >
                    Usar de novo
                  </button>

                  <a
                    href={item.downloadUrl}
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-xl bg-[var(--lilac)] text-[#14301f] hover:bg-[#c3e8ae]"
                    title="Baixar novamente"
                  >
                    <Download className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => removerDoHistorico(item)}
                    className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[var(--bad)]"
                    title="Remover do histórico"
                    aria-label="Remover do histórico"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
          {itensBiblioteca.length > limiteLista && (
            <button
              type="button"
              onClick={() => setLimiteLista((v) => v + 60)}
              className="w-full py-2.5 rounded-2xl bg-white/5 border border-[var(--line)] text-sm font-bold cursor-pointer"
            >
              Mostrar mais ({itensBiblioteca.length - limiteLista} restantes)
            </button>
          )}
        </div>
      </aside>
  );
}

