import React, { useEffect, useRef, useState } from 'react';
import { X, Heart, Share2, ExternalLink, ChevronUp, ChevronDown, Volume2, Trash2 } from 'lucide-react'; import { PlayerFotos } from './PlayerFotos';
import type { RegistroBiblioteca } from '../biblioteca-gaveta-sem-fundo/biblioteca'; const PRE_CARREGAR = 5; // próximos 5 players preparados em segundo plano

/**
 * URL de incorporação oficial da plataforma, quando existe.
 * Retorna null quando a plataforma não oferece embed para esse link
 * (ex.: link curto do TikTok sem o id do vídeo) — aí tentamos o arquivo
 * direto já conhecido e, se falhar, mostramos o caminho honesto.
 */
export function urlIncorporada(item: RegistroBiblioteca): string | null {
  try {
    const u = new URL(item.url);
    const host = u.hostname.replace(/^(www|m)\./, '');
    if (host === 'youtube.com' || host === 'youtu.be' || host.endsWith('.youtube.com')) {
      let id = u.searchParams.get('v') || '';
      if (!id) {
        const m = u.pathname.match(/\/(?:shorts|embed|live|v)\/([\w-]{6,})/) ||
          (host === 'youtu.be' ? u.pathname.match(/^\/([\w-]{6,})/) : null);
        id = m ? m[1] : '';
      }
      return id ? `https://www.youtube.com/embed/${id}?autoplay=1&muted=1&mute=1&playsinline=1&enablejsapi=1&rel=0` : null;
    }
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      const m = u.pathname.match(/\/video\/(\d+)/);
      return m ? `https://www.tiktok.com/embed/v2/${m[1]}` : null;
    }
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
      const m = u.pathname.match(/\/(reel|reels|p|tv)\/([\w-]+)/);
      if (!m) return null;
      const tipo = m[1] === 'reels' ? 'reel' : m[1];
      return `https://www.instagram.com/${tipo}/${m[2]}/embed`;
    }
    if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.watch') {
      return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(item.url)}&show_text=false&autoplay=true`;
    }
    if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) {
      const m = u.pathname.match(/\/(\d+)/);
      return m ? `https://player.vimeo.com/video/${m[1]}?autoplay=1&muted=1` : null;
    }
    return null;
  } catch {
    return null;
  }
}

interface Props {
  itens: RegistroBiblioteca[];
  indiceInicial?: number;
  ehFavorito: (url: string) => boolean;
  alternarFavorito: (item: RegistroBiblioteca) => void;
  fechar: () => void; remover?: (item: RegistroBiblioteca) => void;
}

export function ModoAssistir({ itens: itensIniciais, indiceInicial = 0, ehFavorito, alternarFavorito, fechar, remover }: Props) { const [itens, setItens] = useState(itensIniciais); const [confirmarRemover, setConfirmarRemover] = useState(false); const [fim, setFim] = useState(false);
  const [indice, setIndice] = useState(() =>
    Math.min(Math.max(indiceInicial, 0), Math.max(itens.length - 1, 0))
  );
  const [falhou, setFalhou] = useState(false); const [semSom, setSemSom] = useState(true); const [resolvidos, setResolvidos] = useState<Record<string, string>>({}); const [tentouResolve, setTentouResolve] = useState<Record<string, boolean>>({}); const resolvendoRef = useRef(new Set<string>());
  const [carregando, setCarregando] = useState(true);
  const [deslize, setDeslize] = useState(0);
  const toqueY = useRef<number | null>(null); const playersRef = useRef(new Map<string, HTMLIFrameElement | HTMLVideoElement>());
  const item = itens[indice]; const janela = itens.slice(indice, indice + 1 + PRE_CARREGAR);   useEffect(() => { playersRef.current.forEach((el, id) => { const atual = !!item && id === item.id; if (el instanceof HTMLVideoElement) { el.muted = !atual; if (atual) { el.volume = 1; el.play().then(() => setSemSom(false)).catch(() => { el.muted = true; el.play().catch(() => {}); setSemSom(true); }); } else { el.pause(); } } else { (atual ? ['setVolume', 'unMute', 'playVideo'] : ['pauseVideo', 'mute']).forEach((func) => el.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: func === 'setVolume' ? [100] : [] }), '*'));  } }); }, [indice, item]);

  const ir = (novo: number) => {
    if (novo < 0 || novo >= itens.length) return;
    setIndice(novo);
  };

  useEffect(() => {
    setFalhou(false);
    setCarregando(!playersRef.current.has(itens[indice]?.id));
    setDeslize(0);
  }, [indice]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar();
      if (e.key === 'ArrowDown' || e.key === 'PageDown') ir(indice + 1);
      if (e.key === 'ArrowUp' || e.key === 'PageUp') ir(indice - 1);
    };
    window.addEventListener('keydown', tecla);
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = overflowAnterior;
    };
  });

  if (fim) return (<div role="dialog" aria-label="Fim" style={{ position: 'fixed', inset: 0, zIndex: 90, background: '#000', color: '#fff', display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center', justifyContent: 'center' }}><p>Você chegou ao fim.</p><button type="button" onClick={fechar} style={{ padding: '10px 22px', borderRadius: 999, background: 'rgba(255,255,255,.14)', color: '#fff', border: '1px solid rgba(255,255,255,.3)', fontWeight: 700, cursor: 'pointer' }}>Fechar</button></div>); if (!item) return null;
  const embed = urlIncorporada(item);
  const arquivoDireto = !embed && item.downloadUrl ? item.downloadUrl : null;
  const favorito = ehFavorito(item.url);

  useEffect(() => { let vivo = true; (async () => { for (const registro of itens.slice(indice, indice + 1 + PRE_CARREGAR)) { if (!vivo) break; if (registro.format === 'album' || registro.platform === 'youtube' || resolvidos[registro.id] || resolvendoRef.current.has(registro.id)) continue; resolvendoRef.current.add(registro.id); let ok = false; for (let tentativa = 0; tentativa < 2 && !ok; tentativa++) { try { const r = await fetch('/api/resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: registro.url, mode: 'auto' }), signal: AbortSignal.timeout(8000) }); const d = await r.json(); const m = d?.media; const alvo = m?.streamUrl || m?.proxyVideoUrl || m?.directVideoUrl; if (alvo) { setResolvidos((prev) => ({ ...prev, [registro.id]: alvo })); setFalhou(false); ok = true; } } catch { /* tenta de novo uma vez */ } } setTentouResolve((prev) => ({ ...prev, [registro.id]: true })); } })(); return () => { vivo = false; }; }, [indice]); const ativarSom = () => { const el = playersRef.current.get(item.id); if (el instanceof HTMLVideoElement) { el.muted = false; el.volume = 1; el.play().then(() => setSemSom(false)).catch(() => { el.muted = true; el.play().catch(() => {}); setSemSom(true); }); } else if (el) { ['setVolume', 'unMute', 'playVideo'].forEach((func) => el.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: func === 'setVolume' ? [100] : [] }), '*')); setSemSom(false); } }; const removerAtual = () => { if (!item) return; remover?.(item); const restantes = itens.filter((r) => r.id !== item.id); setConfirmarRemover(false); if (!restantes.length) { setItens([]); setFim(true); return; } setItens(restantes); setIndice(Math.min(indice, restantes.length - 1)); }; const compartilhar = async () => {
    try {
      if (navigator.share) await navigator.share({ title: item.title, url: item.url });
      else await navigator.clipboard.writeText(item.url);
    } catch {}
  };

  return (
    <div
      className="modo-assistir"
      role="dialog"
      aria-label="Assistir"
      onTouchStart={(e) => { toqueY.current = e.touches[0].clientY; if (semSom) ativarSom(); }}
      onTouchMove={(e) => {
        if (toqueY.current != null) setDeslize(e.touches[0].clientY - toqueY.current);
      }}
      onTouchEnd={() => {
        if (deslize < -60) ir(indice + 1);
        else if (deslize > 60) ir(indice - 1);
        toqueY.current = null;
        setDeslize(0);
      }}
      onWheel={(e) => {
        if (Math.abs(e.deltaY) < 40) return;
        ir(indice + (e.deltaY > 0 ? 1 : -1));
      }}
    >
      <div
        className="modo-assistir-palco"
        style={{ transform: `translateY(${Math.max(-120, Math.min(120, deslize))}px)` }}
      >
        {carregando && !falhou && (embed || resolvidos[item.id]) && (
          <div className="modo-assistir-carregando" aria-label="Carregando">Carregando…</div>
        )}
        {item.format === 'album' && <PlayerFotos key={item.id} item={item} favorito={favorito} alternarFavorito={alternarFavorito} fechar={fechar} remover={removerAtual} />} {janela.map((registro, pos) => { const resolvidoJ = resolvidos[registro.id]; const aguardandoResolve = !resolvidoJ && !tentouResolve[registro.id] && registro.platform !== 'youtube'; const embedJ = resolvidoJ || aguardandoResolve ? null : urlIncorporada(registro); const arquivoJ = resolvidoJ || (!embedJ && !aguardandoResolve && registro.downloadUrl ? registro.downloadUrl : null); const atual = pos === 0; return (<div key={registro.id} style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center', visibility: atual ? 'visible' : 'hidden', pointerEvents: atual ? 'auto' : 'none' }} aria-hidden={!atual}>{embedJ && !(atual && falhou) ? (
          <iframe
            ref={(el) => { if (el) playersRef.current.set(registro.id, el); else playersRef.current.delete(registro.id); }}
            src={embedJ}
            title={registro.title}
            className="modo-assistir-player"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            onLoad={(e) => { if (atual) setCarregando(false); else e.currentTarget.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), '*'); }}
            onError={() => { if (atual) { setFalhou(true); setCarregando(false); } }}
          />
        ) : arquivoJ && !(atual && falhou) ? (
          <video
            ref={(el) => { if (el) playersRef.current.set(registro.id, el); else playersRef.current.delete(registro.id); }}
            src={arquivoJ}
            className="modo-assistir-player"
            autoPlay={atual && registro.format !== 'album'} muted={!atual || registro.format === 'album'} preload="auto"
            controls
            playsInline
            loop
            onCanPlay={() => { if (atual) setCarregando(false); }}
            onError={() => { if (atual) { setFalhou(true); setCarregando(false); } }}
          />
        ) : (
          <div className="modo-assistir-fallback">
            {registro.thumbnail && <img src={registro.thumbnail} alt="" />}
            <p>{aguardandoResolve ? 'Carregando…' : 'Não foi possível reproduzir este conteúdo aqui.'}</p>
            <a hidden={aguardandoResolve} href={registro.url} target="_blank" rel="noopener noreferrer">
              Abrir na plataforma original ↗
            </a>
          </div>
        )} </div>); })}
      </div>

      <header className="modo-assistir-topo">
        <button type="button" onClick={fechar} aria-label="Fechar" className="modo-assistir-btn">
          <X className="w-5 h-5" />
        </button>
        <span className="modo-assistir-posicao">{indice + 1} de {itens.length}</span>
        <span className="modo-assistir-plataforma">{item.platformLabel} · {item.format === 'album' ? `Álbum · ${item.fotos?.length ?? 0} fotos` : item.format === 'audio' ? 'Áudio' : 'Vídeo'}</span>
      </header>

      <div className="modo-assistir-lateral">
        <button
          type="button"
          onClick={() => alternarFavorito(item)}
          aria-label={favorito ? 'Remover dos favoritos' : 'Favoritar'}
          aria-pressed={favorito}
          className="modo-assistir-btn"
        >
          <Heart className={`w-6 h-6 ${favorito ? 'fill-[#ff4d6d] text-[#ff4d6d]' : ''}`} />
        </button>
        {semSom && <button type="button" onClick={ativarSom} aria-label="Ativar som" className="modo-assistir-btn" style={{ width: 'auto', padding: '0 14px', gap: 6, display: 'flex', alignItems: 'center', fontWeight: 700 }}><Volume2 className="w-6 h-6" /> Som</button>} <button type="button" onClick={compartilhar} aria-label="Compartilhar link" className="modo-assistir-btn">
          <Share2 className="w-6 h-6" />
        </button>
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Abrir conteúdo original"
          className="modo-assistir-btn"
        >
          <ExternalLink className="w-6 h-6" />
        </a>
        <button type="button" onClick={() => ir(indice - 1)} aria-label="Anterior" className="modo-assistir-btn" disabled={indice === 0}>
          <ChevronUp className="w-6 h-6" />
        </button>
        <button type="button" aria-label="Remover do histórico" onClick={() => setConfirmarRemover(true)} className="modo-assistir-btn"><Trash2 className="w-6 h-6" /></button> <button type="button" onClick={() => ir(indice + 1)} aria-label="Próximo" className="modo-assistir-btn" disabled={indice >= itens.length - 1}>
          <ChevronDown className="w-6 h-6" />
        </button>
      </div>

      {confirmarRemover && (<div role="alertdialog" aria-label="Remover do histórico" style={{ position: 'fixed', inset: 0, zIndex: 95, background: 'rgba(0,0,0,.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}><div style={{ background: '#17131f', color: '#fff', border: '1px solid rgba(255,255,255,.18)', borderRadius: 20, padding: 20, maxWidth: 340, width: '100%', textAlign: 'center' }}><strong>Remover do histórico?</strong><p style={{ opacity: .85, margin: '10px 0 18px' }}>Só o registro sai. O arquivo baixado fica.</p><div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}><button type="button" onClick={() => setConfirmarRemover(false)} style={{ padding: '10px 18px', borderRadius: 999, background: 'rgba(255,255,255,.12)', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>Cancelar</button><button type="button" onClick={removerAtual} style={{ padding: '10px 18px', borderRadius: 999, background: '#e11d48', color: '#fff', border: 'none', fontWeight: 800, cursor: 'pointer' }}>Remover</button></div></div></div>)} <footer className="modo-assistir-rodape">
        <strong>{item.title}</strong>
        <span>
          {item.platformLabel} • {new Date(item.timestamp).toLocaleDateString('pt-BR')}
        </span>
      </footer>
    </div>
  );
}
