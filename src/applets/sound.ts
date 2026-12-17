// Original 32-bar loop. Schedule short phrases on the audio clock, independent of frame rate.
let ctx: AudioContext | undefined;
let kit: AudioBuffer | undefined;
let bus: GainNode | undefined;
let timer = 0;
let effects = false;
let music = false;
let step = 0;
let next = 0;
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

function unlock() {
  if (!window.AudioContext) return false;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      kit = ctx.createBuffer(1, ctx.sampleRate * 0.24, ctx.sampleRate);
      const data = kit.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    void ctx.resume();
    return true;
  } catch {
    return false;
  }
}

function tone(
  target: AudioNode,
  at: number,
  frequency: number,
  duration: number,
  volume: number,
  wave: OscillatorType = "triangle",
  end = frequency,
  attack = 0.008,
) {
  const c = ctx!;
  const voice = c.createOscillator(),
    gain = c.createGain();
  voice.type = wave;
  voice.frequency.setValueAtTime(frequency, at);
  if (end !== frequency) voice.frequency.exponentialRampToValueAtTime(end, at + duration * 0.75);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  voice.connect(gain).connect(target);
  voice.start(at);
  voice.stop(at + duration + 0.01);
}

function drum(at: number, snare = false) {
  const c = ctx!,
    source = c.createBufferSource(),
    filter = c.createBiquadFilter(),
    gain = c.createGain();
  source.buffer = kit!;
  filter.type = "highpass";
  filter.frequency.value = snare ? 1450 : 7200;
  gain.gain.setValueAtTime(snare ? 0.15 : 0.08, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + (snare ? 0.22 : 0.065));
  source.connect(filter).connect(gain).connect(bus!);
  source.start(at);
  source.stop(at + 0.23);
}
const chords = [
  [38, 53, 57, 60, 64],
  [34, 53, 57, 62, 65],
  [41, 53, 57, 60, 67],
  [36, 52, 55, 60, 62],
  [38, 53, 57, 60, 65],
  [34, 50, 53, 57, 60],
  [36, 52, 55, 60, 64],
  [33, 52, 55, 61, 64],
];
const lead = [
  [0, 2],
  [3, 3],
  [6, 2],
  [10, 1],
  [14, 0],
  [16, 2],
  [22, 1],
  [26, 0],
  [30, 1],
];
const beat = 60 / 108 / 4;
function schedule() {
  const c = ctx!;
  if (!music || document.hidden || !bus) return;
  if (next < c.currentTime) next = c.currentTime + 0.03;
  while (next < c.currentTime + 0.18) {
    const i = step % 16,
      bar = Math.floor(step / 16) % 32;
    const [root, ...notes] = chords[bar % 8];
    const bridge = bar >= 16 && bar < 20;
    if (i === 0)
      notes.forEach((n) => {
        tone(bus!, next, hz(n), beat * 19, 0.048, "triangle", hz(n), 0.26);
        tone(bus!, next, hz(n) * 1.005, beat * 18, 0.022, "sine", hz(n) * 1.005, 0.38);
      });
    if (!bridge) {
      if (i % 4 === 0 || (i === 14 && bar % 4 === 3)) tone(bus!, next, 155, 0.28, 0.38, "sine", 36, 0.003);
      if (i % 8 === 4) {
        drum(next, true);
        tone(bus!, next, 190, 0.14, 0.12, "triangle", 115);
      }
      if (i % 4 === 2 || (bar % 4 === 3 && i > 11)) drum(next);
      if (i % 2 === 0 || i === 11) tone(bus!, next, hz(root + (i % 4 ? 12 : 0)), 0.27, 0.17);
    }
    if ((bar >= 4 || i % 4 === 2) && i % 2 === 0) {
      const pitch = hz(notes[[0, 1, 2, 1, 3, 2, 1, 2][i / 2]] + 12);
      tone(bus!, next, pitch, 0.32, 0.035, "sine");
      tone(bus!, next + beat * 3, pitch, 0.4, 0.013, "sine");
    }
    if ((bar >= 8 && bar < 16) || bar >= 22) {
      for (const [pos, n] of lead)
        if (pos === step % 32) {
          const pitch = hz(notes[n] + 12);
          tone(bus!, next, pitch, 0.58, 0.052);
          tone(bus!, next + 3 * beat, pitch, 0.6, 0.018);
        }
    }
    next += beat;
    step++;
  }
}

function play() {
  if (!ctx) return;
  clearInterval(timer);
  if (bus) {
    const old = bus;
    old.gain.setTargetAtTime(0, ctx.currentTime, 0.035);
    window.setTimeout(() => old.disconnect(), 250);
    bus = undefined;
  }
  if (!music || document.hidden) return;
  bus = ctx.createGain();
  bus.gain.value = 0.46;
  bus.connect(ctx.destination);
  next = ctx.currentTime + 0.04;
  schedule();
  timer = window.setInterval(schedule, 60);
}
export function toggleSound(kind: "music" | "effects") {
  if (!unlock()) return false;
  if (kind === "music") {
    music = !music;
    play();
    return music;
  }
  effects = !effects;
  blip("coin");
  return effects;
}
export function soundState() {
  return { music, effects };
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", play);
const sounds = {
  coin: [76, 83],
  point: [74, 81, 86],
  fire: [76],
  lose: [62, 57, 53, 50],
  tap: [67],
  bounce: [62],
  win: [62, 65, 69, 74, 81],
};
export function blip(name: keyof typeof sounds) {
  if (!effects || !ctx) return;
  const c = ctx;
  sounds[name].forEach((n, i) =>
    tone(
      c.destination,
      c.currentTime + 0.078 * i,
      hz(n),
      name === "lose" ? 0.4 : 0.15,
      name === "fire" ? 0.025 : 0.065,
      "triangle",
      name === "fire" ? 120 : hz(n),
    ),
  );
}
