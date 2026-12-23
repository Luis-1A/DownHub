# DownHub 🐻🍯

Baixador de vídeos do **TikTok** e do **Instagram** sem anúncios, direto no navegador.

👉 **Use agora: https://downhub-five.vercel.app/**

## O que ele faz

- Baixa vídeo do TikTok e do Instagram na **melhor qualidade real** — o sistema mede o arquivo de verdade (resolução, bitrate de vídeo e de áudio), não confia no nome do campo.
- **Áudio melhor possível**: se todos os vídeos vêm com som ruim, o DownHub junta o melhor vídeo com a faixa de áudio melhor no servidor.
- Foto também baixa: post de foto do Instagram/TikTok abre no site, com a música quando ela vem, e dá pra baixar só a foto.
- **Nunca impede de baixar** — nem que seja só a foto/capa.
- Sem anúncios, sem cadastro, sem marca d'água quando a fonte entrega limpo.

## Como funciona

### Visão geral

```
Você cola o link
      │
      ▼
  api/resolve ──► nucleo/extractors ──► candidatos da plataforma
      │                                      │
      │                                sonda MP4 (mede
      │                                cada candidato)
      │                                      │
      │                                ranking de qualidade
      │                                      │
      ▼                                      ▼
  api/proxy  ◄──────────────  melhor arquivo escolhido
  api/remux  ◄──────────────  (ou vídeo + áudio remontados)
      │
      ▼
  download no seu aparelho
```

- **Front** (`src/`): React + Vite + TypeScript, com o urso mascote animado (ele muda conforme o período do dia: óculos de manhã, fone à tarde, acenando à noite, dormindo de madrugada).
- **API** (`api/`): entradas serverless da Vercel. Elas só recebem o pedido e chamam o núcleo.
- **Núcleo** (`nucleo/`): onde o DownHub pensa. Detalhe abaixo.
- Hospedado na Vercel. Histórico e favoritos ficam só no seu aparelho.

### O núcleo, em detalhe

O núcleo é Node/TypeScript puro, sem dependência pesada. Ele resolve um problema que a maioria dos baixadores ignora: **a plataforma mente**. O campo chamado "HD" às vezes é vídeo fraco, e o vídeo mais bonito às vezes vem com áudio de radinho. Então o núcleo não confia em nome de campo — ele mede.

**1. Extratores** (`nucleo/extractors.ts`)
Recebem o link e perguntam pra plataforma quais arquivos existem: vídeo em várias qualidades, foto, faixa de música separada. Cada resposta vira uma lista de *candidatos*.

**2. Sonda MP4**
Pra cada candidato, o núcleo baixa só o comecinho do arquivo (o `moov`, a tabela interna do MP4) e lê a verdade:
- resolução real (largura × altura);
- bitrate real de vídeo;
- bitrate real de áudio, somando o tamanho das amostras de som e dividindo pela duração da trilha.

Isso custa poucos KB por candidato, não o arquivo inteiro.

**3. Ranking de qualidade**
Cada candidato ganha uma nota:
- resolução é o que mais pesa;
- bitrate de vídeo entra como desempate;
- **áudio fraco é penalizado pesado** — abaixo de ~64 kbps a nota despenca. Vídeo bonito com som ruim perde pra vídeo um pouco menor com som limpo.

**4. Áudio melhor possível** (`nucleo/remux.ts`)
Às vezes *todos* os vídeos vêm com áudio ruim, mas a plataforma guarda uma faixa de áudio separada bem melhor. Nesse caso o núcleo junta o melhor vídeo com o melhor áudio **por cópia de bytes**: ele monta um MP4 novo reaproveitando os pedaços originais, sem recodificar e sem perder qualidade. Se qualquer coisa falhar, entrega o vídeo normal — o download nunca é bloqueado.

**5. Foto e slideshow** (`nucleo/slideshow.ts`)
Post de foto não é erro: a foto abre no site, com a música da publicação quando ela vem, e dá pra baixar só a foto. Se nem o vídeo nem a foto vierem, baixa a capa. **Nunca impede de baixar.**

**6. Entrega** (`nucleo/proxy.ts`)
O arquivo desce em streaming, sem recompressão, com suporte a pausar e retomar (Range/206).

### Regras da casa

- Nada de anúncio.
- Nada de impedir download — nem que seja só a foto/capa.
- Qualidade medida de verdade, sem prometer o que a plataforma não entrega.
- Áudio melhor possível, sempre.

## Rodando local

```bash
npm install
npm run dev
```

## Contribuindo 🤝

O código é público e ajuda é bem-vinda!

- Achou bug? Abre uma **issue** com o link que falhou.
- Quer melhorar? Faz um **fork**, mexe e manda um **pull request**.
- Ideias boas: novos extratores, melhorar o ranking de qualidade, animações do urso, acessibilidade.

## Licenças de terceiros

A montagem de vídeo de foto com música usa, conforme o aparelho:
[Mediabunny](https://github.com/Vanilagy/mediabunny) e
[@mediabunny/aac-encoder](https://github.com/Vanilagy/mediabunny)
(MPL-2.0; encoder AAC do FFmpeg, LGPL-2.1-or-later) e, como reserva,
[ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) com o core
`@ffmpeg/core` 0.12.10 (**GPL-2.0-or-later**, inclui libx264). O core é
servido em `/ffmpeg/0.12.10/` e baixado só quando essa montagem é usada.
Código-fonte correspondente: https://github.com/ffmpegwasm/ffmpeg.wasm
e https://ffmpeg.org/download.html — este repositório é público.

## Aviso

Use só pra baixar conteúdo que você tem direito de baixar. Respeite os direitos autorais e os termos das plataformas.
