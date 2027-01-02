import { useState } from 'react';
import { X } from 'lucide-react';

export function AvisoAtualizacao() {
  const [visivel, setVisivel] = useState(true);
  if (!visivel) return null;
  return (
    <div role="status" style={{ position: 'fixed', left: '50%', bottom: 'max(16px, env(safe-area-inset-bottom))', transform: 'translateX(-50%)', zIndex: 40, pointerEvents: 'none', width: 'max-content', maxWidth: 'calc(100vw - 2rem)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(15, 23, 42, 0.88)', color: '#f8fafc', border: '1px solid rgba(251, 191, 36, 0.55)', borderRadius: 999, padding: '9px 10px 9px 16px', fontSize: 13, lineHeight: 1.35, textAlign: 'center', boxShadow: '0 10px 30px rgba(0,0,0,0.35)', backdropFilter: 'blur(10px)' }}>
        <span>⚠️ Estamos em uma atualização delicada — podem acontecer erros. Se algo falhar, tente de novo em instantes.</span>
        <button type="button" aria-label="Fechar aviso" onClick={() => setVisivel(false)} style={{ pointerEvents: 'auto', display: 'grid', placeItems: 'center', width: 26, height: 26, flex: '0 0 auto', borderRadius: 999, border: '1px solid rgba(248,250,252,0.25)', background: 'rgba(248,250,252,0.08)', color: '#f8fafc', cursor: 'pointer' }}>
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
