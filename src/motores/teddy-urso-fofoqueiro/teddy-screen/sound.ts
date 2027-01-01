// Sintetizador leve via Web Audio API — zero arquivos externos.
let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume = 0.06,
  delay = 0,
  endFreq?: number
) {
  const ctx = getContext();
  if (!ctx) return;

  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
  }

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export const bearSound = {
  pop() {
    playTone(420, 0.09, 'sine', 0.05, 0, 620);
  },
  happy() {
    playTone(523.25, 0.14, 'triangle', 0.055, 0);
    playTone(659.25, 0.16, 'triangle', 0.055, 0.07);
    playTone(783.99, 0.22, 'sine', 0.05, 0.14);
  },
  tickle() {
    playTone(660, 0.07, 'sine', 0.045, 0, 820);
    playTone(780, 0.07, 'sine', 0.045, 0.08, 940);
    playTone(700, 0.09, 'sine', 0.04, 0.16, 880);
  },
  dizzy() {
    playTone(520, 0.18, 'sine', 0.045, 0, 320);
    playTone(360, 0.22, 'sine', 0.045, 0.14, 540);
  },
  yawn() {
    playTone(310, 0.55, 'sine', 0.04, 0, 195);
    playTone(230, 0.45, 'triangle', 0.025, 0.18, 170);
  },
  wake() {
    playTone(392, 0.16, 'sine', 0.045, 0);
    playTone(523.25, 0.22, 'triangle', 0.05, 0.12);
  },
  sleep() {
    playTone(392, 0.24, 'sine', 0.04, 0, 293.66);
    playTone(293.66, 0.34, 'sine', 0.035, 0.18, 220);
  },
  accessory() {
    playTone(480, 0.08, 'triangle', 0.04, 0, 720);
  },
  error() {
    playTone(290, 0.14, 'triangle', 0.045, 0, 240);
    playTone(240, 0.2, 'triangle', 0.04, 0.12, 190);
  },
  sent() {
    playTone(440, 0.12, 'triangle', 0.05, 0);
    playTone(554.37, 0.14, 'triangle', 0.05, 0.09);
    playTone(659.25, 0.18, 'triangle', 0.05, 0.18);
    playTone(880, 0.32, 'sine', 0.045, 0.27);
  },
};
