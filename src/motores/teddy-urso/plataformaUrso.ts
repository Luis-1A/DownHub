export type PlataformaUrso = string;

export const plataformaUrso = (rede: string): PlataformaUrso => {
    const mapa: Record<string, PlataformaUrso> = {
      'TikTok': 'tiktok', 'Instagram': 'instagram', 'Kwai': 'kwai',
      'Telegram': 'telegram', 'Pinterest': 'pinterest', 'Facebook': 'facebook',
      'SoundCloud': 'soundcloud', 'Threads': 'threads', 'Bluesky': 'bluesky',
      'Streamable': 'streamable', 'Internet Archive': 'archive',
      'Wikimedia Commons': 'wikimedia',
      'X (Twitter)': 'x', 'YouTube': 'youtube-pausado'
    };
    return mapa[rede] || 'desconhecida';
  };
