import React, { useEffect, useRef, useState } from 'react';
import { X, Heart, Share2, ExternalLink, ChevronUp, ChevronDown } from 'lucide-react';
import type { RegistroBiblioteca } from '../lib/biblioteca';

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
      return id ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0` : null;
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
      return m ? `https://player.vimeo.com/video/${m[1]}?autoplay=1` : null;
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
  fechar: () => void;
}

export function ModoAssistir({ itens, indiceInicial = 0, ehFavorito, alternarFavorito, fechar }: Props) {
  const [indice, setIndice] = useState(() =>
    Math.min(Math.max(indiceInicial, 0), Math.max(itens.length - 1, 0))
  );
  const [falhou, setFalhou] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [deslize, setDeslize] = useState(0);
  const toqueY = useRef<number | null>(null);
  const item = itens[indice];   useEffect(() => { const prox = itens[indice + 1]; if (!prox) return; const alvo = urlIncorporada(prox) || prox.downloadUrl; if (!alvo) return; const l = document.createElement('link'); l.rel = 'prefetch'; l.href = alvo; document.head.appendChild(l); return () => { l.remove(); }; }, [indice, itens]);

  const ir = (novo: number) => {
    if (novo < 0 || novo >= itens.length) return;
    setIndice(novo);
  };

  useEffect(() => {
    setFalhou(false);
    setCarregando(true);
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

  if (!item) return null;
  const embed = urlIncorporada(item);
  const arquivoDireto = !embed && item.downloadUrl ? item.downloadUrl : null;
  const favorito = ehFavorito(item.url);

  const compartilhar = async () => {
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
      onTouchStart={(e) => { toqueY.current = e.touches[0].clientY; }}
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
        {carregando && !falhou && (embed || arquivoDireto) && (
          <div className="modo-assistir-carregando" aria-label="Carregando">Carregando…</div>
        )}
        {embed && !falhou ? (
          <iframe
            key={item.url}
            src={embed}
            title={item.title}
            className="modo-assistir-player"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            onLoad={() => setCarregando(false)}
            onError={() => { setFalhou(true); setCarregando(false); }}
          />
        ) : arquivoDireto && !falhou ? (
          <video
            key={item.url}
            src={arquivoDireto}
            className="modo-assistir-player"
            autoPlay
            controls
            playsInline
            loop
            onCanPlay={() => setCarregando(false)}
            onError={() => { setFalhou(true); setCarregando(false); }}
          />
        ) : (
          <div className="modo-assistir-fallback">
            {item.thumbnail && <img src={item.thumbnail} alt="" />}
            <p>Não foi possível reproduzir este conteúdo aqui.</p>
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              Abrir na plataforma original ↗
            </a>
          </div>
        )}
      </div>

      <header className="modo-assistir-topo">
        <button type="button" onClick={fechar} aria-label="Fechar" className="modo-assistir-btn">
          <X className="w-5 h-5" />
        </button>
        <span className="modo-assistir-posicao">{indice + 1} de {itens.length}</span>
        <span className="modo-assistir-plataforma">{item.platformLabel}</span>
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
        <button type="button" onClick={compartilhar} aria-label="Compartilhar link" className="modo-assistir-btn">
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
        <button type="button" onClick={() => ir(indice + 1)} aria-label="Próximo" className="modo-assistir-btn" disabled={indice >= itens.length - 1}>
          <ChevronDown className="w-6 h-6" />
        </button>
      </div>

      <footer className="modo-assistir-rodape">
        <strong>{item.title}</strong>
        <span>
          {item.platformLabel} • {new Date(item.timestamp).toLocaleDateString('pt-BR')}
        </span>
      </footer>
    </div>
  );
}
