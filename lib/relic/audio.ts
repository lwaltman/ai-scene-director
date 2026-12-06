"use client";

// The game's sound, synthesised with Web Audio: a rain-and-hum bed and
// short effects for game events. The chase cue is a recorded track. Browsers
// only allow sound after a click or key press, so start() is called from one.

let context: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let rainLevel: GainNode | null = null;
let inCity = false;

function noise(ctx: AudioContext, seconds: number) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  return buffer;
}

/** Begin the ambient bed. Safe to call more than once. */
export function start() {
  if (context) {
    void context.resume();
    if (chaseWanted) applyChase();
    return;
  }
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  context = ctx;
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(ctx.destination);

  // Rain: filtered noise.
  const rain = ctx.createBufferSource();
  rain.buffer = noise(ctx, 4);
  rain.loop = true;
  const high = ctx.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = 1_800;
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 7_000;
  const rainGain = ctx.createGain();
  rainGain.gain.value = inCity ? 0.028 : 0;
  rainLevel = rainGain;
  rain.connect(high).connect(low).connect(rainGain).connect(master);
  rain.start();

  // The city: two low detuned tones, slowly swelling.
  for (const [frequency, level] of [
    [55, 0.05],
    [82.6, 0.028],
  ]) {
    const tone = ctx.createOscillator();
    tone.type = "sine";
    tone.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.value = level;
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.07 + Math.random() * 0.05;
    const depth = ctx.createGain();
    depth.gain.value = level * 0.5;
    swell.connect(depth).connect(gain.gain);
    tone.connect(gain).connect(master);
    tone.start();
    swell.start();
  }
  if (chaseWanted) applyChase();
}

const CHASE_URL = "/relic/music/chase.mp3";
const CHASE_LEVEL = 0.34;

let chaseWanted = false;
let chaseAudio: HTMLAudioElement | null = null;
let chaseGain: GainNode | null = null;
let chaseStop = 0;

function attachChase() {
  if (!context || !master || chaseAudio) return;
  const element = new Audio(CHASE_URL);
  element.loop = true;
  element.preload = "auto";
  const gain = context.createGain();
  gain.gain.value = 0;
  context.createMediaElementSource(element).connect(gain).connect(master);
  chaseAudio = element;
  chaseGain = gain;
}

function applyChase() {
  if (!context || !master) return;
  if (!chaseWanted && !chaseAudio) return;
  attachChase();
  if (!chaseAudio || !chaseGain) return;
  window.clearTimeout(chaseStop);
  const now = context.currentTime;
  chaseGain.gain.cancelScheduledValues(now);
  chaseGain.gain.setValueAtTime(chaseGain.gain.value, now);
  if (chaseWanted) {
    chaseGain.gain.linearRampToValueAtTime(CHASE_LEVEL, now + 0.35);
    void chaseAudio.play().catch(() => {});
    return;
  }
  chaseGain.gain.linearRampToValueAtTime(0, now + 0.7);
  const element = chaseAudio;
  chaseStop = window.setTimeout(() => {
    if (chaseWanted) return;
    element.pause();
    element.currentTime = 0;
  }, 800);
}

/** The recorded chase cue. It loops until the escape ends, and follows mute. */
export function setChase(on: boolean) {
  chaseWanted = on;
  if (!context) return;
  void context.resume();
  applyChase();
}

/** The shopping page is quiet; the city has weather. */
export function setWorld(city: boolean) {
  inCity = city;
  if (context && rainLevel) rainLevel.gain.setTargetAtTime(city ? 0.028 : 0, context.currentTime, 0.6);
}

export function setMuted(value: boolean) {
  muted = value;
  if (context && master) master.gain.setTargetAtTime(value ? 0 : 1, context.currentTime, 0.05);
}

type Note = {
  at: number;
  frequency: number;
  to?: number;
  length: number;
  level?: number;
  type?: OscillatorType;
};

function play(notes: Note[]) {
  if (!context || !master || muted) return;
  const ctx = context;
  const now = ctx.currentTime;
  for (const note of notes) {
    const tone = ctx.createOscillator();
    tone.type = note.type ?? "sine";
    tone.frequency.setValueAtTime(note.frequency, now + note.at);
    if (note.to) tone.frequency.exponentialRampToValueAtTime(note.to, now + note.at + note.length);
    const gain = ctx.createGain();
    const level = note.level ?? 0.08;
    gain.gain.setValueAtTime(0, now + note.at);
    gain.gain.linearRampToValueAtTime(level, now + note.at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + note.at + note.length);
    tone.connect(gain).connect(master);
    tone.start(now + note.at);
    tone.stop(now + note.at + note.length + 0.05);
  }
}

export const sfx = {
  // The opening.
  twist: () =>
    play([
      { at: 0, frequency: 880, to: 110, length: 1.4, level: 0.09, type: "sawtooth" },
      { at: 0.2, frequency: 233, to: 466, length: 1.6, level: 0.05, type: "triangle" },
      { at: 0.5, frequency: 1_400, to: 200, length: 0.9, level: 0.04, type: "square" },
    ]),
  engine: () =>
    play([
      { at: 0, frequency: 48, to: 190, length: 1.5, level: 0.13, type: "sawtooth" },
      { at: 0.2, frequency: 96, to: 380, length: 1.3, level: 0.06 },
      { at: 0.9, frequency: 760, length: 0.9, level: 0.03, type: "triangle" },
    ]),
  scanner: () =>
    play([
      { at: 0, frequency: 1_250, to: 620, length: 1.6, level: 0.05, type: "square" },
      { at: 0, frequency: 90, length: 1.8, level: 0.08 },
    ]),
  alarm: () =>
    play(
      [0, 0.42, 0.84, 1.26].flatMap((at) => [
        { at, frequency: 620, to: 880, length: 0.2, level: 0.07, type: "square" as const },
        { at: at + 0.2, frequency: 880, to: 620, length: 0.2, level: 0.07, type: "square" as const },
      ]),
    ),
  shot: () =>
    play([
      { at: 0, frequency: 1_800, to: 220, length: 0.14, level: 0.06, type: "sawtooth" },
      { at: 0.1, frequency: 140, to: 50, length: 0.25, level: 0.09 },
    ]),
  boost: () =>
    play([
      { at: 0, frequency: 160, to: 1_300, length: 0.7, level: 0.1, type: "sawtooth" },
      { at: 0, frequency: 80, to: 420, length: 0.9, level: 0.08 },
    ]),
  barrier: () =>
    play(
      [392, 523, 659, 784].map((frequency, index) => ({
        at: index * 0.1,
        frequency,
        length: 1.6,
        level: 0.06,
        type: "triangle" as const,
      })),
    ),
  glitch: () =>
    play([
      { at: 0, frequency: 1_900, to: 240, length: 0.09, level: 0.05, type: "square" },
      { at: 0.12, frequency: 311, length: 1.6, level: 0.05 },
      { at: 0.12, frequency: 466, length: 1.6, level: 0.03 },
    ]),
  fragment: () =>
    play([
      { at: 0, frequency: 196, to: 392, length: 1.4, level: 0.06 },
      { at: 0.2, frequency: 587, length: 1.6, level: 0.04, type: "triangle" },
      { at: 0.5, frequency: 880, length: 1.4, level: 0.03, type: "triangle" },
    ]),
  pulse: () =>
    play([
      { at: 0, frequency: 70, to: 280, length: 1.2, level: 0.12 },
      { at: 0, frequency: 440, to: 1_320, length: 1.3, level: 0.04, type: "triangle" },
    ]),
  dissolve: () =>
    play(
      [1_760, 1_480, 1_245, 1_047, 880, 740].map((frequency, index) => ({
        at: index * 0.16,
        frequency,
        to: frequency * 0.5,
        length: 0.7,
        level: 0.035,
        type: "triangle" as const,
      })),
    ),
  tunnel: () =>
    play([
      { at: 0, frequency: 60, to: 520, length: 2.2, level: 0.13, type: "sawtooth" },
      { at: 0, frequency: 240, to: 2_400, length: 2.3, level: 0.04 },
      { at: 0.3, frequency: 120, to: 1_040, length: 1.9, level: 0.06 },
    ]),
  arrive: () =>
    play([
      { at: 0, frequency: 520, to: 65, length: 1.1, level: 0.13 },
      { at: 0.1, frequency: 392, length: 1.8, level: 0.05, type: "triangle" },
      { at: 0.1, frequency: 587, length: 1.8, level: 0.04, type: "triangle" },
    ]),
  assemble: () =>
    play(
      [660, 784, 880, 1_047, 1_175, 1_319, 1_568].map((frequency, index) => ({
        at: index * 0.11,
        frequency,
        length: 0.16,
        level: 0.045,
        type: "square" as const,
      })),
    ),
  title: () =>
    play([
      { at: 0, frequency: 131, length: 3.4, level: 0.09 },
      { at: 0, frequency: 196, length: 3.4, level: 0.06 },
      { at: 0.4, frequency: 392, length: 3, level: 0.05, type: "triangle" },
      { at: 0.9, frequency: 587, length: 2.6, level: 0.04, type: "triangle" },
      { at: 1.4, frequency: 784, length: 2.2, level: 0.035, type: "triangle" },
    ]),
  dash: () => play([{ at: 0, frequency: 900, to: 220, length: 0.18, level: 0.06, type: "sawtooth" }]),
  blade: () => play([{ at: 0, frequency: 1_500, to: 500, length: 0.11, level: 0.05, type: "triangle" }]),
  hit: () =>
    play([
      { at: 0, frequency: 240, to: 110, length: 0.12, level: 0.09, type: "square" },
      { at: 0, frequency: 2_000, to: 900, length: 0.07, level: 0.03 },
    ]),
  hurt: () => play([{ at: 0, frequency: 320, to: 90, length: 0.3, level: 0.1, type: "sawtooth" }]),
  heal: () =>
    play([
      { at: 0, frequency: 660, length: 0.14, level: 0.05 },
      { at: 0.09, frequency: 880, length: 0.24, level: 0.05 },
    ]),
  node: () =>
    play([
      { at: 0, frequency: 180, to: 720, length: 0.5, level: 0.08 },
      { at: 0.35, frequency: 1_080, length: 0.5, level: 0.05 },
    ]),
  locked: () => play([{ at: 0, frequency: 150, length: 0.16, level: 0.07, type: "square" }]),
  warn: () => play([{ at: 0, frequency: 520, to: 700, length: 0.7, level: 0.05, type: "sawtooth" }]),
  slam: () =>
    play([
      { at: 0, frequency: 120, to: 36, length: 0.5, level: 0.16 },
      { at: 0, frequency: 600, to: 80, length: 0.2, level: 0.06, type: "square" },
    ]),
  boom: () =>
    play([
      { at: 0, frequency: 200, to: 30, length: 0.9, level: 0.16, type: "sawtooth" },
      { at: 0.05, frequency: 1_200, to: 100, length: 0.5, level: 0.05 },
    ]),
  portal: () =>
    play([
      { at: 0, frequency: 90, to: 900, length: 0.9, level: 0.08 },
      { at: 0.1, frequency: 180, to: 1_800, length: 0.8, level: 0.04, type: "triangle" },
    ]),
  relic: () =>
    play(
      [262, 330, 392, 523, 659, 784, 1_047].map((frequency, index) => ({
        at: index * 0.16,
        frequency,
        length: 1.6,
        level: 0.06,
        type: "triangle" as const,
      })),
    ),
  tick: () => play([{ at: 0, frequency: 1_400, length: 0.05, level: 0.03, type: "square" }]),
  scan: () =>
    play([
      { at: 0, frequency: 140, to: 1_800, length: 1.5, level: 0.07, type: "sawtooth" },
      { at: 0, frequency: 70, to: 300, length: 1.6, level: 0.09 },
    ]),
  signal: () =>
    play([
      { at: 0, frequency: 880, length: 0.16, level: 0.07 },
      { at: 0.1, frequency: 1_320, length: 0.3, level: 0.07 },
    ]),
  empty: () => play([{ at: 0, frequency: 300, to: 180, length: 0.35, level: 0.05, type: "triangle" }]),
  fail: () =>
    play([
      { at: 0, frequency: 160, to: 90, length: 0.4, level: 0.08, type: "sawtooth" },
      { at: 0.12, frequency: 150, to: 80, length: 0.4, level: 0.06, type: "sawtooth" },
    ]),
  move: () => play([{ at: 0, frequency: 220, to: 60, length: 1.1, level: 0.07 }]),
  decodeStart: () =>
    play([
      { at: 0, frequency: 440, length: 0.12, level: 0.05, type: "triangle" },
      { at: 0.09, frequency: 554, length: 0.12, level: 0.05, type: "triangle" },
    ]),
  solve: () =>
    play(
      [523, 659, 784, 1_047].map((frequency, index) => ({
        at: index * 0.08,
        frequency,
        length: 0.5,
        level: 0.07,
        type: "triangle" as const,
      })),
    ),
  reveal: () =>
    play([
      { at: 0, frequency: 110, to: 220, length: 1.2, level: 0.09 },
      { at: 0.05, frequency: 440, length: 1.4, level: 0.05 },
      { at: 0.05, frequency: 659, length: 1.4, level: 0.04 },
      { at: 0.05, frequency: 880, length: 1.6, level: 0.03 },
    ]),
  secure: () =>
    play([
      { at: 0, frequency: 660, length: 0.18, level: 0.07 },
      { at: 0.13, frequency: 990, length: 0.5, level: 0.07 },
    ]),
  complete: () =>
    play(
      [392, 523, 659, 784, 1_047, 1_319].map((frequency, index) => ({
        at: index * 0.11,
        frequency,
        length: 0.9,
        level: 0.06,
        type: "triangle" as const,
      })),
    ),
};
