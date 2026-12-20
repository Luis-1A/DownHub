// Entrada da Vercel (/api/stream). A lógica mora no núcleo.
import { handlerStreamTikTok } from '../nucleo/tiktok-proprio.ts';
import { handlerStreamSoundCloud } from '../nucleo/soundcloud.ts';

export default async function handler(req: any, res: any) {
  const fonte = Array.isArray(req.query.fonte) ? req.query.fonte[0] : req.query.fonte;
  if (fonte === 'tiktok') return handlerStreamTikTok(req, res);
  if (fonte === 'soundcloud') return handlerStreamSoundCloud(req, res);
  return res.status(400).send('Fonte não suportada.');
}
