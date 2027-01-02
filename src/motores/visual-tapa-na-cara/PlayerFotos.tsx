import React, { useEffect, useRef, useState } from 'react';
import { X, Heart, Trash2, Pause, Play, ChevronLeft, ChevronRight, Volume2, VolumeX, Repeat } from 'lucide-react';
import type { RegistroBiblioteca } from '../biblioteca-gaveta-sem-fundo/biblioteca';

interface Props {
  item: RegistroBiblioteca;
  favorito: boolean;
  alternarFavorito: (item: RegistroBiblioteca) => void;
  fechar: () => void;
  remover: () => void;
}

const btn: React.CSSProperties = { width: 44, height: 44, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,.45)', color: '#fff', border: '1px solid rgba(255,255,255,.25)', backdropFilter: 'blur(6px)', cursor: 'pointer' };
const pad = (n: number) => String(n).padStart(2, '0');

export function PlayerFotos({ item, favorito, alternarFavorito, fechar, remover }: Props) {
  const [fotos, setFotos] = useState<string[]>(() => item.fotos?.length ? item.fotos : item.thumbnail ? [item.thumbnail] : []);
  const [musica, setMusica] = useState<string | undefined>(item.musicaUrl);
  const [indice, setIndice] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [pausaManual, setPausaManual] = useState(false);
  const [segurando, setSegurando] = useState(false);
  const [controles, setControles] = useState(true);
  const [som, setSom] = useState(true);
  const [repetir, setRepetir] = useState(true);
  const [musicaErro, setMusicaErro] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const toque = useRef<{ y: number; t: number } | null>(null);
  const segurarTimer = useRef<number | undefined>(undefined);
  const retomarTimer = useRef<number | undefined>(undefined);
  const total = fotos.length;

  // Álbum antigo sem fotos guardadas, ou música que expirou: busca de novo pelo link original.
  useEffect(() => {
    let vivo = true;
    (async () => {
      if (item.fotos?.length && item.musicaUrl) return;
      setBuscando(true);
      try {
        const r = await fetch('/api/resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: item.url, mode: 'auto' }), signal: AbortSignal.timeout(12000) });
        const d = await r.json();
        const m = d?.media;
        if (!vivo || !m) return;
        const novas = (m.proxyImages?.length ? m.proxyImages : m.images) as string[] | undefined;
        if (novas?.length) { setFotos(novas); setIndice(0); }
        if (m.audioUrl) { setMusica(m.audioUrl); setMusicaErro(false); }
      } catch { /* segue sem música, com aviso honesto */ }
      if (vivo) setBuscando(false);
    })();
    return () => { vivo = false; };
  }, [item.id]);

  // Passa sozinho a cada 2,5s; foto reinicia no fim e a música continua.
  useEffect(() => {
    if (pausado || pausaManual || segurando || confirmar || total < 2) return;
    const id = window.setInterval(() => setIndice((i) => (i + 1) % total), 2500);
    return () => window.clearInterval(id);
  }, [pausado, pausaManual, segurando, confirmar, total]);

  // Pré-carrega só a próxima e a anterior; libera ao sair.
  useEffect(() => {
    if (total < 2) return;
    const imgs = [fotos[(indice + 1) % total], fotos[(indice - 1 + total) % total]].map((src) => { const im = new Image(); im.src = src; return im; });
    return () => imgs.forEach((im) => { im.src = ''; });
  }, [indice, fotos, total]);

  useEffect(() => () => { window.clearTimeout(segurarTimer.current); window.clearTimeout(retomarTimer.current); }, []);

  const manual = (novo: number) => {
    if (!total) return;
    setIndice(((novo % total) + total) % total);
    setPausaManual(true);
    window.clearTimeout(retomarTimer.current);
    retomarTimer.current = window.setTimeout(() => setPausaManual(false), 4000);
  };

  const alternarSom = () => {
    const novo = !som;
    setSom(novo);
    const a = audioRef.current;
    if (a) { a.muted = !novo; if (novo) { a.volume = 1; a.play().catch(() => setMusicaErro(true)); } }
  };

  return (
    <div role="dialog" aria-label="Álbum de fotos" style={{ position: 'fixed', inset: 0, zIndex: 200, background: '#000', color: '#fff', overflow: 'hidden', touchAction: 'none', userSelect: 'none' }}
      onPointerDown={(e) => { toque.current = { y: e.clientY, t: Date.now() }; segurarTimer.current = window.setTimeout(() => setSegurando(true), 450); }}
      onPointerUp={(e) => {
        window.clearTimeout(segurarTimer.current);
        const inicio = toque.current; toque.current = null;
        if (segurando) { setSegurando(false); return; }
        if (!inicio) return;
        const dy = e.clientY - inicio.y;
        if (dy < -50) manual(indice + 1);
        else if (dy > 50) manual(indice - 1);
        else if (Date.now() - inicio.t < 350) setControles((c) => !c);
      }}
      onPointerCancel={() => { window.clearTimeout(segurarTimer.current); setSegurando(false); toque.current = null; }}>
      <style>{`@keyframes dh-foto { from { opacity: .25; transform: scale(1.015); } to { opacity: 1; transform: scale(1); } }`}</style>
      {total > 0 ? (
        <img key={`${indice}-${fotos[indice]}`} src={fotos[indice]} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', animation: 'dh-foto 400ms ease both' }} />
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
          {item.thumbnail && <img src={item.thumbnail} alt="" style={{ maxWidth: '80%', maxHeight: '60%', borderRadius: 16 }} />}
          <p>{buscando ? 'Carregando…' : 'Não foi possível carregar as fotos deste álbum aqui.'}</p>
          <a href={item.url} target="_blank" rel="noopener noreferrer" style={{ color: '#c4b5fd', fontWeight: 700 }}>Abrir na plataforma original ↗</a>
        </div>
      )}
      {musica && !musicaErro && (
        <audio ref={audioRef} src={musica} autoPlay loop={repetir} muted={!som} preload="auto" onError={() => setMusicaErro(true)} onCanPlay={(e) => { if (som) e.currentTarget.play().catch(() => {}); }} />
      )}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: 'calc(env(safe-area-inset-top, 0px) + 12px) 12px 12px', display: 'flex', alignItems: 'center', gap: 10, opacity: controles ? 1 : 0, pointerEvents: controles ? 'auto' : 'none', transition: 'opacity 300ms', background: 'linear-gradient(rgba(0,0,0,.55), transparent)' }}>
        <button type="button" aria-label="Fechar" style={btn} onClick={(e) => { e.stopPropagation(); fechar(); }} onPointerDown={(e) => e.stopPropagation()}><X className="w-5 h-5" /></button>
        <span aria-label="Foto atual" style={{ fontWeight: 800, letterSpacing: 1 }}>{total ? `${pad(indice + 1)}/${pad(total)}` : '00/00'}</span>
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: .9 }}>{item.title}</span>
        <button type="button" aria-label={favorito ? 'Remover dos favoritos' : 'Favoritar álbum'} aria-pressed={favorito} style={btn} onClick={() => alternarFavorito(item)} onPointerDown={(e) => e.stopPropagation()}><Heart className={`w-6 h-6 ${favorito ? 'fill-[#ff4d6d] text-[#ff4d6d]' : ''}`} /></button>
        <button type="button" aria-label="Remover do histórico" style={btn} onClick={() => setConfirmar(true)} onPointerDown={(e) => e.stopPropagation()}><Trash2 className="w-5 h-5" /></button>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '28px 12px calc(env(safe-area-inset-bottom, 0px) + 14px)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: controles ? 1 : 0, pointerEvents: controles ? 'auto' : 'none', transition: 'opacity 300ms', background: 'linear-gradient(transparent, rgba(0,0,0,.6))' }}>
        <button type="button" aria-label="Foto anterior" style={btn} onClick={() => manual(indice - 1)} onPointerDown={(e) => e.stopPropagation()}><ChevronLeft className="w-6 h-6" /></button>
        <button type="button" aria-label={pausado ? 'Continuar' : 'Pausar'} style={{ ...btn, width: 54, height: 54 }} onClick={() => setPausado((p) => !p)} onPointerDown={(e) => e.stopPropagation()}>{pausado || segurando ? <Play className="w-6 h-6" /> : <Pause className="w-6 h-6" />}</button>
        <button type="button" aria-label="Próxima foto" style={btn} onClick={() => manual(indice + 1)} onPointerDown={(e) => e.stopPropagation()}><ChevronRight className="w-6 h-6" /></button>
        <button type="button" aria-label={som ? 'Silenciar música' : 'Ativar som'} aria-pressed={som} style={{ ...btn, opacity: musica && !musicaErro ? 1 : .45 }} onClick={alternarSom} onPointerDown={(e) => e.stopPropagation()}>{som ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}</button>
        <button type="button" aria-label="Repetir música" aria-pressed={repetir} style={{ ...btn, color: repetir ? '#c4b5fd' : '#fff' }} onClick={() => setRepetir((r) => !r)} onPointerDown={(e) => e.stopPropagation()}><Repeat className="w-5 h-5" /></button>
      </div>
      {!buscando && (!musica || musicaErro) && total > 0 && (
        <span style={{ position: 'absolute', bottom: 86, left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,.55)', padding: '4px 12px', borderRadius: 999, fontSize: 13, whiteSpace: 'nowrap' }}>Sem música disponível</span>
      )}
      {confirmar && (
        <div role="alertdialog" aria-label="Remover do histórico" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onPointerDown={(e) => e.stopPropagation()}>
          <div style={{ background: '#17131f', border: '1px solid rgba(255,255,255,.18)', borderRadius: 20, padding: 20, maxWidth: 340, width: '100%', textAlign: 'center' }}>
            <strong>Remover do histórico?</strong>
            <p style={{ opacity: .85, margin: '10px 0 18px' }}>Só o registro sai. O arquivo baixado fica.</p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button type="button" onClick={() => setConfirmar(false)} style={{ padding: '10px 18px', borderRadius: 999, background: 'rgba(255,255,255,.12)', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>Cancelar</button>
              <button type="button" onClick={() => { setConfirmar(false); remover(); }} style={{ padding: '10px 18px', borderRadius: 999, background: '#e11d48', color: '#fff', border: 'none', fontWeight: 800, cursor: 'pointer' }}>Remover</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
