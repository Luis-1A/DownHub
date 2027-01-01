// Backend para Oracle Cloud Always Free (VM). Expoe as MESMAS rotas de api/*.ts
// usadas na Vercel, para o front no Cloudflare Pages chamar /api/* via proxy.
// Uso na VM: npm install && PORT=3000 npx tsx server-oracle.ts
// Requer yt-dlp e ffmpeg instalados no sistema (como no server.ts).
import express from 'express';
import batch from './api/batch.ts';
import contador from './api/contador.ts';
import proxy from './api/proxy.ts';
import remux from './api/remux.ts';
import resolve from './api/resolve.ts';
import stream from './api/stream.ts';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

type Handler = (req: any, res: any) => unknown;
const montar = (rota: string, handler: Handler) => {
  app.all(rota, async (req, res) => {
    try {
      await handler(req, res);
    } catch (erro) {
      console.error(rota, erro);
      if (!res.headersSent) res.status(500).json({ ok: false, erro: 'Erro interno do servidor.' });
    }
  });
};

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, servico: 'downhub-oracle', ts: new Date().toISOString() });
});
montar('/api/resolve', resolve as Handler);
montar('/api/batch', batch as Handler);
montar('/api/contador', contador as Handler);
montar('/api/proxy', proxy as Handler);
montar('/api/remux', remux as Handler);
montar('/api/stream', stream as Handler);

const porta = Number(process.env.PORT || 3000);
app.listen(porta, '0.0.0.0', () => {
  console.log(`DownHub backend Oracle ouvindo na porta ${porta}`);
});
