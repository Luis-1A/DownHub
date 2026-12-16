# DownHub 🐻🍯

Baixador de vídeos do **TikTok** e **Instagram** sem anúncios, direto no navegador.

👉 **Use agora: https://downhub-five.vercel.app/**

## O que ele faz

- Baixa vídeo do TikTok e do Instagram na **melhor qualidade real** — o sistema mede o arquivo de verdade (resolução, bitrate de vídeo e de áudio), não confia no nome do campo.
- **Áudio melhor possível**: se todos os vídeos vêm com som ruim, o DownHub junta o melhor vídeo com a faixa de áudio melhor no servidor.
- Foto também baixa: post de foto do Instagram/TikTok abre no site, com a música quando ela vem, e dá pra baixar só a foto.
- **Nunca impede de baixar** — nem que seja só a foto/capa.
- Sem anúncios, sem cadastro, sem marca d'água quando a fonte entrega limpo.

## Como funciona

- **Front**: React + Vite + TypeScript, com o urso mascote animado (ele muda conforme o período do dia).
- **Núcleo** (`nucleo/`): extratores, sonda MP4 (lê o `moov` pra medir resolução e bitrate real de áudio/vídeo), ranking de qualidade e remux por cópia de bytes — tudo em Node/TypeScript, sem dependência pesada.
- **API** (`api/`): entradas serverless da Vercel que chamam o núcleo.
- Hospedado na Vercel.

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

Regras da casa: nada de anúncio, nada de impedir download, e qualidade medida de verdade — sem prometer o que a plataforma não entrega.

## Aviso

Use só pra baixar conteúdo que você tem direito de baixar. Respeite os direitos autorais e os termos das plataformas.
