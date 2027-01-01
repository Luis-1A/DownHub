
import { Check, Clipboard, Download, X } from 'lucide-react';

export function FormularioLink(props: any) {
  const { inputRef, url, handleUrlChange, olharParaInput, dispararHumor, processarLink, setUrl, setError, handleColar, copied, loading } = props;
  return (
    <>
        {/* HERO TITLE */}
        <h1 className="text-[clamp(2.3rem,8.5vw,3.6rem)] leading-none font-extrabold tracking-tight mb-7 text-balance">
          Cole o link.<br />Leve o vídeo.
        </h1>

        {/* CAPSULE INPUT (Link, Colar, Limpar, Baixar) */}
        <div className="pilula">
          <input
            ref={inputRef}
            id="link"
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => handleUrlChange(e.target.value)}
            onFocus={() => {
              olharParaInput();
              if (!url.trim()) {
                dispararHumor('atento', 'Pode colar aqui!', 8000);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') processarLink();
            }}
            placeholder="https://..."
            autoComplete="off"
            aria-label="Link do vídeo ou áudio"
          />

          {url.trim() && (
            <button
              type="button"
              onClick={() => {
                setUrl('');
                setError(null);
                dispararHumor('normal');
              }}
              className="mini-btn text-xs text-[var(--muted)] hover:text-white"
              title="Limpar campo"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={handleColar}
            className="mini-btn flex items-center gap-1.5"
            title="Colar da área de transferência"
          >
            {copied ? <Check className="w-4 h-4 text-[var(--ok)]" /> : <Clipboard className="w-4 h-4" />}
            <span>Colar</span>
          </button>

          <button
            type="button"
            onClick={() => processarLink()}
            disabled={loading}
            className="go-btn"
          >
            {loading ? (
              <>
                <span className="spin-loader" />
                <span>Buscando</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Baixar</span>
              </>
            )}
          </button>
        </div>
    </>
  );
}
