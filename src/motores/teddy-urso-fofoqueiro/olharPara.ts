export const olharParaDe = (deps: any, x: any, y: any) => { const {teddyRef} = deps;
    const pupilas = document.querySelectorAll<HTMLElement>('.pupila');
    pupilas.forEach((p) => {
      const parent = p.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dx = x - (rect.left + rect.width / 2);
      const dy = y - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy) || 1;
      const maxMove = Math.min(7, dist / 12);
      p.style.transform = `translate(${(dx / dist) * maxMove}px, ${(dy / dist) * maxMove}px)`;
    });
};


export function olharParaInputDe(deps: any, ...args: any[]) {
  const { olharPara, inputRef } = deps;
    if (inputRef.current) {
      const r = inputRef.current.getBoundingClientRect();
      olharPara(r.left + r.width / 2, r.top + r.height / 2);
    }
}
