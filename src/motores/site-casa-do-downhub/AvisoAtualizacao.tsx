import { useState } from 'react';
import { X } from 'lucide-react';

export function AvisoAtualizacao() {
  const [visivel, setVisivel] = useState(true);
  if (!visivel) return null;
  return (
    <div role="status" style={{ position: 'fixed', left: '50%', top: 'calc(env(safe-area-inset-top) + 72px)', transform: 'translateX(-50%)', zIndex: 40, pointerEvents: 'none', width: 'max-content', maxWidth: 'min(92vw, 520px)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'linear-gradient(135deg, #fde047, #f59e0b 55%, #f97316)', color: '#451a03', border: '2px solid #ea580c', borderRadius: 18, fontWeight: 700, padding: '9px 10px 9px 16px', fontSize: 12.5, lineHeight: 1.35, textAlign: 'center', boxShadow: '0 12px 34px rgba(249,115,22,0.55)', backdropFilter: 'blur(10px)' }}>
        <span>⚠️ Estamos em uma atualização delicada — podem acontecer erros. Se algo falhar, tente de novo em instantes.</span>
        <button type="button" aria-label="Fechar aviso" onClick={() => setVisivel(false)} style={{ pointerEvents: 'auto', display: 'grid', placeItems: 'center', width: 26, height: 26, flex: '0 0 auto', borderRadius: 999, border: '1px solid rgba(69,26,3,0.35)', background: 'rgba(255,255,255,0.35)', color: '#451a03', flexShrink: 0, cursor: 'pointer' }}>
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
