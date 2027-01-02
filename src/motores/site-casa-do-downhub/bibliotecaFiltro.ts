export const plataformasDaBiblioteca = (history: any) => [...new Set(history.map((item: any) => item.platform).filter(Boolean))].sort();

export const filtrarItensBiblioteca = (history: any, buscaBiblioteca: any, plataformaBiblioteca: any, dataBiblioteca: any) => {
    const base = abaDrawer === 'favoritos' ? favoritos : history;
    const busca = buscaBiblioteca.trim().toLowerCase();
    return base.filter((item) => {
      if (busca && !`${item.title} ${item.platformLabel} ${item.url}`.toLowerCase().includes(busca)) return false;
      if (filtroPlataforma && item.platformLabel !== filtroPlataforma) return false;
      if (filtroData) {
        const dia = new Date(item.timestamp);
        const iso = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, '0')}-${String(dia.getDate()).padStart(2, '0')}`;
        if (iso !== filtroData) return false;
      }
      return true;
    });
  };
