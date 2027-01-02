import { Download } from 'lucide-react';

export function BotaoFotoCapa(props: any) {
  const { media, bestVideoUrl, dispararHumor } = props;
  return (
    <>
      {/* Regra do Luis: o sistema nunca impede de baixar — nem que seja só a foto/capa */}
              {media.mediaType !== 'image' && (media.mediaType === 'audio' || !bestVideoUrl || media.botChallenge) && (media.proxyImageUrl || media.imageUrl || media.thumbnail) && (
                <a
                  href={media.proxyImageUrl || media.imageUrl || `/api/proxy?url=${encodeURIComponent(media.thumbnail)}&filename=${encodeURIComponent((media.title || 'foto').replace(/["\r\n/\\]/g, '_') + '.jpg')}`}
                  download={`${(media.title || 'foto').replace(/["\r\n/\\]/g, '_')}.${(media.imageUrl || media.thumbnail || '').endsWith('.svg') ? 'svg' : 'jpg'}`}
                  onClick={() => dispararHumor('festa', media.mediaType === 'audio' ? 'Baixando a capa! 🎵' : 'Baixando a foto! 📸', 3500)}
                  className="flex items-center justify-between gap-3 bg-[var(--lilac)] hover:bg-[#c3e8ae] text-[#14301f] p-4 rounded-2xl font-bold transition-all shadow-md active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#14301f]/10 grid place-items-center">
                      <Download className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="leading-tight">{media.mediaType === 'audio' ? 'Baixar a capa' : 'Baixar a foto'}</div>
                      <div className="text-xs opacity-75 font-medium">{media.mediaType === 'audio' ? (media.imageUrl || '').endsWith('.svg') ? 'Capa de reserva do DownHub' : 'A capa do áudio, em JPG' : 'O vídeo não veio, mas a foto sempre baixa'}</div>
                    </div>
                  </div>
                </a>
      )}
    </>
  );
}
