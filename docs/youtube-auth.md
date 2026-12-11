# YouTube: cookies + PO Token (juntos)

O YouTube bloqueia o IP de datacenter do Vercel com o desafio
"Sign in to confirm you're not a bot". Nenhuma das duas peças sozinha
resolve de forma confiável:

- **PO Token sozinho** não contorna bloqueio por IP (aviso do próprio
  projeto bgutil).
- **Cookies sozinhos** podem ser rejeitados quando a sessão parece
  desatualizada para o bot check.

A combinação — sessão logada (cookies) + token de prova de origem
fresco (PO Token) — é o setup que realmente baixa de IP sinalizado.
O site usa os dois juntos em toda chamada do yt-dlp para YouTube
(`--cookies` + `--extractor-args youtube:po_token=web.web_player+TOKEN`),
e se a primeira tentativa cair no bot check, tenta de novo com outro
player client mantendo os cookies.

## 1. Cookies do YouTube (obrigatório para a combinação)

1. No computador, abra o YouTube logado na conta que vai usar.
2. Instale a extensão **"Get cookies.txt LOCALLY"** (Chrome Web Store).
3. Com o youtube.com aberto, clique na extensão e em **Export** — ela
   baixa um arquivo `cookies.txt` (formato Netscape).
4. Abra o arquivo num editor de texto e copie TODO o conteúdo.
5. No Vercel (projeto downhub-five → Settings → Environment Variables),
   crie `YOUTUBE_COOKIES` e cole o conteúdo copiado. Valores com
   várias linhas são aceitos. Se preferir, cole o base64 do arquivo —
   o site aceita os dois formatos.
6. Faça redeploy (ou aguarde o próximo deploy).

**Regras de segurança (importantes):**

- O cookies.txt é a sua sessão logada no Google/YouTube. Quem tiver
  esse valor pode usar a conta. **Nunca** commite no Git, **nunca**
  cole em chat, print ou PR, **nunca** suba para outro serviço.
- Os valores nunca aparecem nos logs do site nem nas respostas da API
  (só é registrado se cookies/token estão configurados ou não).
- Cookies expiram. Se o download de YouTube voltar a dar 422 depois
  de semanas funcionando, exporte o cookies.txt de novo e atualize a
  variável no Vercel.
- Se o valor vazar, revogue a sessão na conta Google
  (Conta Google → Segurança → Seus dispositivos / sessões) e gere
  um novo cookies.txt.

## 2. PO Token (recomendado junto com os cookies)

O site busca um token fresco por vídeo num servidor provedor de
PO Token, quando a variável `YTDLP_POT_PROVIDER_URL` está configurada:

- A variável deve ser a URL base do servidor, ex.:
  `http://127.0.0.1:4416` (servidor na mesma máquina) ou
  `https://pot.exemplo.com` (servidor remoto seu).
- Protocolo esperado: `POST /get_pot` com
  `{"client": "web", "videoId": "<id>"}` respondendo `{"poToken": "..."}`.
- O servidor provedor **não** está embutido neste repositório: ele
  precisa rodar fora do deploy do Vercel (na sua máquina ou num
  servidor pequeno seu) e a variável apontar para ele. O deploy do
  Vercel é serverless e não comporta um servidor desse tipo rodando
  junto.

Sem provedor configurado, o site usa `YOUTUBE_PO_TOKEN` (token
estático, formato `web.web_player+TOKEN` ou só o token) quando a
variável existe. É mais fraco — tokens são por vídeo e de vida curta —
então o provedor é o caminho recomendado.

## 3. Como saber se está funcionando

- Com cookies + provedor configurados, o download de YouTube volta a
  funcionar no site. Sem nenhum dos dois, o erro continua sendo
  "Não foi possível extrair a mídia deste link" (422).
- Nos logs do Vercel aparece só
  `YouTube auth: cookies=true po_token=true` (nunca os valores).
- Se mesmo com os dois o erro persistir, o IP pode estar com bloqueio
  mais duro: aí só proxy residencial resolve, e isso não está no
  escopo deste projeto.
