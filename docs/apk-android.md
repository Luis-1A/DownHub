# Aplicativo DownHub: PWA + APK Android

O mascote do DownHub é o **urso** — ele é o ícone do app e quem avisa
quando o YouTube não está funcionando.

## O que já funciona neste PR (PWA instalável)

- `public/manifest.webmanifest` — nome, cores, `display: standalone` e o
  ícone do urso (`/icons/bear.svg`, que também serve como `maskable`).
- `public/sw.js` — service worker: cache do app shell, **nunca** cacheia
  `/api/*` (resolução e download sempre vão para a rede).
- `src/main.tsx` — registra o service worker ao carregar o site.
- `index.html` — link do manifest, `theme-color` e `apple-touch-icon`.
- Botão **"Instalar app"** no site: usa o evento `beforeinstallprompt`
  do navegador (Chrome/Edge no Android e no computador). No iPhone, o
  Safari não mostra esse botão: é só tocar em Compartilhar →
  "Adicionar à Tela de Início".

Depois de instalado, o DownHub abre como aplicativo, com o ícone do urso
na tela inicial, sem a barra do navegador.

## Ícone do urso (PNG 192/512)

O ícone é o urso do site (mesmo pelo marrom `#b98259`, focinho claro
`#f3d9bd` e cachecol de mel `#ffbd59`), desenhado em
`public/icons/bear.svg`.

Os PNGs `bear-192.png` e `bear-512.png` (exigidos por algumas lojas e
pelo instalador do Android) **não entram no PR como arquivos**, porque o
upload pelo conector do GitHub só aceita texto. Para gerá-los, basta rodar:

```bash
python3 scripts/generate-bear-png.py
```

O workflow de APK abaixo já roda esse script sozinho antes do build,
então o APK sai com o ícone do urso sem nenhum passo manual.

## APK Android (caminho documentado — pendente de 1ª build)

Não existe APK pronto neste PR. O caminho escolhido é o **Capacitor**
(embrulha o site já construído num app Android nativo, sem reescrever
nada):

```bash
npm run build
npm install @capacitor/core @capacitor/cli
npx cap init DownHub com.downhub.app --web-dir=dist
npx cap add android
python3 scripts/generate-bear-png.py   # ícones do urso em PNG
npx cap sync
# abrir no Android Studio e gerar o APK, ou:
cd android && ./gradlew assembleDebug
# APK em: android/app/build/outputs/apk/debug/app-debug.apk
```

### Gerar o APK pelo GitHub Actions (sem Android Studio)

O workflow `.github/workflows/build-apk.yml` faz exatamente esses passos
e deixa o APK como artefato da execução. Para rodar:

1. Abra a aba **Actions** do repositório no GitHub.
2. Escolha **Build APK Android (DownHub)** → **Run workflow**.
3. Baixe o artefato `downhub-apk` — dentro está o `app-debug.apk`.
4. No celular Android, abra o APK e permita "instalar de fontes
   desconhecidas" para o navegador/gerenciador de arquivos.

> **Honestidade:** esse workflow **não foi testado em CI neste PR**
> (nenhuma execução do Actions foi feita). Ele pode precisar de ajuste
> na primeira execução — versão do Java/Gradle, por exemplo. Se falhar,
> o log do Actions mostra o passo exato. O APK de **release assinado**
> (para publicar na Play Store) também é um passo separado: precisa de
> um keystore, que só o Luis pode criar/guardar — nunca commitar keystore
> ou senha no repositório.

## Reativar o YouTube um dia

O código do YouTube não foi apagado (ver `YOUTUBE_DESATIVADO` em
`src/App.tsx` e o gate em `api/resolve.ts` / `server.ts`). Quando o
YouTube voltar a funcionar, é só desligar a flag e devolver o YouTube
aos destaques.

## Conteúdo do workflow (para adicionar manualmente)

> O arquivo `.github/workflows/build-apk.yml` **não entrou neste PR**
> porque a integração do GitHub usada pelo agente não tem permissão para
> criar arquivos de workflow pela API (erro 403). Para ativar a build por
> Actions, crie o arquivo com o conteúdo abaixo (pela interface web do
> GitHub: Add file → Create new file) ou rode os passos da seção anterior
> no Android Studio.

```yaml
# Build do APK Android do DownHub (via Capacitor). Disparo MANUAL
# (workflow_dispatch) pela aba Actions do GitHub.
name: Build APK Android (DownHub)

on:
  workflow_dispatch:

jobs:
  apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - name: Java 17 (Gradle)
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17
      - name: Instalar dependências e build do site
        run: |
          npm ci
          npm run build
      - name: Gerar ícones PNG do urso
        run: python3 scripts/generate-bear-png.py
      - name: Capacitor (init + Android + sync)
        run: |
          npm install @capacitor/core @capacitor/cli
          npx cap init DownHub com.downhub.app --web-dir=dist
          npx cap add android
          npx cap sync
      - name: Build APK (debug)
        run: |
          cd android
          ./gradlew assembleDebug
      - name: Publicar APK como artefato
        uses: actions/upload-artifact@v4
        with:
          name: downhub-apk
          path: android/app/build/outputs/apk/debug/app-debug.apk
```
