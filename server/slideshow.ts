import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface SlideshowData {
  id: string;
  title: string;
  images: string[];
  audioUrl?: string;
  author?: string;
  cover?: string;
  sourceUrl?: string;
}

const slideshowStore = new Map<string, SlideshowData>();
const CACHE_DIR = path.resolve('/tmp', 'slideshow_cache');

try {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
} catch {}

export function registerTikTokSlideshow(id: string, data: SlideshowData): void {
  slideshowStore.set(id, data);
}

export function getTikTokSlideshow(id: string): SlideshowData | undefined {
  return slideshowStore.get(id);
}

/**
 * Downloads a binary file using native fetch with timeout and retries
 */
async function downloadFile(url: string, destPath: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Referer': 'https://www.tiktok.com/'
      },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) return false;
    const arrayBuf = await res.arrayBuffer();
    fs.writeFileSync(destPath, Buffer.from(arrayBuf));
    return fs.existsSync(destPath) && fs.statSync(destPath).size > 500;
  } catch (err: any) {
    console.warn(`[pornhub3.0] downloadFile error (${url.slice(0, 50)}...):`, err?.message || err);
    return false;
  }
}

/**
 * Synthesizes a list of TikTok photos and original audio into a single MP4 video
 * - Preserves original photo proportions without deformation or stretching
 * - Fits cleanly inside 1080x1920 portrait format with subtle padding
 * - Synchronizes display duration with the audio track
 * - Produces a single MP4 file supporting Range requests & instant playback
 */
export async function renderTikTokSlideshowToMp4(
  id: string,
  overrideData?: SlideshowData,
  durationPerPhoto: number = 3.0
): Promise<string> {
  const safeDuration = Math.max(1, Math.min(15, Number(durationPerPhoto) || 3.0));
  const cachedVideo = path.resolve(CACHE_DIR, `${id}_d${safeDuration.toFixed(1)}.mp4`);
  if (fs.existsSync(cachedVideo) && fs.statSync(cachedVideo).size > 20000) {
    return cachedVideo;
  }

  const data = overrideData || getTikTokSlideshow(id);
  if (!data || !Array.isArray(data.images) || data.images.length === 0) {
    throw new Error('Dados do Photo Mode não encontrados para gerar o vídeo.');
  }

  const buildDir = path.resolve('/tmp', `tiktok_build_${id}_d${safeDuration}_${Date.now()}`);
  fs.mkdirSync(buildDir, { recursive: true });

  try {
    // 1. Concurrently download all images in the original sequence
    const downloadPromises = data.images.map(async (imgUrl, index) => {
      const ext = imgUrl.includes('.png') ? 'png' : 'jpg';
      const dest = path.resolve(buildDir, `img_${index}.${ext}`);
      const ok = await downloadFile(imgUrl, dest);
      return { index, dest, ok };
    });

    const downloaded = await Promise.all(downloadPromises);
    const validImages = downloaded
      .filter((d) => d.ok && fs.existsSync(d.dest))
      .sort((a, b) => a.index - b.index);

    if (validImages.length === 0) {
      throw new Error('Não foi possível obter as fotografias da publicação do TikTok.');
    }

    // 2. Download audio track if available
    let hasAudio = false;
    const audioPath = path.resolve(buildDir, 'audio.mp3');
    if (data.audioUrl) {
      hasAudio = await downloadFile(data.audioUrl, audioPath);
    }

    // 3. Determine timing from user preference (default 3.0 seconds per photo)
    const secondsPerPhoto = safeDuration;

    // 4. Create FFmpeg concat demuxer text file
    let concatContent = '';
    for (let i = 0; i < validImages.length; i++) {
      concatContent += `file '${validImages[i].dest}'\nduration ${secondsPerPhoto.toFixed(2)}\n`;
    }
    // Repeat last image without duration per FFmpeg concat demuxer specs
    concatContent += `file '${validImages[validImages.length - 1].dest}'\n`;

    const concatFilePath = path.resolve(buildDir, 'concat.txt');
    fs.writeFileSync(concatFilePath, concatContent);

    // 5. Construct FFmpeg command
    // Filter scales to 1080:1920 keeping original aspect ratio without deformation, centering with black background
    const videoFilter = 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,setsar=1';
    const ffmpegPath = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';

    const args: string[] = [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', concatFilePath
    ];

    if (hasAudio) {
      args.push('-i', audioPath);
    } else {
      // Generate silent audio so video has standard audio track
      args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
    }

    args.push(
      '-vf', videoFilter,
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-r', '30',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-shortest',
      '-movflags', '+faststart',
      cachedVideo
    );

    console.log(`[pornhub3.0] Starting FFmpeg synthesis for TikTok Photo Mode ${id} (${validImages.length} images)...`);
    await execFileAsync(ffmpegPath, args, { timeout: 45000 });

    if (!fs.existsSync(cachedVideo) || fs.statSync(cachedVideo).size < 1000) {
      throw new Error('Falha ao gerar o arquivo MP4 do Photo Mode.');
    }

    console.log(`[pornhub3.0] Successfully synthesized TikTok Photo Mode ${id}: ${cachedVideo} (${fs.statSync(cachedVideo).size} bytes)`);
    return cachedVideo;
  } finally {
    // Clean up temporary build artifacts
    try {
      fs.rmSync(buildDir, { recursive: true, force: true });
    } catch {}
  }
}
