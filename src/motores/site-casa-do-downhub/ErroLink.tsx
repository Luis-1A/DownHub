        export function ErroLink({ error }: { error: string | null }) {
  return (
    <>
      {/* ERROR MESSAGE DISPLAY */}
        {error && (
          <div className="mt-5 p-4 rounded-2xl border border-[rgba(255,143,163,0.4)] bg-[rgba(255,143,163,0.1)] text-[var(--bad)] text-sm leading-relaxed flex items-start gap-3 animate-entrance">
            <div className="mt-0.5">⚠️</div>
            <div className="flex-1">{error}</div>
          </div>
      )}
    </>
  );
}

