// Procedural Web Audio for Daily Dungeon.
// No sound files: every cue is a short oscillator / noise burst.
// Browsers block audio until a click or key, so unlock() runs on first input.

let ctx = null;
let muted = false;
let unlocked = false;

function audio() {
  if (!ctx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

export function unlockAudio() {
  const ac = audio();
  if (!ac) return;
  if (ac.state === 'suspended') ac.resume();
  unlocked = true;
}

export function setMuted(next) {
  muted = Boolean(next);
}

export function isMuted() {
  return muted;
}

function envGain(ac, duration, peak) {
  const gain = ac.createGain();
  const now = ac.currentTime;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  gain.connect(ac.destination);
  return gain;
}

function tone({ freq, duration, type = 'square', peak = 0.05, slide = 0 }) {
  if (muted || !unlocked) return;
  const ac = audio();
  if (!ac) return;
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ac.currentTime);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), ac.currentTime + duration);
  osc.connect(envGain(ac, duration, peak));
  osc.start();
  osc.stop(ac.currentTime + duration + 0.02);
}

function noise({ duration, peak = 0.04, hp = 400 }) {
  if (muted || !unlocked) return;
  const ac = audio();
  if (!ac) return;
  const buffer = ac.createBuffer(1, Math.floor(ac.sampleRate * duration), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = hp;
  src.connect(filter);
  filter.connect(envGain(ac, duration, peak));
  src.start();
}

export const sfx = {
  step() {
    noise({ duration: 0.07, peak: 0.03, hp: 180 });
    tone({ freq: 140, duration: 0.06, type: 'triangle', peak: 0.025, slide: -40 });
  },
  bump() {
    tone({ freq: 90, duration: 0.08, type: 'square', peak: 0.03 });
  },
  slash() {
    noise({ duration: 0.12, peak: 0.05, hp: 900 });
    tone({ freq: 620, duration: 0.1, type: 'sawtooth', peak: 0.03, slide: -280 });
  },
  clang() {
    tone({ freq: 880, duration: 0.14, type: 'square', peak: 0.035, slide: -200 });
    tone({ freq: 1320, duration: 0.1, type: 'triangle', peak: 0.02 });
  },
  hit() {
    noise({ duration: 0.1, peak: 0.06, hp: 120 });
    tone({ freq: 110, duration: 0.12, type: 'triangle', peak: 0.04, slide: -50 });
  },
  gold() {
    tone({ freq: 880, duration: 0.09, type: 'triangle', peak: 0.04 });
    tone({ freq: 1320, duration: 0.12, type: 'triangle', peak: 0.03 });
  },
  potion() {
    tone({ freq: 520, duration: 0.1, type: 'sine', peak: 0.04, slide: 180 });
    tone({ freq: 780, duration: 0.14, type: 'sine', peak: 0.03 });
  },
  descend() {
    tone({ freq: 220, duration: 0.28, type: 'triangle', peak: 0.04, slide: -80 });
    noise({ duration: 0.22, peak: 0.03, hp: 80 });
  },
};
