export const instalarAppDe = async (deps: any) => { const {promptInstalar, setPromptInstalar, setMostrarInstalar, dispararHumor, deferredPrompt, setDeferredPrompt} = deps;
    if (promptInstalar) {
      try {
        promptInstalar.prompt();
        await promptInstalar.userChoice;
        setPromptInstalar(null);
        return;
      } catch {}
    }
    dispararHumor('atento', 'No iPhone: Compartilhar → "Adicionar à Tela de Início". No Android/PC, procure "Instalar app" no menu do navegador! 🐻', 9000);
};
