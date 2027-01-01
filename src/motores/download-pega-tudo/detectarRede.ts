// Platform recognition map
export const REDES: Record<string, string> = {
  'tiktok.com': 'TikTok',
  'douyin.com': 'TikTok',
  'youtube.com': 'YouTube',
  'youtu.be': 'YouTube',
  'instagram.com': 'Instagram',
  'twitter.com': 'X (Twitter)',
  'x.com': 'X (Twitter)',
  'xvideos.com': 'XVideos',
  'redtube.com': 'RedTube',
  'spankbang.com': 'SpankBang',
  'youporn.com': 'YouPorn',
  'reddit.com': 'Reddit',
  'facebook.com': 'Facebook',
  'vimeo.com': 'Vimeo',
  'pinterest.com': 'Pinterest',
  'twitch.tv': 'Twitch',
  'kwai.com': 'Kwai',
  'kuaishou.com': 'Kwai',
  't.me': 'Telegram',
  'telegram.me': 'Telegram',
  'pin.it': 'Pinterest',
  'soundcloud.com': 'SoundCloud',
  'snd.sc': 'SoundCloud',
  'threads.com': 'Threads',
  'threads.net': 'Threads',
  'bsky.app': 'Bluesky',
  'streamable.com': 'Streamable',
  'archive.org': 'Internet Archive',
  'commons.wikimedia.org': 'Wikimedia Commons',
  'upload.wikimedia.org': 'Wikimedia Commons',
  'thumb.wikimedia.org': 'Wikimedia Commons',
  'fb.watch': 'Facebook',
  'fb.me': 'Facebook',
  'whatsapp.com': 'WhatsApp'
};

export function detectarRede(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|vt|vm|m)\./, '');
    // Arquivo do Commons colado pela Wikipédia: só a página do arquivo
    // (File:/Special:FilePath), artigo comum não é Wikimedia Commons.
    if (host.endsWith('.wikipedia.org') &&
      /\/(?:wiki|w\/index\.php)\/(?:File:|Special:FilePath\/)/i.test(u.pathname)) {
      return 'Wikimedia Commons';
    }
    // Fronteira de domínio de verdade: "netflix.com" não é "x.com".
    const chave = Object.keys(REDES).find((d) => host === d || host.endsWith(`.${d}`));
    return chave ? REDES[chave] : '';
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// YOUTUBE DESATIVADO NA INTERFACE (decisão do Luis, 11/12/2026).
// O código de extração do YouTube NÃO foi apagado: nucleo/extractors.ts
// (incluindo o retry tv_embedded do PR #5 e o código de PO Token/cookies)
// continua intacto, assim como api/resolve.ts e server.ts — só o fluxo da
// interface bloqueia, com o aviso dado pelo mascote urso. Para reativar o
// YouTube um dia, basta trocar YOUTUBE_DESATIVADO para false e devolver o
// YouTube aos destaques abaixo.
// ---------------------------------------------------------------------------
export const YOUTUBE_DESATIVADO = false;

export function isYouTubeUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.replace(/^www\./, '');
    return (
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be' ||
      host === 'music.youtube.com'
    );
  } catch {
    return /youtu\.?be|youtube\.com/i.test(raw);
  }
}
