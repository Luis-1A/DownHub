import { Download, Music } from 'lucide-react';

export function BotaoAudio(props: any) {
  const { bestAudioUrl, media, dispararHumor, selectedVolume } = props;
  return (
    <>
      {/* Primary Audio Download */}
              {bestAudioUrl && !media.botChallenge && media.mediaType !== 'image' && (
                <a
                  href={bestAudioUrl}
                  download={`${(media.title || 'audio').replace(/["\r\n/\\]/g, '_')}.${media.mediaType === 'audio' ? 'm4a' : 'mp3'}`}
                  onClick={() => dispararHumor('festa', media.mediaType === 'audio' ? 'Baixando seu áudio! 🎧' : 'Baixando seu áudio MP3! 🎧', 3500)}
                  className="res-secundario flex items-center justify-between gap-3 text-[var(--ink)] font-bold transition-all active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 flex-none rounded-full bg-white/10 grid place-items-center text-[var(--peach)]">
                      <Music className="w-4.5 h-4.5" />
                    </div>
                    <div>
                      <div className="text-[16px] leading-tight whitespace-nowrap">{media.mediaType === 'audio' ? 'Baixar o áudio' : 'Baixar Áudio MP3'}</div>
                      <div className="text-[13px] text-[var(--muted)] font-normal mt-0.5">
                        {media.mediaType === 'audio' ? `Arquivo do ${media.platformLabel}` : `Melhor taxa • Volume ${selectedVolume}%`}
                      </div>
                    </div>
                  </div>
                  <span className="res-pill res-pill-suave"><Download className="w-3.5 h-3.5" />MP3</span>
                </a>
      )}
    </>
  );
}

