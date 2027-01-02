export const alternarTemaDe = (deps: any) => {
  const { tema, setTema, dispararHumor } = deps;
    setTema((t) => (t === 'escuro' ? 'claro' : 'escuro'));
    dispararHumor('feliz', tema === 'escuro' ? 'Modo claro! ☀️' : 'Modo escuro de volta! 🌙', 2500);
};
