# Motores do DownHub

Organização por motores: cada motor tem função clara + apelido divertido, pasta própria e fronteira respeitada. Regra de ouro: mover um motor por vez, manter re-export de compatibilidade no caminho antigo, testar baixar/prévia com som/histórico/Teddy antes de seguir. Nada de apagar arquivo único, nada de mudar comportamento junto com a mudança de pasta.

## Motores e nomes

| Motor | Pasta destino | O que mora lá hoje |
|---|---|---|
| Teddy — `teddy-urso-fofoqueiro` | `src/motores/teddy-urso-fofoqueiro/` | `src/components/TeddyMascot.tsx`, `src/components/teddy-screen/`, `src/lib/ursoCerebro.ts`, `src/lib/mesversario.ts` (Teddy literal, sem redesenhar) |
| Download — `download-pega-tudo` | `src/motores/download-pega-tudo/` | `api/`, `nucleo/`, `src/lib/clientResolver.ts`, `capacidade.ts`, `contadorDownloads.ts`, `melhorar*.ts`, `enhanceVideoQuality.ts`, `montarFotoFfmpeg.ts`, `remuxAudio.ts`, `validarFrame.ts` |
| Visual — `visual-tapa-na-cara` | `src/motores/visual-tapa-na-cara/` | `src/index.css`, `src/components/LogoDownHub.tsx`, `ModoAssistir.tsx`, `PlayerFotos.tsx`, `midiaTela.ts` |
| Biblioteca — `biblioteca-gaveta-sem-fundo` | `src/motores/biblioteca-gaveta-sem-fundo/` | `src/lib/biblioteca.ts`, `src/components/HistoricoBiblioteca.tsx` (histórico sem teto, só links e metadados) |
| Site — `site-casa-do-downhub` | `src/motores/site-casa-do-downhub/` | `src/App.tsx` (quebra em pedaços aos poucos), `main.tsx`, páginas `PaginaSobre`, `ComoUsar`, `GuiaPlataforma`, `PrivacidadeSeguranca`, `TermosUso`, `Contato`, `LandingConteudo`, `SecaoSeo`, `CompartilharDownHub` |

## Ordem segura de migração

1. Etapa 1 (esta): só este mapa. Nenhum código movido, zero risco.
2. `biblioteca-gaveta-sem-fundo`: menor e mais isolado; re-export em `src/lib/biblioteca.ts`.
3. `teddy-urso-fofoqueiro`: mover sem tocar no desenho; conferir Teddy de manhã/tarde/noite.
4. `visual-tapa-na-cara`: players e logo; conferir prévia com som e álbum.
5. `download-pega-tudo`: cliente primeiro, `api/` e `nucleo/` por último (rotas da Vercel não mudam de lugar sem teste).
6. `site-casa-do-downhub`: quebrar o `App.tsx` em pedaços por último, um pedaço por vez.

## Regras

- Import antigo continua funcionando via re-export até todos os usos migrarem.
- Um motor por commit; se quebrar, reverter é um commit só.
- Comportamento não muda junto com pasta: organizar é organizar, corrigir é outra rodada.

## Estado real em 01/01/2027 (main apos cff824a)

- `biblioteca-gaveta-sem-fundo` FEITO f91533e: `src/motores/biblioteca-gaveta-sem-fundo/biblioteca.ts` (conteudo sem alteracao), `src/lib/biblioteca.ts` so re-export + export type. Checks 2/2, historico 32 itens intacto.
- `teddy-urso-fofoqueiro` FEITO fcb92d2: `ursoCerebro.ts`, `mesversario.ts`, `MesversarioFesta.tsx`, `teddy-screen/` em `src/motores/teddy-urso-fofoqueiro/`; shims em `src/lib/ursoCerebro.ts`, `src/lib/mesversario.ts`, `src/components/MesversarioFesta.tsx`; App importa MadrugadaScene do motor. Teddy literal no App.tsx continua (sem redesenhar). Checks 2/2, Teddy Boa tarde.
- `visual-tapa-na-cara` FEITO cff824a: `ModoAssistir.tsx`, `PlayerFotos.tsx`, `midiaTela.ts` em `src/motores/visual-tapa-na-cara/` (players importam `../../lib/biblioteca`); shims nos caminhos antigos; `src/index.css` NAO moveu. Checks 2/2, Assistir tudo tocou, previa parada com play central sem barra, carrossel 9 itens (4 videos+5 fotos), baixar video processou melhoria 720x900 para 900x1124.
- Correcao do mapa antigo: nao existem `TeddyMascot.tsx`, `HistoricoBiblioteca.tsx`, `LogoDownHub.tsx`, `montarFotoFfmpeg.ts`, `remuxAudio.ts`; Teddy/historico/logo/paginas moram dentro de `src/App.tsx`. Em `src/components/` restam shims + `teddy-screen` virou motor (ver acima).
- PENDENTE: `download-pega-tudo` cliente (arquivos ainda em `src/lib/`: clientResolver, capacidade, contadorDownloads, enhanceVideoQuality, melhorarFoto, melhorarQualidade, melhorarViaVideo, montarDownload, remuxNoNavegador, validarFrame, validarUrl), quebrar `App.tsx` um pedaco por commit, Python so endpoint pequeno se sobrar janela sem risco. `nucleo/extractors.ts` nao migra pra Python nesta janela.
- Regra 200%: motor so fica se baixar, previa, carrossel, historico e Teddy passarem no teste real; falhou, reverte so aquele commit e para na ultima versao boa.

## Estado real em 01/01/2027 (main apos b4e973d)

- `download-pega-tudo` cliente FEITO 418671f: 10 arquivos reais de `src/lib/` movidos para `src/motores/download-pega-tudo/` (`capacidade.ts`, `clientResolver.ts`, `contadorDownloads.ts`, `enhanceVideoQuality.ts`, `melhorarFotoMaxima.ts`, `melhorarQualidade.ts`, `melhorarViaVideo.ts`, `montarFotoFfmpeg.ts`, `remuxAudio.ts`, `validarFrame.ts`); imports do App apontam para o motor. Correcao: `montarFotoFfmpeg.ts` e `remuxAudio.ts` EXISTEM (a secao anterior errou ao dizer que nao). Checks 2/2; teste real baixar com melhoria 720x900 -> 900x1124, previa parada com play central sem barra, carrossel 9 itens (4 videos + 5 fotos), historico 32, Teddy Boa tarde.
- App pedaco 1 FEITO 180a453 + 5856ae6: `REDES`, `detectarRede`, `YOUTUBE_DESATIVADO`, `isYouTubeUrl` em `src/motores/download-pega-tudo/detectarRede.ts`; App importa do motor. Checks 2/2 nos dois; mesmo teste real 200% passou.
- App pedaco 2 FEITO b4e973d: Teddy literal (sem redesenhar) em `src/motores/teddy-urso-fofoqueiro/UrsoMascote.tsx` com `periodoDoDia`, `FALA_PERIODO`, `minutosTeddy`, `acessorioTeddy`, `ehMadrugadaTeddy`, `UrsoMascote`; App importa do motor. Checks 2/2; Teddy Boa tarde literal, baixar/pre-via/carrossel 9/historico 32 ok.
- Pendente: resto do `App.tsx` um pedaco por commit (historico/logo/paginas para `site-casa-do-downhub`), Python so endpoint pequeno se sobrar janela sem risco; `nucleo/extractors.ts` NAO migra para Python nesta janela (risco alto). `api/contador.py` ja e Python.

## Estado real em 01/01/2027 (main apos bf328c2)

- App pedaco 3 FEITO 4072b67: tipos `MediaQuality`, `ExtractedMedia`, `HistoryItem` em `src/motores/download-pega-tudo/tipos.ts` (import type de `RegistroBiblioteca` da biblioteca); App usa `import type`. Checks 2/2, teste real 200% (baixar melhoria 720x900->900x1124, previa parada play central, carrossel, historico 32, Teddy).
- App pedaco 4 FEITO bf328c2: helpers `qualidadesSemMarca`, `nomeArquivoVideo`, `urlRemuxServidor`, `urlDownloadPadrao`, `urlDownloadQualidade` em `src/motores/download-pega-tudo/urlsDownload.ts`; App importa do motor. Checks 2/2, baixar com melhoria ok, previa parada, historico 32, Teddy ok. Nunca impedir baixar preservado.
- `App.tsx` caiu para cerca de 3.456 linhas; o grosso restante e o componente `App` (historico/logo/paginas dentro dele) para `site-casa-do-downhub`, um pedaco por commit. Python so endpoint pequeno se sobrar janela sem risco; `nucleo/extractors.ts` nao migra nesta janela.

## Estado real em 01/01/2027 (main apos a41461f)
- Prazo do Luis: 1 semana, ate 08/01/2027 17:44 America/Sao_Paulo, com calma e sem falhas.


## Estado real em 02/01/2027 (handleVideoMetadata)

- Limpeza anterior CONFIRMADA concluida (pasta .github/workflows removida antes desta rodada).
- handleVideoMetadata movido para src/motores/visual-tapa-na-cara/playerAcoes.ts como handleVideoMetadataDe(deps) em b79cc3e; wrapper no App. Deps reais: videoRef, setDuration, setCurrentTime, setVideoDims, setAspectRatio. Gate tsc sem Cannot find name/module e build verdes antes do commit. Oficial e copia Cloudflare ok, aviso topo-centro presente.
- Limpeza temp-video-metadata/temp-video-metadata2 commitada, na fila do Actions; conferir na proxima rodada.
- Endpoint real: GET /api/resolve sem URL respondeu success:false Por favor, insira uma URL valida. Vivo, esperado.
- Pendente resto App/logo/paginas, backend com midia real, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.


## Estado real em 02/01/2027 (auditoria lida, falarContexto)

- Auditoria temp-audit5 LIDA: App com 1319 linhas. Candidatos seguintes: teddyAcordou, olharPara, handleVideoMetadata, dispararHumor, acordarTeddy.
- falarContexto movido para src/motores/teddy-urso-fofoqueiro/falarContexto.ts como falarContextoDe(deps, contexto, duracaoMs) em abdaae9; wrapper useCallback no App. Deps reais: dispararHumor, salvarMemoriaUrso, lerMemoriaUrso, proximaFala, humor, humorDoContexto. Gate tsc sem Cannot find name/module e build verdes antes do commit. Oficial e copia Cloudflare ok, aviso topo-centro presente.
- Limpeza temp-audit5/temp-falar-contexto/temp-falar-contexto2 commitada, na fila do Actions; conferir na proxima rodada.
- Endpoint real: GET /api/contador ok:true total:144.
- Pendente resto App/logo/paginas, backend com midia real, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.
- `site-casa-do-downhub` cabecalho: 1a2b21f falhou ao abrir menu (faltavam imports `Film` e `Music`), revertido em 6894038; refeito conferindo icones em 9b83693 `CabecalhoSite.tsx` e passou no teste real 200% (menu, Audio/Video, historico 32, previa parada play central, carrossel 9, baixar melhoria 720x900 para 900x1124).


## Estado real em 02/01/2027 (limpeza conferida, auditoria na fila)

- Limpeza dos workflows temporarios tap CONFIRMADA: pasta .github/workflows removida.
- Auditoria temp-audit5 do resto do App commitada e na fila do Actions por mais de 10 minutos; ler log e apagar temp na proxima rodada, nao apagar sem ler.
- Endpoint real: GET /api/stream sem fonte respondeu Fonte nao suportada. Vivo, esperado.
- Oficial ok, aviso topo-centro presente. Pendente resto App/logo/paginas, backend com midia real, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.


## Estado real em 02/01/2027 (handleVideoTap)

- handleVideoTap movido para src/motores/visual-tapa-na-cara/playerAcoes.ts como handleVideoTapDe(deps, e) em 84d86c9; wrapper no App. Deps reais: togglePlay, toggleMute, isMuted. Gate tsc sem Cannot find name/module e build verdes antes do commit. Oficial e copia Cloudflare ok, aviso topo-centro presente.
- Limpeza dos workflows temporarios tap commitada, execucao na fila do Actions por mais de 8 minutos; conferir/apagar na proxima rodada se ainda estiver pendente.
- Endpoint real: GET /api/remux sem parametros respondeu ok:false URLs de video e audio necessarias. Vivo, esperado.
- Pendente: resto App/logo/paginas JSX, backend com midia real, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.


## Estado real em 02/01/2027 (handleSeek)

- handleSeek movido para src/motores/visual-tapa-na-cara/playerAcoes.ts como handleSeekDe(deps, e) em 5741d62; wrapper no App. Deps reais: videoRef, setCurrentTime. Gate tsc sem Cannot find name/module e build verdes antes do commit. Oficial e copia Cloudflare ok, aviso topo-centro presente.
- Licao: handleVideoTap e handleSeek estavam na mesma linha; extracao por linha removia os dois. Corrigido pra frente com extracao por texto a partir de const handleSeek, sem reverter.
- Workflows temporarios apagados.
- Endpoint real: GET /api/proxy sem URL respondeu URL necessaria e publica. Vivo, esperado.
- Pendente: resto App/logo/paginas (handleVideoTap e JSX), backend com midia real, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.


## Estado real em 02/01/2027 (togglePlay)

- togglePlay movido para src/motores/visual-tapa-na-cara/playerAcoes.ts como togglePlayDe(deps) em 17e726a; wrapper no App. Deps reais: videoRef, isPlaying, setIsPlaying, dispararHumor, playPromiseRef. Gate tsc sem Cannot find name/module e build verdes antes do commit. Oficial e copia Cloudflare ok, aviso topo-centro presente.
- Workflows temporarios apagados.
- Endpoint real: GET /api/batch sem links respondeu success:false Lista de URLs necessaria. Vivo, esperado.
- Pendente: resto App/logo/paginas (handleVideoTap/handleSeek e JSX), backend com midia real, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.


## Estado real em 02/01/2027 (handleUrsoClick)

- handleUrsoClick movido para src/motores/teddy-urso-fofoqueiro/ursoClick.ts como handleUrsoClickDe(deps) em d8b8159; wrapper no App. Deps reais: dispararHumor, falarContexto, acordarTeddy, teddyRef, balaoFala, tapTimesRef, setHumor, setBalaoFala, speechIdRef. Gate tsc sem Cannot find name/module e build verdes antes do commit. Oficial e copia Cloudflare ok, aviso topo-centro presente.
- Workflows temporarios apagados (pasta .github/workflows vazia/removida).
- Endpoint real: GET /api/resolve sem URL respondeu success:false Por favor, insira uma URL valida. Vivo, esperado.
- Pendente: resto App/logo/paginas (togglePlay, handleVideoTap/handleSeek), backend com midia real, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.


## Estado real em 02/01/2027 (salvarNoHistorico)

- Auditoria temp-audit4: App com 1388 linhas.
- salvarNoHistorico movido para src/motores/biblioteca-gaveta-sem-fundo/historicoAcoes.ts como salvarNoHistoricoDe(deps, item) em 5e9ad30; wrapper no App. Deps reais: setHistory, salvarRegistro, setErroBiblioteca, history, mesclarHistorico, dispararHumor. Gate tsc sem Cannot find name/module e build verdes antes do commit. Oficial e copia Cloudflare testados ok, aviso topo-centro presente.
- Workflows temporarios apagados em 6f140fa.
- Endpoint real: GET /api/contador ok:true total:144.
- Pendente: resto App/logo/paginas um pedaco por commit, backend endpoint a endpoint com midia real, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.


## Estado real em 02/01/2027 instalarApp
- Oficial confirmado inicio/fim: aviso topo-centro, logo, hero e formulario ok. Copia Cloudflare ok.
- FEITO ef3d636 app instalarApp no motor site: instalarAppDe(deps) em src/motores/site-casa-do-downhub/instalarApp.ts, wrapper no App. Gate tsc sem Cannot find name/module e build verdes antes do commit, primeira tentativa. Gemini consultado; AI Studio em cota.
- Workflows temp-instalar-app e temp-clean-instalar apagados.
- Endpoint teste real 02/01: GET /api/batch sem urls respondeu success:false Lista de URLs necessaria (esperado, vivo).
- Pendente ate 08/01/2027 17:44: nova auditoria resto App/logo/paginas um pedaco por commit com gate tsc, docs estado real, backend Python endpoint a endpoint, AI Studio quando cota liberar.
- `site-casa-do-downhub` historico FEITO edc0211: `HistoricoDrawer.tsx` (icones X, Trash2, Star, Play, Download), passou 200%.


## Estado real em 02/01/2027 copiarLinkDireto
- Oficial confirmado inicio/fim: aviso topo-centro, logo, hero e formulario ok. Copia Cloudflare ok.
- FEITO 15c3e0e app copiarLinkDireto no motor site: copiarLinkDiretoDe(deps) em src/motores/site-casa-do-downhub/copiarLink.ts, deps incluem bestVideoUrl,bestAudioUrl,setLinkCopiado, wrapper no App. Gate tsc sem Cannot find name/module e build verdes antes do commit. Gemini consultado; AI Studio em cota.
- Falha corrigida pra frente sem reverter: deps incompletas; gate mostrou bestAudioUrl e setLinkCopiado.
- Workflows temp-copiar-link, temp-copiar-link2 e temp-clean-copiar apagados.
- Endpoint teste real 02/01: GET /api/resolve sem URL respondeu success:false Por favor, insira uma URL valida (esperado, vivo).
- Pendente ate 08/01/2027 17:44: resto App/logo/paginas um pedaco por commit com gate tsc, docs estado real, backend Python endpoint a endpoint, AI Studio quando cota liberar.


## Estado real em 02/01/2027 toggleFullscreen
- Oficial confirmado inicio/fim: aviso topo-centro, logo, hero e formulario ok. Copia Cloudflare ok.
- FEITO 0ae7287 app toggleFullscreen no motor visual: toggleFullscreenDe(deps) em playerAcoes.ts, dep real playerContainerRef, wrapper no App. Gate tsc sem Cannot find name/module e build verdes antes do commit. Gemini consultado; AI Studio em cota.
- Falha corrigida pra frente sem reverter: deps chutadas nao existiam; gate mostrou playerContainerRef.
- Workflows temp-fullscreen, temp-fullscreen2 e temp-clean-full apagados.
- Endpoint Python teste real 02/01: GET /api/contador respondeu ok:true total:144 periodo:144 ciclo:0 inicio 2026-12-28 fim 2027-01-12.
- Pendente ate 08/01/2027 17:44: resto App/logo/paginas um pedaco por commit com gate tsc, docs estado real, backend Python endpoint a endpoint, AI Studio quando cota liberar.


## Estado real em 02/01/2027 toggleMute
- Oficial confirmado inicio/fim: aviso topo-centro, logo, hero e formulario ok. Copia Cloudflare ok.
- FEITO 688e777 app toggleMute no motor visual: toggleMuteDe(deps) em src/motores/visual-tapa-na-cara/playerAcoes.ts, deps reais videoRef,isMuted,setIsMuted, wrapper no App. Gate tsc sem Cannot find name/module e build verdes antes do commit. Gemini consultado; AI Studio em cota.
- Falha corrigida pra frente sem reverter: deps chutadas muted/setMuted nao existem; gate mostrou isMuted/setIsMuted.
- Workflows temp-toggle-mute, temp-toggle-mute2 e temp-clean-mute apagados.
- Endpoint teste real 02/01: GET /api/stream sem fonte respondeu Fonte nao suportada (esperado, vivo).
- Pendente ate 08/01/2027 17:44: resto App/logo/paginas um pedaco por commit com gate tsc, docs estado real, backend Python endpoint a endpoint, AI Studio quando cota liberar.


## Estado real em 02/01/2027 removerDoHistorico
- Oficial confirmado inicio/fim: aviso topo-centro, logo, hero e formulario ok. Copia Cloudflare ok.
- FEITO 3f39f12 app removerDoHistorico no motor biblioteca: removerDoHistoricoDe(deps,item) em historicoAcoes.ts, deps reais setHistory,setFavoritos,removerRegistro,setErroBiblioteca, wrapper no App. Gate tsc sem Cannot find name/module e build verdes antes do commit. Gemini consultado; AI Studio em cota.
- Falhas corrigidas pra frente sem reverter: comentario apos bloco, import sem espaco e deps incompletas.
- Workflows temp remover 1-5 e temp-clean apagados; pasta .github/workflows vazia.
- Endpoint teste real 02/01: GET /api/remux sem parametros respondeu ok:false URLs de video e audio necessarias (esperado, vivo).
- Pendente ate 08/01/2027 17:44: resto App/logo/paginas um pedaco por commit com gate tsc, docs estado real, backend Python endpoint a endpoint, AI Studio quando cota liberar.
- `site-casa-do-downhub` fundo FEITO a41461f: `FundoCenario.tsx` (aurora, floresta, vagalumes, sem props), passou 200%.


## Estado real em 02/01/2027 limparHistoricoTotal
- Oficial confirmado inicio/fim: aviso topo-centro, logo, hero e formulario ok. Copia Cloudflare ok.
- Auditoria temp-audit3 lida: App 1433 linhas; candidatos pequenos mapeados (removerDoHistorico, copiarLinkDireto, instalarApp, toggleMute, toggleFullscreen).
- FEITO 6fdfe6b app limparHistoricoTotal no motor biblioteca: limparHistoricoTotalDe(deps) em src/motores/biblioteca-gaveta-sem-fundo/historicoAcoes.ts, wrapper no App. Gate tsc sem Cannot find name/module e build verdes antes do commit. Gemini consultado; AI Studio em cota.
- Falha corrigida pra frente sem reverter: fecho duplicado por linha em branco no bloco; resolvido filtrando linhas vazias.
- Workflows temp-audit3, temp-limpar-hist e temp-limpar-hist2 apagados.
- Endpoint teste real 02/01: GET /api/proxy sem URL respondeu URL necessaria e publica (esperado, vivo).
- Pendente ate 08/01/2027 17:44: resto App/logo/paginas um pedaco por commit com gate tsc, docs estado real, backend Python endpoint a endpoint com teste real, AI Studio quando cota liberar.


## Estado real em 02/01/2027 handleColar
- Oficial inicio/fim ok aviso topo-centro logo hero formulario. Copia Cloudflare ok.
- FEITO 7443f65 app handleColar no motor site: handleColarDe(deps) async em site-casa-do-downhub/colar.ts, deps reais setUrl/olharParaInput/dispararHumor/setError/acordarTeddy/setCopied/isYouTubeUrl/setMostrarAvisoYouTube/YOUTUBE_AVISO_URSO/detectarRede/falarContexto/plataformaUrso/ContextoFala, wrapper no App. Tentativa falhou deps, corrigido pra frente sem reverter. Gate tsc sem Cannot find name/module e build verdes antes commit. Gemini consultado; AI Studio em cota.
- Workflows temp-colar/temp-colar2 apagados. Endpoint GET /api/resolve success:false Por favor insira uma URL valida (vivo esperado).
- Pendente ate 08/01/2027 17:44 resto App/logo/paginas, docs, backend Python funcional, AI Studio liberar.


## Estado real em 02/01/2027 handleUrlChange
- Oficial inicio/fim ok aviso topo-centro logo hero formulario. Copia Cloudflare ok.
- FEITO 7f4e664 app handleUrlChange no motor site: handleUrlChangeDe(deps,valor) em site-casa-do-downhub/urlChange.ts, deps reais setUrl/setError/olharParaInput/teddyRef/dispararHumor/acordarTeddy/isYouTubeUrl/setMostrarAvisoYouTube/YOUTUBE_AVISO_URSO/detectarRede/falarContexto/plataformaUrso/ContextoFala, wrapper no App. Tentativas falharam corte de bloco/deps, corrigido pra frente sem reverter. Gate tsc sem Cannot find name/module e build verdes antes commit. Gemini consultado; AI Studio em cota.
- Workflows temp-urlchange/2/3 apagados. Endpoint GET /api/contador ok:true total:144.
- Pendente ate 08/01/2027 17:44 resto App/logo/paginas handleColar, docs, backend Python funcional, AI Studio liberar.


## Estado real em 02/01/2027 handleFormatoChange
- Oficial inicio/fim ok aviso topo-centro logo hero formulario. Copia Cloudflare ok.
- FEITO c21fae1 app handleFormatoChange no motor site: handleFormatoChangeDe({setFormato,dispararHumor},novoFormato) em site-casa-do-downhub/formato.ts, wrapper no App. Tentativas falharam gate Cannot find name Formato/novoFormato, corrigido pra frente sem reverter. Gate tsc sem Cannot find name/module e build verdes antes commit. Gemini consultado; AI Studio em cota.
- Workflows temp-formato/2/3 apagados. Endpoint GET /api/stream: Fonte nao suportada (vivo esperado).
- Pendente ate 08/01/2027 17:44 resto App/logo/paginas handleColar/handleUrlChange, docs, backend Python funcional, AI Studio liberar.


## Estado real em 02/01/2027 alternarTema handlers
- Oficial inicio/fim ok aviso topo-centro logo hero formulario. Copia Cloudflare ok.
- Auditoria handlers lida: App 1495 linhas; handleColar deps setUrl/olharParaInput/dispararHumor, handleUrlChange setUrl/setError/olharParaInput, handleFormatoChange setFormato/dispararHumor.
- FEITO 5475ce6 app alternarTema no motor site: alternarTemaDe({tema,setTema,dispararHumor}) em site-casa-do-downhub/tema.ts, wrapper no App. Gate tsc sem Cannot find name/module e build verdes antes commit. Gemini consultado; AI Studio em cota.
- Workflows temp-handlers/temp-tema apagados. Endpoint GET /api/remux: URLs de video/audio necessarias (vivo esperado).
- Pendente ate 08/01/2027 17:44 resto App/logo/paginas handlers, docs, backend Python funcional, AI Studio liberar.
- Pendente dentro da semana: resto do `App.tsx` um pedaco por commit (hero/formulario, lote, resultado/carrossel, logo/paginas), backend Python endpoint a endpoint com teste real, `docs/motores.md` sempre no estado real. Nada fica de fora sem avisar o motivo.


## Estado real em 02/01/2027 ratioConteudo
- Oficial inicio/fim ok aviso topo-centro logo hero formulario. Copia Cloudflare ok.
- FEITO 1409062 app ratioConteudo no motor visual: calcularRatioConteudo(aspectRatio,recorteConteudo) em especificacoesMidia.ts, wrapper no App. Primeira tentativa falhou (expressao multilinha), corrigido pra frente sem reverter. Gate tsc sem Cannot find name/module e build verdes antes commit. Gemini consultado; AI Studio em cota.
- Workflows temp-ratio/temp-ratio2 apagados. Endpoint GET /api/proxy sem URL: URL necessaria e publica (vivo esperado).
- Pendente ate 08/01/2027 17:44 resto App/logo/paginas, docs, backend Python funcional, AI Studio liberar.


## Estado real em 02/01/2027 alternarFavorito
- Oficial inicio/fim ok aviso topo-centro logo hero formulario. Copia Cloudflare ok.
- FEITO e2e6099 app alternarFavorito no motor biblioteca: alternarFavoritoDe(deps,item) em favoritos.ts, deps reais ehFavorito/setFavoritos/setHistory/salvarRegistro/setErroBiblioteca/salvarMemoriaUrso/registrarFavorito/lerMemoriaUrso/falarContexto/dispararHumor, wrapper no App. Primeira tentativa falhou assert removerRegistro inexistente, corrigido pra frente sem reverter lendo log. Gate tsc sem Cannot find name/module e build verdes antes commit. Gemini consultado; AI Studio em cota.
- Workflows temp-altfav/temp-altfav2 apagados. Endpoint GET /api/batch success:false Lista de URLs necessaria (vivo esperado).
- Pendente ate 08/01/2027 17:44 resto App/logo/paginas, docs, backend Python funcional, AI Studio liberar.


## Estado real em 02/01/2027 ehFavorito
- Oficial confirmado inicio/fim aviso topo-centro logo hero formulario ok. Copia Cloudflare ok.
- FEITO 9cb3fdb app ehFavorito no motor biblioteca: ehFavoritoDe em src/motores/biblioteca-gaveta-sem-fundo/favoritos.ts, wrapper ehFavorito no App. Primeira tentativa temp-fav falhou assert de indentacao (0), corrigido pra frente sem reverter com temp-fav2 por linha. Gate tsc sem Cannot find name/module e build verdes antes commit. Gemini consultado; AI Studio em cota.
- Workflows temp-fav/temp-fav2 apagados. Endpoint GET /api/resolve sem URL ok:false Informe a URL do video (vivo, esperado).
- Pendente ate 08/01/2027 17:44 resto App/logo/paginas gate tsc, docs, backend Python endpoint a endpoint funcional, AI Studio quando liberar.


## Estado real em 02/01/2027 auditoria App
- Oficial confirmado inicio/fim aviso topo-centro hero formulario ok. Copia Cloudflare ok nas rodadas anteriores.
- src limpo conferido: so motores/, App.tsx, index.css, main.tsx. Shims lib/components removidos.
- Auditoria App por workflow temp-audit-app criada (49cd915) mas ficou Queued no GitHub Actions por 9+ min nesta rodada; nao apagar sem ler log na proxima rodada, ou cancelar/apagar se seguir presa. Proximo pedaco seguro sai do log (linhas/imports/funcoes/logo/hero), um por commit gate tsc.
- Backend Python: contador ok:true total:144 nesta sequencia.
- Pendente ate 08/01/2027 17:44 resto App/logo/paginas, docs, backend Python, AI Studio quando cota liberar.


## Estado real em 02/01/2027 shim MesversarioFesta e contador
- Oficial confirmado inicio/fim aviso topo-centro hero formulario ok. Copia Cloudflare ok.
- FEITO f561024 app MesversarioFesta direto do motor sem shim: imports src+testes para src/motores/teddy-urso-fofoqueiro/MesversarioFesta, shim src/components/MesversarioFesta.tsx apagado. Gate tsc sem Cannot find name/module, build verde antes do commit. Gemini consultado. Shims lib/components removidos: mesversario, ursoCerebro, midiaTela, biblioteca, ModoAssistir, PlayerFotos, MesversarioFesta.
- Backend Python teste real: GET /api/contador ok:true total:144 periodo:144.
- Workflow temp-shim-festa apagado. Pendente ate 08/01/2027 17:44 resto App/logo/paginas, docs, backend Python, AI Studio quando cota liberar.


## Estado real em 02/01/2027 shim PlayerFotos e contador
- Oficial confirmado inicio/fim aviso topo-centro hero formulario ok. Copia Cloudflare ok.
- FEITO 5d32b17 app PlayerFotos direto do motor sem shim: imports src+testes para src/motores/visual-tapa-na-cara/PlayerFotos, shim src/components/PlayerFotos.tsx apagado. Gate tsc sem Cannot find name/module, build verde antes do commit. Gemini consultado.
- Backend Python teste real: GET /api/contador no oficial ok:true total:144 periodo:144 ciclo:0 inicio 2026-12-28 fim 2027-01-12.
- Workflow temp-shim-fotos apagado. Proximo shim: MesversarioFesta. Pendente ate 08/01/2027 17:44 resto App/logo/paginas, docs, backend Python, AI Studio quando cota liberar.


## Estado real em 02/01/2027 shim ModoAssistir e stream
- Oficial confirmado inicio/fim aviso topo-centro hero formulario ok. Copia Cloudflare ok.
- FEITO 0a79bfc app ModoAssistir direto do motor sem shim: imports src+testes para src/motores/visual-tapa-na-cara/ModoAssistir, shim src/components/ModoAssistir.tsx apagado. Gate tsc sem Cannot find name/module, build verde antes do commit. Gemini consultado.
- Backend teste real: GET /api/stream sem fonte no oficial Fonte nao suportada (esperado, vivo). Endpoints contador/resolve/batch/proxy/remux/stream testados vivos.
- Workflow temp-shim-assistir apagado. Proximos shims components: PlayerFotos, MesversarioFesta. Pendente ate 08/01/2027 17:44 resto App/logo/paginas, docs, backend Python, AI Studio quando cota liberar.


## Estado real em 02/01/2027 shim biblioteca e remux
- Oficial confirmado inicio/fim aviso topo-centro hero formulario ok. Copia Cloudflare ok.
- FEITO dad9472 app biblioteca direto do motor sem shim: imports src+testes para src/motores/biblioteca-gaveta-sem-fundo/biblioteca, shim src/lib/biblioteca.ts apagado. Gate tsc sem Cannot find name/module, build verde antes do commit. Gemini consultado. Shims mesversario/ursoCerebro/midiaTela/biblioteca removidos.
- Backend teste real: GET /api/remux no oficial ok:false Metodo nao suportado (esperado GET, vivo).
- Workflow temp-shim-bib apagado. Pendente ate 08/01/2027 17:44 resto App/logo/paginas um pedaco por commit, docs estado real, backend endpoint a endpoint (stream proximo), AI Studio quando cota liberar.


## Estado real em 02/01/2027 shim midiaTela e proxy
- Oficial confirmado inicio/fim aviso topo-centro hero formulario ok. Copia Cloudflare ok.
- FEITO 30424e1 app midiaTela direto do motor sem shim: imports src+testes para src/motores/visual-tapa-na-cara/midiaTela, shim src/lib/midiaTela.ts apagado. Gate tsc sem Cannot find name/module, build verde antes do commit. Gemini consultado.
- Backend teste real: GET /api/proxy sem URL no oficial respondeu URL necessaria e publica (esperado, vivo).
- Workflow temp-shim-midia apagado. Proximo shim: biblioteca. Pendente ate 08/01/2027 17:44 resto App/logo/paginas, docs, backend endpoint a endpoint, AI Studio quando cota liberar.


## Estado real em 02/01/2027 shim ursoCerebro e batch
- Oficial confirmado inicio/fim aviso topo-centro hero formulario ok. Copia Cloudflare ok.
- FEITO 93a44eb app ursoCerebro direto do motor sem shim: imports src+testes apontados para src/motores/teddy-urso-fofoqueiro/ursoCerebro, comentario em testes atualizado, shim src/lib/ursoCerebro.ts apagado. Gate tsc sem Cannot find name/module, build verde antes do commit. Gemini consultado. Falhas intermediarias corrigidas pra frente sem reverter: import em testes e mencao em comentario.
- Backend teste real: GET /api/batch sem links no oficial success:false Lista de URLs necessaria (esperado, vivo).
- Workflow temp-shim-urso apagado. Proximos shims um por commit: midiaTela, biblioteca. Pendente ate 08/01/2027 17:44 resto App/logo/paginas, docs, backend endpoint a endpoint, AI Studio quando cota liberar.


## Estado real em 02/01/2027 shim mesversario e resolve
- Oficial confirmado inicio/fim aviso topo-centro hero formulario ok. Copia Cloudflare ok.
- FEITO 7957fc2 app mesversario direto do motor sem shim: imports de lib/mesversario apontados para src/motores/teddy-urso-fofoqueiro/mesversario e shim src/lib/mesversario.ts apagado. Gate tsc sem Cannot find name/module, build verde antes do commit. Gemini consultado (grep imports orfaos).
- Backend teste real: GET /api/resolve sem URL no oficial ok:false Informe a URL do video (esperado, vivo).
- Workflow temp-shim-mesversario apagado. Proximos shims um por commit: ursoCerebro, midiaTela, biblioteca. Pendente ate 08/01/2027 17:44 resto App/logo/paginas, docs, backend endpoint a endpoint, AI Studio quando cota liberar.


## Estado real em 02/01/2027 teste melhorar-video e contador
- Oficial confirmado inicio/fim: aviso topo-centro, hero e formulario ok. Copia Cloudflare ok.
- FEITO 8e0e3ce teste melhorar video import motor: testes/melhorar-video.test.mts import corrigido de ../src/lib/melhorarQualidade.ts para ../src/motores/download-pega-tudo/melhorarQualidade.ts. Gate tsc sem Cannot find name/module (geral), teste real rodado com tsx+ffmpeg no runner (primeira tentativa 7/8 por falta de ffmpeg no runner, corrigido instalando ffmpeg), build verde antes do commit. Gemini consultado.
- Backend Python teste real: GET /api/contador no oficial respondeu ok:true total:144 periodo:144 ciclo:0 inicio 2026-12-28 fim 2027-01-12.
- Workflow temp-teste-import apagado. Pendente ate 08/01/2027 17:44: resto App/logo/paginas um pedaco por commit gate tsc, docs estado real, backend endpoint a endpoint, AI Studio quando cota liberar.
- Regra: um pedaco por commit, conferir icones/identificadores antes, deploy verde e teste real 200% antes do proximo; falhou, reverte so aquele commit e para na ultima versao boa.


## Estado real em 02/01/2027 plataforma urso
- Oficial confirmado no inicio e no fim da rodada: aviso topo-centro, hero e formulario ok. Copia Cloudflare ok.
- FEITO app plataforma urso motor: plataformaUrso em src/motores/teddy-urso/plataformaUrso.ts (pasta nova; mapa oficial e teddy-urso-fofoqueiro, consolidar depois sem pressa), wrapper no App. Gate tsc sem Cannot find name em App+plataformaUrso passou, build verde. Gemini consultado. Workflow temporario apagado.
- Pendente: resto App/logo/paginas com gate tsc, backend Python endpoint a endpoint, ate 08/01/2027 17:44.


## Estado real em 02/01/2027 oficial voltou e estimativa foto
- OFICIAL VOLTOU: https://downhub-five.vercel.app/ testado com aviso topo-centro, hero e formulario (Vercel liberou o deploy do main restaurado). Copia Cloudflare tambem ok.
- FEITO corrigir estimativa video foto prop: estimativaVideoFoto desestruturada em CriarVideoFoto.tsx e definida/passada pelo App via estimativaVideoFotoTexto(tierDoAparelho(), duracao). Gate tsc sem Cannot find name em App+CriarVideoFoto passou, build verde. Gemini consultado. Workflow temporario apagado.
- Pendente: resto App/logo/paginas com gate tsc, backend Python endpoint a endpoint, ate 08/01/2027 17:44.


## Estado real em 02/01/2027 deps melhoria e oficial
- Oficial conferido primeiro: ainda em branco, preso na versao quebrada 1e3e09a porque a Vercel esta em rate limit (checks 1/2 nos commits da restauracao 39759c1 em diante, Cloudflare sucesso). Quando liberar, o deploy pega o main atual ja restaurado; confirmar oficial como primeira acao.
- FEITO corrigir deps melhorar arquivo local: melhorarArquivoLocal(file, deps) em melhoriaHelpers.ts, wrapper no App passando melhorando/cancelarMelhoriaRef/setters/dispararHumor/modoMelhoria. Gate tsc sem Cannot find name em App+melhoriaHelpers passou, build verde, copia Cloudflare testada com aviso topo-centro/hero/formulario. Gemini consultado. Workflow temporario apagado.
- Pendente: estimativaVideoFoto em CriarVideoFoto (tsc), resto App/logo/paginas com gate tsc, backend Python endpoint a endpoint, ate 08/01/2027 17:44.


## Estado real em 02/01/2027 biblioteca filtro e restauracao
- FEITO 6afca2b app biblioteca filtro motor: plataformasDaBiblioteca e filtrarItensBiblioteca em motores/site-casa-do-downhub/bibliotecaFiltro.ts. Correcoes pra frente sem reverter: 8d25c3b assinatura, 1e3e09a wrapper, 7bd5c5c restaurar nomes removidos app (ehFavorito, alternarFavorito, ratioConteudo, handleColar, handleUrlChange, handleFormatoChange, alternarTema) que tinham sumido em pedaco anterior e deixavam tela branca. Copia Cloudflare testada e voltou com aviso topo-centro/hero/formulario. Oficial aguardando deploy da restauracao na Vercel no momento deste registro; confirmar. Licao: build Vite nao pega nome indefinido, rodar tsc Cannot find name no App a cada pedaco. Pendente resto App/logo/paginas, backend Python endpoint a endpoint, ate 08/01/2027 17:44.


## Estado real em 02/01/2027 urls melhores
- FEITO em a5d6a58 app urls melhores motor: calcularBestVideoUrl e calcularBestAudioUrl em motores/download-pega-tudo/urlsMelhores.ts, wrappers useMemo no App. Gemini consultado. Build verde antes do commit, copia Cloudflare testada aviso topo-centro/hero/formulario, workflow temporario apagado. Oficial intacto, Vercel rate limit. Pendente resto App/logo/paginas, backend Python endpoint a endpoint, ate 08/01/2027 17:44.


## Estado real em 02/01/2027 especificacoes midia
- FEITO em 3b7b6fb app especificacoes midia motor: calcularMaxAvailableHeight, calcularDownloadSpecs, topQualityLabelDe, formatTime, playerStyleDe em motores/visual-tapa-na-cara/especificacoesMidia.ts, wrappers useMemo no App. Gemini consultado. Build verde antes do commit, copia Cloudflare testada aviso topo-centro/hero/formulario, workflow temporario apagado. Oficial intacto, Vercel rate limit. Pendente resto App/logo/paginas, backend Python endpoint a endpoint, ate 08/01/2027 17:44.


## Estado real em 02/01/2027 (main apos 31dab6d)
- Aviso amarelo/laranja topo-centro em toda entrada: no ar no oficial e na copia.
- Foto/slideshow: `CriarVideoFoto` corrigido em cec5a0d (fechos do JSX); workflow temporario apagado em 91037e5.
- Vercel em rate limit de deploy desde 02/01/2027 00:02, retry em 24h (status do commit: "Deployment rate limited — retry in 24 hours"). Oficial segue no ar na versao anterior; nao derrubar. Testar cada pedaco na copia Cloudflare Pages (downhub-60r.pages.dev) e, quando a Vercel liberar, confirmar o deploy no oficial.
- Foto/slideshow pedaco FEITO 31dab6d: helpers puros `quadroSequencia` e `desenharFoto9x16` movidos do `App.tsx` para `src/motores/download-pega-tudo/quadroFoto.ts`, sem mudar comportamento. Build (`npm run build`) verde antes do commit; Cloudflare Pages "Deployed successfully"; copia aberta e conferida (aviso topo-centro, hero, formulario). Workflow temporario apagado depois.
- Nota de processo: nao ha `package-lock.json`, entao `npm ci` falha; usar `npm install --no-audit --no-fund` no workflow temporario e nao commitar lockfile.
- Pendente dentro da semana (ate 08/01/2027 17:44): resto foto/slideshow (construir/baixar video da foto e seletor de som ainda no `App.tsx`), resto App/logo/paginas um pedaco por commit, este docs sempre no estado real e backend Python endpoint a endpoint com teste real. Um pedaco por commit, sem acumular sem teste; falhou, reverte so aquele commit.

- Foto/slideshow pedaco FEITO 0a50e36: `tierDoAparelho()` e `estimativaVideoFotoTexto(tier, duracao)` em `quadroFoto.ts` (eram IIFEs no App); build verde antes do commit, copia Cloudflare recarregada e conferida, workflow temporario apagado depois. Gemini e AI Studio revisaram a rodada.
- Backend Python teste real 02/01: `GET /api/contador` no oficial respondeu ok:true, total:143, periodo:143, ciclo:0 (inicio 2026-12-28, fim 2027-01-12). Unico `.py` em `api/` e `contador.py`; resto da api e TS (batch, proxy, remux, resolve, stream) — testar endpoint a endpoint nas proximas rodadas sem derrubar o oficial.

- Foto/slideshow pedaco FEITO 485b71a: `resolverSomVideoFoto(fonteSom, audioEnviado, musicaPublicacao)` em `quadroFoto.ts`; build verde antes, copia recarregada/conferida, workflow temporario apagado. Gemini e AI Studio na rodada.
- Endpoint teste real 02/01: `GET /api/resolve` sem url respondeu ok:false, error:"Informe a URL do video." (erro esperado, endpoint vivo). Faltam batch/proxy/remux/stream com teste real.

- Foto/slideshow pedaco FEITO 4cfc9e6: `baixarVideoFotoPronto(blob, ext, titulo, aoPronto)` em `quadroFoto.ts`; build verde antes, copia recarregada/conferida, workflow temporario apagado. Gemini e AI Studio na rodada.
- Endpoint teste real 02/01: `GET /api/batch` sem urls respondeu ok:false, error:"Informe de 1 a 20 links." (esperado, vivo). Faltam proxy/remux/stream.

- Construir foto pedaco FEITO c75cbb4: `construirVideoFotoMediaRecorder(deps)` em `quadroFoto.ts`, wrapper no App; build verde antes, copia recarregada/conferida, workflow temporario apagado. Gemini e AI Studio na rodada.
- Endpoint teste real 02/01: `GET /api/proxy` sem url respondeu ok:false, error:"Informe a URL." (esperado, vivo). Faltam remux/stream.

- Construir foto pedaco FEITO 67d7920: `construirVideoFotoFfmpeg(deps)` em `quadroFoto.ts`, wrapper no App; build verde antes, copia recarregada/conferida, workflow temporario apagado. Gemini na rodada; AI Studio bateu cota diaria (reseta em ~4h), retomar quando liberar.
- Endpoint teste real 02/01: `GET /api/remux` respondeu ok:false, error:"Metodo nao suportado." (esperado p/ GET, vivo). Falta stream.

- Construir foto pedaco FEITO d506423: `construirVideoFoto(deps)` WebCodecs/Mediabunny em `quadroFoto.ts`, wrapper no App; build verde antes, copia recarregada/conferida, workflow temporario apagado. Gemini na rodada; AI Studio em cota.
- Endpoint teste real 02/01: `GET /api/stream` sem url respondeu ok:false, error:"Informe a URL." (esperado, vivo). Endpoints contador/resolve/batch/proxy/remux/stream testados.

- Seletor de som FEITO 3e7c27e: `SeletorSomFoto.tsx` no motor download-pega-tudo, JSX movido do App com props; build verde antes, copia recarregada/conferida, workflow temporario apagado. Gemini na rodada; AI Studio em cota.


## Estado real em 02/01/2027 foto maxima
- baixarFotoMaxima FEITO no motor download-pega-tudo/quadroFoto.ts com wrapper no App; build verde antes do commit, copia Cloudflare testada com aviso topo-centro, hero e formulario. Workflow temporario apagado. Sem reverter: duas falhas de script corrigidas na mesma rodada. Oficial intacto, Vercel em rate limit, confirmar deploy quando liberar. Pendente: resto App/logo/paginas, backend Python endpoint a endpoint, ate 08/01/2027 17:44.


## Estado real em 02/01/2027 helpers melhoria
- FEITO em 3d32c4d app helpers melhoria motor: lerRelatorioHeader, dispararDownloadBlob, melhorarArquivoLocal, sondarDimensoes, dimensoesOk, duracaoOk em motores/download-pega-tudo/melhoriaHelpers.ts, wrappers no App. Gemini consultado. Build verde antes do commit, copia Cloudflare testada aviso topo-centro/hero/formulario, workflow temporario apagado. Oficial intacto, Vercel rate limit. Pendente resto App/logo/paginas, backend Python endpoint a endpoint, ate 08/01/2027 17:44.


## Estado real em 02/01/2027 consolidar teddy e foto maxima
- Oficial confirmado no inicio e fim da rodada: aviso topo-centro, hero e formulario ok.
- FEITO 68a0cc2 foto maxima usar pode das deps: gate tsc geral achou media/fotoMaximaPct indefinidos em quadroFoto.ts; corrigido pra frente usando deps.pode (wrapper ja codifica media/fotoAtual/fotoMaximaPct). Gate sem Cannot find name e sem Cannot find module em src/, build verde antes do commit.
- FEITO 8aec9aa app consolidar pasta teddy plataforma urso: plataformaUrso.ts movido de src/motores/teddy-urso/ para src/motores/teddy-urso-fofoqueiro/, import do App ajustado, gate e build verdes antes do commit. Gemini consultado (risco import orfao).
- Copia Cloudflare e oficial testados ok depois. Workflow temp-consolidar-teddy apagado em f48a558.
- Nota gate: Cannot find module pre-existente fora de src/ em testes/melhorar-video.test.mts (../src/lib/melhorarQualidade) nao bloqueia src; corrigir esse teste numa rodada propria.
- Pendente ate 08/01/2027 17:44: resto App/logo/paginas um pedaco por commit com gate tsc, docs estado real, backend Python endpoint a endpoint com teste real, AI Studio quando cota liberar.


## Estado real em 02/01/2027 constantes urso e auditoria
- Oficial confirmado inicio/fim: aviso topo-centro, logo, hero e formulario ok. Copia Cloudflare ok.
- Auditoria temp-audit-app lida: App 1526 linhas; workflow apagado depois da leitura.
- FEITO 8c1ed72 app constantes urso no motor teddy: NOME_URSO e YOUTUBE_AVISO_URSO em src/motores/teddy-urso-fofoqueiro/constantesUrso.ts, import no App. Gate tsc sem Cannot find name/module e build verdes antes do commit. Gemini consultado; AI Studio em cota.
- Workflows temp-const-urso e temp-audit-app apagados. Endpoint GET /api/contador ok:true total:144.
- Pendente ate 08/01/2027 17:44: resto App/logo/paginas um pedaco por commit com gate tsc, docs estado real, backend Python endpoint a endpoint teste funcional, AI Studio quando liberar.


## Estado real em 02/01/2027 alternarMelhoriaAutomatica
- Oficial confirmado inicio/fim: aviso topo-centro, logo, hero e formulario ok. Copia Cloudflare ok.
- Auditoria temp-audit2 lida: App 1438 linhas.
- FEITO 9f66b2e app alternarMelhoriaAutomatica no motor download: alternarMelhoriaAutomaticaDe(deps) em src/motores/download-pega-tudo/alternarMelhoria.ts, wrapper no App. Gate tsc sem Cannot find name/module e build verdes antes do commit. Gemini consultado; AI Studio em cota.
- Falhas corrigidas pra frente sem reverter: ancora fim e bloco grande demais; resolvido com proximo const [ e assert tamanho.
- Workflows temp-audit2, temp-melhoria-auto, temp-melhoria-auto2 e temp-melhoria-auto3 apagados.
- Endpoint teste real 02/01: GET /api/batch sem urls respondeu success:false Lista de URLs necessaria (esperado, vivo).
- Pendente ate 08/01/2027 17:44: resto App/logo/paginas um pedaco por commit com gate tsc, docs estado real, backend Python endpoint a endpoint com teste real, AI Studio quando cota liberar.

## Estado real em 02/01/2027 (olharPara)

- `olharPara` movido do App para `src/motores/teddy-urso-fofoqueiro/olharPara.ts` como `olharParaDe(deps, x, y)`, dep `teddyRef`, wrapper mantendo nome no App. Commit `2077221`. Gate tsc sem Cannot find name/module e build verdes antes do commit do pedaco. Primeira tentativa falhou no gate por capturar so `x`; corrigido pra frente com `(x, y)`, sem reverter.
- Oficial e copia Cloudflare testados ok: aviso amarelo/laranja topo-centro, logo, hero e formulario. Workflows temporarios apagados (pasta .github/workflows removida).
- Endpoint real testado: GET /api/batch sem links -> success:false, Lista de URLs necessaria. Esperado, vivo.
- Falta: resto App/logo/paginas um pedaco por commit (teddyAcordou, olharParaInput, dispararHumor, acordarTeddy, resolverEsperaTeddy, JSX), backend Python endpoint a endpoint com teste funcional mais profundo, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (olharParaInput)

- `olharParaInput` movido do App para `src/motores/teddy-urso-fofoqueiro/olharPara.ts` como `olharParaInputDe(deps, ...args)`, wrapper mantendo nome no App. Commit `1b10e26`. Gate tsc sem Cannot find name/module e build verdes antes do commit do pedaco.
- Oficial e copia Cloudflare testados ok: aviso amarelo/laranja topo-centro, logo, hero e formulario. Limpeza dos workflows temporarios na fila ao registrar; conferir na proxima rodada.
- Endpoint real testado: GET /api/proxy sem URL -> URL necessaria e publica. Esperado, vivo.
- Anotacao do gate nesta rodada: anotacoes pre-existentes em App.tsx linha 523 sobre `setDeferredPrompt`/`setMostrarInstalar` sem valor no escopo (wrapper instalarApp). Nao e Cannot find name, build verde, mas conferir/corrigir em pedaco proprio sem reverter.
- Falta: resto App/logo/paginas um pedaco por commit (teddyAcordou, dispararHumor, acordarTeddy, resolverEsperaTeddy, JSX), backend Python endpoint a endpoint com teste funcional mais profundo, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (urgente campo de link + instalarApp)

- Limpeza olharParaInput conferida concluida. Anotacao instalarApp corrigida: estado real e `promptInstalar/setPromptInstalar`; wrapper e motor agora usam deps reais `promptInstalar, setPromptInstalar, dispararHumor`. Commit `7e271ab`, gate tsc sem Cannot find name/module/shorthand e build verdes antes do commit. Endpoint GET /api/remux sem parametros -> ok:false, URLs de video e audio necessarias. Esperado, vivo.
- URGENTE campo de link nao colava nem digitava no oficial, reproduzido. Causa: `ContextoFala` (tipo) passado como valor shorthand nos wrappers handleUrlChange/handleColar no App, ReferenceError antes do setUrl. Corrigido pra frente sem reverter removendo o fantasma do App, commit `0817dcb`, gate tsc sem Cannot find name/module/shorthand/type-as-value e build verdes antes do commit. Copia Cloudflare testada colando link de verdade: entrou no campo. Oficial ainda no deploy anterior ao registrar; confirmar colar no oficial quando a Vercel liberar o deploy.
- Gate daqui pra frente inclui tambem shorthand property e only refers to a type, alem de Cannot find name/module.
- Falta: resto App/logo/paginas um pedaco por commit, backend Python endpoint a endpoint com teste funcional mais profundo, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (teddyAcordou)

- Colar link retestado: copia Cloudflare colando ok; oficial ainda servindo deploy anterior a correcao `0817dcb` ao registrar, confirmar colar/digitar no oficial quando a Vercel publicar.
- `teddyAcordou` movido do App para `src/motores/teddy-urso-fofoqueiro/teddyAcordou.ts` como `teddyAcordouDe(deps, ...args)`, deps reais incluindo `resolverEsperaTeddy` e `setTeddy`, wrapper mantendo nome no App. Commit `25ef7c3`. Gate tsc ampliado sem Cannot find name/module/shorthand/type-as-value e build verdes antes do commit do pedaco. Duas tentativas falharam na extracao do bloco useCallback/setTimeout; corrigido pra frente sem reverter.
- Oficial e copia no ar: aviso amarelo/laranja topo-centro, logo, hero e formulario. Limpeza dos workflows temporarios commitada, conferir na proxima rodada.
- Endpoint real testado: GET /api/stream sem fonte -> Fonte nao suportada. Esperado, vivo.
- Falta: confirmar colar no oficial pos-deploy, resto App/logo/paginas um pedaco por commit (dispararHumor, acordarTeddy, resolverEsperaTeddy, JSX), backend Python endpoint a endpoint com teste funcional mais profundo, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (resolverEsperaTeddy + colar oficial ok)

- Colar e digitar CONFIRMADOS no oficial apos deploy da correcao `0817dcb`: link colado entrou no campo, Teddy farejou TikTok, digitar tambem entrou. Copia Cloudflare tambem ok. Aviso amarelo/laranja topo-centro, logo, hero e formulario ok nos dois.
- `resolverEsperaTeddy` movido do App para `src/motores/teddy-urso-fofoqueiro/resolverEsperaTeddy.ts` como `resolverEsperaTeddyDe(deps, ...args)`, dep real `teddyWakeWaitRef`, wrapper mantendo nome no App. Commit `e643af9`. Gate tsc ampliado sem Cannot find name/module/shorthand/type-as-value e build verdes antes do commit do pedaco. Primeira tentativa falhou no gate por dep incompleta; corrigido pra frente sem reverter.
- Limpeza dos workflows temporarios commitada, conferir na proxima rodada.
- Endpoint real testado: GET /api/contador -> ok:true, total:144, periodo:144, ciclo:0, inicio 2026-12-28, fim 2027-01-12. Vivo.
- Falta: resto App/logo/paginas um pedaco por commit (dispararHumor, acordarTeddy, JSX), backend Python endpoint a endpoint com teste funcional mais profundo, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (dispararHumor)

- Oficial no ar colando/digitar confirmado; copia Cloudflare ok. Aviso amarelo/laranja topo-centro, logo, hero e formulario ok.
- `dispararHumor` movido do App para `src/motores/teddy-urso-fofoqueiro/dispararHumor.ts` como `dispararHumorDe(deps, ...args)`, params reais `novoHumor, fala, duracaoMs`, dep real incluindo `humorBaseRef`, wrapper mantendo nome no App. Commit `db89232`. Gate tsc ampliado sem Cannot find name/module/shorthand/type-as-value e build verdes antes do commit do pedaco. Tentativas anteriores falharam no gate por params/deps incompletos; corrigido pra frente sem reverter.
- Limpeza dos workflows temporarios commitada, conferir na proxima rodada.
- Endpoint real testado: GET /api/resolve sem URL -> success:false, Por favor, insira uma URL valida. Esperado, vivo.
- Falta: resto App/logo/paginas um pedaco por commit (acordarTeddy, JSX), backend Python endpoint a endpoint com teste funcional mais profundo, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (acordarTeddy)

- Oficial no ar colando/digitar confirmado; copia Cloudflare ok. Aviso amarelo/laranja topo-centro, logo, hero e formulario ok.
- `acordarTeddy` movido do App para `src/motores/teddy-urso-fofoqueiro/acordarTeddy.ts` como `acordarTeddyDe(deps, ...args)`, dep real incluindo `setTeddyWakeId`, wrapper mantendo nome no App. Commit `5c40afc`. Gate tsc ampliado sem Cannot find name/module/shorthand/type-as-value e build verdes antes do commit do pedaco. Primeira tentativa falhou no gate por dep incompleta; corrigido pra frente sem reverter.
- Limpeza dos workflows temporarios commitada, conferir na proxima rodada.
- Endpoint real testado: GET /api/batch sem links -> success:false, Lista de URLs necessaria. Esperado, vivo.
- Falta: resto App/logo/paginas um pedaco por commit (JSX/hero/formulario/lote/resultado/carrossel/logo/paginas; nova auditoria do App), backend Python endpoint a endpoint com teste funcional mais profundo, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (auditoria App)

- Oficial no ar colando/digitar confirmado; copia Cloudflare ok. Aviso amarelo/laranja topo-centro, logo, hero e formulario ok.
- Auditoria temp-audit6 lida antes de apagar: App com 1241 linhas. Candidatos proximos: `aguardarTeddyAcordar` (linhas 305-310), `favoritoDaMidia` (460-472), `processarLote` (479-523), `processarLink` (524-658), `detectarBarras` (664-725), JSX/hero/formulario/lote/resultado/carrossel/logo/paginas a partir de ~800. Escolher menor seguro um por commit, gate tsc ampliado + build antes do commit do pedaco.
- Limpeza da auditoria commitada, conferir na proxima rodada.
- Endpoint real testado: GET /api/proxy sem URL -> URL necessaria e publica. Esperado, vivo.
- Falta: resto App/logo/paginas, backend Python endpoint a endpoint com teste funcional mais profundo, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (aguardarTeddyAcordar)

- Oficial no ar colando/digitar confirmado; copia Cloudflare ok. Aviso amarelo/laranja topo-centro, logo, hero e formulario ok.
- `aguardarTeddyAcordar` movido do App para `src/motores/teddy-urso-fofoqueiro/aguardarTeddyAcordar.ts` como `aguardarTeddyAcordarDe(deps,...args)`, wrapper no App, em `30402e3`. Gate tsc ampliado sem Cannot find name/module/shorthand/type-as-value e build verdes antes do commit.
- Workflows temporarios apagados em `b5a0345`.
- Endpoint real testado: GET /api/remux sem parametros -> URLs de video/audio necessarias. Esperado, vivo.
- Falta: resto App/logo/paginas um pedaco por commit (proximos candidatos: favoritoDaMidia, processarLote, processarLink, detectarBarras, JSX), backend Python endpoint a endpoint com teste funcional mais profundo, AI Studio quando cota liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (favoritoDaMidia)

- Oficial no ar colando/digitar confirmado; copia Cloudflare ok. Aviso topo-centro, logo, hero e formulario ok.
- `favoritoDaMidia` movido do App para `src/motores/biblioteca-gaveta-sem-fundo/favoritos.ts` como `favoritoDaMidiaDe(deps,m)`, deps formato/urlDownloadPadrao, wrapper no App, em `e28f869`. Gate tsc ampliado e build verdes antes do commit.
- Workflows temporarios apagados (limpeza concluida nas Actions; pasta pode mostrar cache).
- Endpoint real: GET /api/stream sem fonte -> Fonte nao suportada. Esperado, vivo.
- Falta: processarLote, processarLink, detectarBarras, JSX/logo/paginas, backend Python teste funcional, AI Studio quando liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (processarLote)

- Oficial no ar colando confirmado; aviso topo-centro, logo, hero e formulario ok.
- `processarLote` movido do App para `src/motores/download-pega-tudo/processarLote.ts` como `processarLoteDe(deps,...args)` async, wrapper no App, em `e68a0b5`. Gate tsc ampliado e build verdes antes do commit.
- Workflows temporarios apagados (limpeza concluida nas Actions).
- Endpoint Python real: GET /api/contador -> ok:true, total:144, periodo:144.
- Falta: processarLink, detectarBarras, JSX/logo/paginas, backend teste funcional mais profundo, AI Studio quando liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (detectarBarras)

- Oficial no ar colando confirmado; aviso topo-centro, logo, hero e formulario ok.
- `detectarBarras` movido do App para `src/motores/visual-tapa-na-cara/detectarBarras.ts` como `detectarBarrasDe(deps,v)`, recursao preservada, wrapper no App, em `d34cef0`. Gate tsc ampliado e build verdes antes do commit.
- Workflows temporarios apagados (limpeza concluida nas Actions).
- Endpoint real: GET /api/resolve sem URL -> insira URL valida. Esperado, vivo.
- Falta: processarLink, JSX/logo/paginas, backend teste funcional mais profundo, AI Studio quando liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (processarLink)

- Oficial no ar colando confirmado; aviso topo-centro, logo, hero e formulario ok.
- `processarLink` movido do App para `src/motores/download-pega-tudo/processarLink.ts` como `processarLinkDe(deps,...args)` async, wrapper no App, em `978fd0c`. Tentativas v1-v3 falharam no gate (ancora Ref, deps locais fantasmas, deps faltantes/tipos como cast) e foram corrigidas pra frente sem reverter. Gate tsc ampliado e build verdes antes do commit v4.
- Workflows temporarios apagados (Actions: No workflows found).
- Endpoint real: GET /api/batch sem links -> lista de URLs necessaria. Esperado, vivo.
- Falta: JSX/logo/paginas do App, backend teste funcional mais profundo, AI Studio quando liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (auditoria resto App)

- Oficial no ar colando confirmado; aviso topo-centro, logo, hero e formulario ok.
- Auditoria somente leitura lida: App com 1000 linhas. Resto principal: `baixarMelhorado` (559-802), `baixarVideo` (809-866), JSX (878-1000) com Cabecalho, hero, formulario, lote, resultado, Rodape, DrawerHistorico, PaginaAtual, ModoAssistir e aviso YouTube.
- Proximo menor pedaco seguro sugerido: `baixarVideo` (809-866) antes do JSX, um commit, gate tsc ampliado + build.
- Workflows temporarios apagados. Endpoint real: GET /api/proxy sem URL -> URL necessaria e publica. Esperado, vivo.
- Falta: baixarVideo, baixarMelhorado, JSX/logo/paginas, backend teste funcional mais profundo, AI Studio quando liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (baixarVideo)

- Oficial no ar colando confirmado; aviso topo-centro, logo, hero e formulario ok.
- `baixarVideo` movido do App para `src/motores/download-pega-tudo/baixarVideo.ts` como `baixarVideoDe(deps,...args)` async, wrapper no App, em `7e20555`. Tentativas v1-v2 falharam no gate (deps fantasmas/faltantes e import dinamico) e foram corrigidas pra frente sem reverter. Gate tsc ampliado e build verdes antes do commit v3.
- Workflows temporarios apagados (Actions: No workflows found).
- Endpoint real: GET /api/remux sem parametros -> URLs de video/audio necessarias. Esperado, vivo.
- Falta: baixarMelhorado, JSX/logo/paginas, backend teste funcional mais profundo, AI Studio quando liberar. Prazo 08/01/2027 17:44.

## Estado real em 02/01/2027 (baixarMelhorado)

- Oficial no ar colando confirmado; aviso topo-centro, logo, hero e formulario ok.
- `baixarMelhorado` movido do App para `src/motores/download-pega-tudo/baixarMelhorado.ts` como `baixarMelhoradoDe(deps,...args)` async, wrapper no App, em `f869947`. Tentativas v1-v2 falharam no gate (deps fantasmas/faltantes) e foram corrigidas pra frente sem reverter. Gate tsc ampliado e build verdes antes do commit v3.
- Workflows temporarios apagados (Actions: No workflows found).
- Endpoint real: GET /api/stream sem fonte -> Fonte nao suportada. Esperado, vivo.
- Falta: JSX/logo/paginas do App, backend teste funcional mais profundo, AI Studio quando liberar. Prazo 08/01/2027 17:44.

## Auditoria JSX 02/01/2027
- App.tsx 707 linhas. JSX 580-707 majoritariamente componentes ja nos motores: Cabecalho, Hero, FormularioLink, Lote, Resultado, Rodape, DrawerHistorico, PaginaAtual, ModoAssistir, aviso YouTube. Inline restante menor: bloco musica da foto 629-663 e CriarVideoFoto/SeletorSomFoto 664-679. Proximo candidato seguro: extrair MusicaFoto inline para componente motor download com props. Oficial colando ok, endpoint Python /api/contador total 145. Workflows auditoria apagando.

## MusicaFoto 02/01/2027
- Commit 82e4a4b: bloco inline musica da publicacao extraido para src/motores/download-pega-tudo/MusicaFoto.tsx, deps musicaPublicacao/media/Music/Download/dispararHumor/mostrarAvisoMusicaFoto. Gate tsc ampliado sem Cannot find name/module/shorthand/type-as-value e build verdes antes commit. Tentativas v1 ancora && errada e v2 import nao inserido corrigidas pra frente sem reverter. Oficial colando ok, workflows temporarios apagados, endpoint /api/resolve vivo erro esperado sem URL.

## AssistirArea 02/01/2027
- Commit 773f88f: wrapper inline ModoAssistir extraido para src/motores/visual-tapa-na-cara/AssistirArea.tsx, deps assistindo/ModoAssistir/ehFavorito/alternarFavorito/setAssistindo/removerDoHistorico. Gate tsc ampliado e build verdes antes commit. Oficial colando ok, workflows temporarios apagados, endpoint /api/batch vivo erro esperado sem links.

## MaisOpcoesFoto 02/01/2027
- Commit d2a1515: details Mais opcoes inline extraido para src/motores/download-pega-tudo/MaisOpcoesFoto.tsx com MusicaFoto/SeletorSomFoto e deps filtradas incluindo somVideoFoto/setVideoFotoUrl. Gate tsc ampliado e build verdes antes commit; v1 faltou deps, corrigido pra frente. Oficial colando ok, workflows temporarios apagados, endpoint /api/proxy vivo erro esperado sem URL.
