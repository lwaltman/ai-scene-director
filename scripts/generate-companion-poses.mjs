// Generates the companion fox's poses from the reference image.
//
//   node --env-file=.env.local scripts/generate-companion-poses.mjs [pose ...] [--force]
//
// Each pose is drawn by the image model from images/companion-fox.png, so it
// stays the same character, then cut out of its background with
// scripts/cutout.swift (macOS 14 or later) and saved as a transparent PNG in
// public/companion/<pose>.png. The "happy" pose is the reference image
// itself, cut out. Poses that already exist are skipped unless --force.
//
// Needs VERTEX_PROJECT in .env.local and `gcloud auth application-default
// login`, or GEMINI_API_KEY on a paid tier (see .env.example).

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GoogleGenAI } from "@google/genai";

const MODEL = "gemini-2.5-flash-image";
// On a trial billing account Vertex answers this model only some of the
// time, so each pose is tried a few times and then on a lighter model.
const FALLBACK = { model: "gemini-3.1-flash-lite-image", location: "global" };
const ATTEMPTS = 3;
const TIMEOUT_MS = 60_000;
const SIZE = 640;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reference = path.join(root, "images", "companion-fox.png");
const outDir = path.join(root, "public", "companion");
const cutout = path.join(root, "scripts", "cutout.swift");

// Every pose faces right; the Boulevard mirrors the image to face left.
const POSES = {
  idle: "floating calmly upright in the air, body turned slightly to the right, eyes open and bright, a small gentle smile, front paws relaxed against its chest, tail curled behind it",
  point:
    "floating in the air and pointing eagerly to the right with one front paw fully outstretched, its whole body leaning to the right, eyes open and looking to the right, an encouraging open smile",
  excited:
    "bouncing in the air with sudden excitement, eyes wide open and sparkling, mouth open in a delighted gasp, ears straight up, both front paws raised beside its face, tail fluffed up",
  celebrate:
    "leaping high in the air in celebration, both front paws thrown up above its head, eyes squeezed shut with joy, a huge open-mouthed smile, tail swirling behind it",
  curious:
    "floating in the air with its head tilted to one side, one ear up and one ear down, eyes open and curious, one front paw raised to its chin as if wondering",
};

const promptFor = (pose) =>
  `Draw this exact same character again in a new pose: the same small fluffy white arctic fox with the same blue pom-pom hat, lilac scarf and little blue gift satchel, in the same soft 3D animated-film style with the same proportions, fur and colours. New pose: ${pose}. Show the whole body including the whole tail, centred with empty space around it. The background is a completely plain, flat, dark navy blue with nothing in it: no ground, no snow, no sky, no aurora, no sparkles, no shadow, no text.`;

const project = process.env.VERTEX_PROJECT?.trim();
const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!project && !apiKey) {
  console.error("Set VERTEX_PROJECT or GEMINI_API_KEY in .env.local first.");
  process.exit(1);
}
const ai = project
  ? new GoogleGenAI({
      vertexai: true,
      project,
      location: process.env.VERTEX_LOCATION?.trim() || "us-central1",
    })
  : new GoogleGenAI({ apiKey });
const fallbackAi = project
  ? new GoogleGenAI({ vertexai: true, project, location: FALLBACK.location })
  : null;

const args = process.argv.slice(2);
const force = args.includes("--force");
const wanted = args.filter((arg) => !arg.startsWith("--"));
const all = ["happy", ...Object.keys(POSES)];
const poses = (wanted.length ? wanted : all).filter((pose) => {
  if (all.includes(pose)) return true;
  console.error(`Unknown pose "${pose}". Choose from: ${all.join(", ")}`);
  return false;
});

const referencePart = {
  inlineData: { data: readFileSync(reference).toString("base64"), mimeType: "image/png" },
};

async function requestImage(client, model, prompt) {
  const response = await client.models.generateContent({
    model,
    contents: [{ role: "user", parts: [referencePart, { text: prompt }] }],
    config: { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
  });
  const image = (response.candidates?.[0]?.content?.parts ?? []).find(
    (part) => part.inlineData?.data,
  )?.inlineData;
  if (!image?.data) throw new Error("no image returned");
  return image;
}

const scratch = mkdtempSync(path.join(tmpdir(), "companion-"));
const cut = (from, to) =>
  execFileSync("swift", [cutout, from, to, String(SIZE)], { stdio: ["ignore", "pipe", "ignore"] })
    .toString()
    .trim();

async function generate(pose) {
  const file = path.join(outDir, `${pose}.png`);
  if (existsSync(file) && !force) return "skipped (already exists; use --force to replace)";
  if (pose === "happy") return `cut from the reference image, ${cut(reference, file)}`;

  let image;
  let via = MODEL;
  let lastError;
  for (let attempt = 1; attempt <= ATTEMPTS && !image; attempt += 1) {
    try {
      image = await requestImage(ai, MODEL, promptFor(POSES[pose]));
    } catch (caught) {
      lastError = caught;
    }
  }
  if (!image && fallbackAi) {
    try {
      image = await requestImage(fallbackAi, FALLBACK.model, promptFor(POSES[pose]));
      via = FALLBACK.model;
    } catch (caught) {
      lastError = caught;
    }
  }
  if (!image) throw lastError;

  const raw = path.join(scratch, `${pose}.${image.mimeType === "image/jpeg" ? "jpg" : "png"}`);
  writeFileSync(raw, Buffer.from(image.data, "base64"));
  return `generated with ${via}, ${cut(raw, file)}`;
}

mkdirSync(outDir, { recursive: true });
let failed = 0;
for (const pose of poses) {
  const startedAt = Date.now();
  try {
    const result = await generate(pose);
    console.log(`${pose}: ${result} in ${Math.round((Date.now() - startedAt) / 1000)}s`);
  } catch (caught) {
    failed += 1;
    console.log(`${pose}: FAILED ${String(caught?.message ?? caught).slice(0, 300)}`);
  }
}
console.log(failed ? `${failed} pose(s) failed; run again to retry.` : "All poses ready.");
process.exit(failed ? 1 : 0);
