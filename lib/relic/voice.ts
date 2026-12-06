"use client";

import type { Speaker } from "@/lib/reality/narrative";

// The voices in the browser: NOVA's, the Keeper's and the security
// system's. A line is fetched from /api/relic/voice, which keeps the key and
// remembers every line it has spoken, and played over whatever was being
// said before. When no voice is configured, or the service cannot answer,
// speak() simply resolves: subtitles carry on alone.

const clips = new Map<string, Promise<string | null>>();
let playing: HTMLAudioElement | null = null;
let current: { text: string; at: number; done: Promise<void> } | null = null;
let enabled = true;
let unavailable = false;

export function setVoice(on: boolean) {
  enabled = on;
  if (!on) stop();
}

export function stop() {
  playing?.pause();
  playing = null;
  current = null;
}

// Lines are fetched one at a time, with a breath between them. The voice
// service treats a burst of requests as suspicious and refuses them all, so
// nothing here ever asks for two lines at once.
const GAP_MS = 350;
// After this many refusals in a row, stop asking for a while.
const MAX_FAILURES = 3;
const REST_MS = 60_000;
type Job = { text: string; who: Speaker; resolve: (url: string | null) => void };
// One clip per speaker per line.
const keyOf = (text: string, who: Speaker) => `${who}\n${text}`;
const queue: Job[] = [];
let working = false;
let failures = 0;
let restUntil = 0;

async function fetchClip(text: string, who: Speaker) {
  if (Date.now() < restUntil) return null;
  try {
    const response = await fetch("/api/relic/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, who }),
    });
    // No key on the server: stop asking for the rest of the visit.
    if (response.status === 503) unavailable = true;
    if (!response.ok) throw new Error(String(response.status));
    failures = 0;
    return URL.createObjectURL(await response.blob());
  } catch {
    failures += 1;
    if (failures >= MAX_FAILURES) {
      failures = 0;
      restUntil = Date.now() + REST_MS;
    }
    return null;
  }
}

async function work() {
  if (working) return;
  working = true;
  while (queue.length) {
    const job = queue.shift()!;
    const url = unavailable ? null : await fetchClip(job.text, job.who);
    // A line that could not be fetched is forgotten, so it is tried again
    // the next time she says it.
    if (!url) clips.delete(keyOf(job.text, job.who));
    job.resolve(url);
    if (queue.length) await new Promise((resolve) => setTimeout(resolve, GAP_MS));
  }
  working = false;
}

/** The audio for a line. `now` puts it ahead of lines being fetched in advance. */
function clip(text: string, who: Speaker, now = false) {
  let known = clips.get(keyOf(text, who));
  if (!known) {
    known = new Promise<string | null>((resolve) => {
      const job = { text, who, resolve };
      if (now) queue.unshift(job);
      else queue.push(job);
    });
    clips.set(keyOf(text, who), known);
    void work();
  } else if (now) {
    // Already waiting its turn: move it to the front.
    const index = queue.findIndex((job) => job.text === text && job.who === who);
    if (index > 0) queue.unshift(...queue.splice(index, 1));
  }
  return known;
}

/** Fetch lines ahead of time, so they start the moment they are needed. */
export function prepare(lines: { text: string; who?: Speaker }[]) {
  if (!enabled || unavailable) return;
  for (const line of lines) if (line.text) void clip(line.text, line.who ?? "nova");
}

/**
 * Say a line. Resolves when she has finished, or at once if she cannot
 * speak. Saying the line she is already saying returns the same promise.
 */
export function speak(text: string, who: Speaker = "nova"): Promise<void> {
  if (!enabled || unavailable || !text) return Promise.resolve();
  if (current && current.text === text && Date.now() - current.at < 1_500) return current.done;
  playing?.pause();
  const mine = { text, at: Date.now(), done: Promise.resolve() };
  mine.done = (async () => {
    const url = await clip(text, who, true);
    // Something else was said while this was being fetched.
    if (!url || current !== mine) return;
    const audio = new Audio(url);
    playing = audio;
    await new Promise<void>((resolve) => {
      audio.onended = () => resolve();
      audio.onerror = () => resolve();
      audio.onpause = () => resolve();
      // Browsers refuse sound before the first click or key press.
      audio.play().catch(() => resolve());
    });
    if (playing === audio) playing = null;
  })();
  current = mine;
  return mine.done;
}
