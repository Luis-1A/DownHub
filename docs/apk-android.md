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

## APK Android — baixar direto pelo site

O site tem o botão **"Baixar APK"** (na seção "Leve o DownHub com você 🐻"),
que aponta para o arquivo da release do GitHub:

```
https://github.com/Luis-1A/DownHub/releases/latest/download/downhub.apk
```

O APK é gerado com o **Capacitor** (embrulha o site já construído num app
Android nativo, sem reescrever nada), pacote `com.downhub.app`, versão 1.0,
ícone do urso. É um APK **debug (não assinado)**: no celular Android, abra
o arquivo e permita "instalar de fontes desconhecidas" para o
navegador/gerenciador de arquivos. Um APK de **release assinado** (para a
Play Store) é um passo separado: precisa de um keystore, que só o Luis pode
criar/guardar — nunca commitar keystore ou senha no repositório.

Para publicar uma versão nova do APK: gere o APK (pelo Actions, abaixo, ou
localmente), crie uma Release no GitHub e anexe o arquivo com o nome
exato `downhub.apk`. O botão do site passa a baixar a versão nova
automaticamente, sem mudar código.

### Gerar o APK pelo GitHub Actions (caminho recomendado)

O workflow `.github/workflows/build-apk.yml` faz: build do site (Vite) →
gera os PNGs do urso → Capacitor init/add android → sync → Gradle
`assembleDebug` → APK como artefato. Para rodar:

1. Abra a aba **Actions** do repositório no GitHub.
2. Escolha **Build APK Android (DownHub)** → **Run workflow**.
3. Baixe o artefato `downhub-apk` — dentro está o `app-debug.apk`.
4. Renomeie para `downhub.apk` e anexe numa Release do GitHub.

> **Atenção:** o arquivo `.github/workflows/build-apk.yml` ainda precisa
> ser criado pela interface web do GitHub (Add file → Create new file,
> com o conteúdo no fim deste documento). A integração do GitHub usada
> pelo agente não tem permissão para criar arquivos de workflow pela API
> (erro 403). Sem esse arquivo no repo, a aba Actions não mostra o
> workflow.

### Gerar o APK localmente (Android Studio ou linha de comando)

```bash
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init DownHub com.downhub.app --web-dir=dist
npx cap add android
python3 scripts/generate-bear-png.py   # ícones do urso em PNG
# ícones do urso como ícone do app:
#   copiar bear-512.png redimensionado para
#   android/app/src/main/res/mipmap-*/ic_launcher.png (48/72/96/144/192)
#   e para mipmap-xxxhdpi/ic_launcher_foreground.png (432)
npx cap sync
cd android && ./gradlew assembleDebug
# APK em: android/app/build/outputs/apk/debug/app-debug.apk
```

> **Bloqueio conhecido (11/12/2026):** compilar localmente nesta VM não
> funciona — o Gradle precisa conversar com o seu daemon por TCP local
> (loopback) e o sandbox bloqueia conexões TCP de processos Java
> (`other_tcp` negado; testado com um servidor/cliente Java mínimo em
> `127.0.0.1`, enquanto o mesmo teste em Python funciona). O daemon
> sobe, escuta na porta, mas o cliente nunca consegue falar com ele
> ("Could not dispatch a message to the daemon"). Se o Luis liberar a
> permissão de rede direta nas configurações do Muse, o build local
> passa a funcionar. Até lá, use o GitHub Actions.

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
