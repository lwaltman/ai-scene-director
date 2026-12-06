import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

// NOVA's voice. Turns one of her lines into speech with ElevenLabs and
// returns the audio. The key stays on the server. Every line is kept on disk
// once spoken, so a line is only ever paid for once: her scripted lines cost
// nothing after the first run, which matters on a small monthly allowance.
//
// ELEVEN_API_KEY turns this on. ELEVEN_VOICE_ID and ELEVEN_MODEL change who
// she sounds like and which model speaks.

// Who sounds like whom. NOVA is "Lily": British, measured, a little dry.
// The Keeper is "Bill": older, wise, unhurried. The security system is
// "Adam", firm, and read flat. ELEVEN_VOICE_ID changes NOVA's voice,
// ELEVEN_KEEPER_VOICE_ID the Keeper's; others worth trying are in the README.
const VOICES = {
  nova: { id: "pFZP5JQG7iQjIQuC4Bku", stability: 0.42, style: 0.35 },
  keeper: { id: "pqHfZKP75CvOlQylNhV4", stability: 0.5, style: 0.3 },
  // The Auditor: "Daniel", a deep, formal British voice. Measured, with some
  // weight given to its words, where it used to be held flat.
  system: { id: "onwK4e9ZLuTAKqWW03F9", stability: 0.55, style: 0.35 },
} as const;
type Who = keyof typeof VOICES;
// Tried in order; the first the account may use is remembered.
const MODELS = ["eleven_v4_turbo", "eleven_turbo_v2_5", "eleven_multilingual_v2"];
const MAX_CHARS = 320;
const TIMEOUT_MS = 15_000;
const CACHE_DIR = path.join(process.cwd(), "node_modules", ".cache", "nova-voice");

export const runtime = "nodejs";

let workingModel: string | null = null;

async function synthesise(
  key: string,
  voice: string,
  model: string,
  text: string,
  manner: { stability: number; style: number },
) {
  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        model_id: model,
        // Steady enough to sound composed, loose enough to have some character.
        voice_settings: { ...manner, similarity_boost: 0.8, use_speaker_boost: true },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw Object.assign(new Error(`ElevenLabs ${response.status}: ${detail.slice(0, 200)}`), {
      status: response.status,
    });
  }
  return Buffer.from(await response.arrayBuffer());
}

export async function POST(request: Request) {
  const key = process.env.ELEVEN_API_KEY?.trim() || process.env.ELEVENLABS_API_KEY?.trim();
  if (!key) return NextResponse.json({ error: "No voice is configured." }, { status: 503 });
  const body = (await request.json().catch(() => null)) as { text?: unknown; who?: unknown } | null;
  const who: Who = body?.who === "keeper" || body?.who === "system" ? body.who : "nova";
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, MAX_CHARS) : "";
  if (!text) return NextResponse.json({ error: "Nothing to say." }, { status: 400 });

  const manner = VOICES[who];
  const voice =
    (who === "nova" && process.env.ELEVEN_VOICE_ID?.trim()) ||
    (who === "keeper" && process.env.ELEVEN_KEEPER_VOICE_ID?.trim()) ||
    (who === "system" && process.env.ELEVEN_AUDITOR_VOICE_ID?.trim()) ||
    manner.id;
  const models = process.env.ELEVEN_MODEL?.trim() ? [process.env.ELEVEN_MODEL.trim()] : MODELS;
  const headers = { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=86400" };

  // The same line in the same voice is the same file.
  const name = createHash("sha1").update(`${voice}\n${models.join(",")}\n${text}`).digest("hex");
  const file = path.join(CACHE_DIR, `${name}.mp3`);
  try {
    return new NextResponse(new Uint8Array(await readFile(file)), { headers: { ...headers, "X-Nova-Voice": "kept" } });
  } catch {
    // Not spoken before.
  }

  const order = workingModel && models.includes(workingModel) ? [workingModel] : models;
  let lastError: unknown;
  for (const model of order) {
    try {
      const audio = await synthesise(key, voice, model, text, manner);
      workingModel = model;
      await mkdir(CACHE_DIR, { recursive: true });
      await writeFile(file, audio);
      return new NextResponse(new Uint8Array(audio), { headers: { ...headers, "X-Nova-Voice": model } });
    } catch (caught) {
      lastError = caught;
      const status = (caught as { status?: number }).status;
      // Out of allowance or a bad key will not improve with another model.
      if (status === 401 || status === 429) break;
    }
  }
  console.error("NOVA's voice failed", lastError);
  return NextResponse.json({ error: "The voice service could not answer." }, { status: 502 });
}
