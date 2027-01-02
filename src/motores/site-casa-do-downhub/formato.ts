export const handleFormatoChangeDe = (deps: any, novoFormato: any) => {
  const { setFormato, dispararHumor } = deps;
    setFormato(novoFormato);
    if (novoFormato === 'mp3') {
      dispararHumor('feliz', 'Só o som! 🎧', 6000);
    } else {
      dispararHumor('feliz', 'Vídeo, bora! 🎬', 6000);
    }
};
