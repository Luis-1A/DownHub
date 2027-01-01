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
