// Generates the walk from the boulevard into each storefront with Veo.
//
//   node --env-file=.env.local scripts/generate-walkin-clips.mjs [scene ...] [--force]
//
// Veo is given the boulevard image as the first frame and the storefront
// image as the last frame, so the clip starts on the street the shopper is
// looking at and arrives exactly on the storefront still. The clips are made
// once, saved to public/glides/<scene>-walkin.mp4 and listed in
// public/glides/manifest.json, which the Boulevard reads.
//
// Needs VERTEX_PROJECT in .env.local and `gcloud auth application-default
// login` (see .env.example). Options, as environment variables:
//   VEO_MODEL     default veo-3.1-fast-generate-001
//   VEO_SECONDS   default 8
//   VEO_RESOLUTION default 1080p

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GoogleGenAI } from "@google/genai";

const MODEL = process.env.VEO_MODEL?.trim() || "veo-3.1-fast-generate-001";
const SECONDS = Number(process.env.VEO_SECONDS) || 8;
const RESOLUTION = process.env.VEO_RESOLUTION?.trim() || "1080p";
const POLL_MS = 10_000;
const GIVE_UP_MS = 8 * 60_000;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "public", "glides");
const manifestPath = path.join(outDir, "manifest.json");

// Each storefront: its start image and how the walk to it is described.
const STORES = {
  fashion: {
    image: "02-fashion-house.png",
    walk: "toward the shop window on the far left with the mannequins in a cream fur coat and a red gown, through its doorway, and into a fashion boutique with marble floors, a crystal chandelier and burgundy velvet",
  },
  beauty: {
    image: "03-beauty-atelier.png",
    walk: "toward the arched shop window on the left, arriving in front of a beauty boutique with tall curved glass windows, a pink marble counter and shelves of pink and gold bottles",
  },
  technology: {
    image: "04-technology-gallery.png",
    walk: "toward the blue-lit shop window in the middle of the street, arriving in front of a technology boutique with an open glass doorway, headphones on marble plinths and glowing screens inside",
  },
  travel: {
    image: "05-winter-escape.png",
    walk: "toward the shop window on the right with the silver suitcase and wooden skis, arriving in front of a winter travel boutique with curved glass windows, down parkas and leather luggage inside",
  },
  gifts: {
    image: "06-curated-gift-room.png",
    walk: "toward the rounded shop window on the far right with the teddy bear and the snow globe, arriving in front of a gift boutique with an open glass doorway, wrapped gifts and a decorated tree inside",
  },
};

const promptFor = (store) =>
  `One continuous, smooth forward tracking shot at eye level, with no cuts. The camera starts on a snowy luxury shopping boulevard at night and glides steadily ${store.walk}. Snow falls softly throughout, warm golden string lights glow, and the wet stone pavement reflects the light. The street is empty of people. Photorealistic, steady camera, natural motion.`;

const project = process.env.VERTEX_PROJECT?.trim();
if (!project) {
  console.error("Set VERTEX_PROJECT in .env.local first.");
  process.exit(1);
}
const ai = new GoogleGenAI({
  vertexai: true,
  project,
  location: process.env.VERTEX_LOCATION?.trim() || "us-central1",
});

const args = process.argv.slice(2);
const force = args.includes("--force");
const wanted = args.filter((arg) => !arg.startsWith("--"));
const scenes = (wanted.length ? wanted : Object.keys(STORES)).filter((scene) => {
  if (STORES[scene]) return true;
  console.error(`Unknown scene "${scene}". Choose from: ${Object.keys(STORES).join(", ")}`);
  return false;
});

// Veo takes frames as JPEG; 1280 px wide keeps each request small.
const scratch = mkdtempSync(path.join(tmpdir(), "walkin-"));
function frame(file) {
  const out = path.join(scratch, `${path.basename(file, ".png")}.jpg`);
  if (!existsSync(out)) {
    execFileSync(
      "sips",
      ["-z", "720", "1280", "-s", "format", "jpeg", "-s", "formatOptions", "90", path.join(root, "images", file), "--out", out],
      { stdio: "ignore" },
    );
  }
  return { imageBytes: readFileSync(out).toString("base64"), mimeType: "image/jpeg" };
}

// Veo returns about 50 MB for eight seconds. macOS's avconvert re-encodes
// that to under 10 MB at the same size, with no visible loss at this scale.
// Without avconvert the clip is kept as Veo returned it.
const COMPRESS_OVER_BYTES = 20 * 1024 * 1024;
function compress(file) {
  const full = path.join(outDir, file);
  if (statSync(full).size < COMPRESS_OVER_BYTES) return;
  const smaller = path.join(scratch, file);
  try {
    execFileSync(
      "avconvert",
      ["--preset", "Preset1920x1080", "--source", full, "--output", smaller, "--replace"],
      { stdio: "ignore" },
    );
    renameSync(smaller, full);
  } catch {
    // Not macOS, or the conversion failed: keep the original.
  }
}

function saveManifest(scene, file) {
  let manifest = {};
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch {
    // No manifest yet.
  }
  // A new clip plays through to the storefront still. Watch it, and if Veo
  // wanders or melts one shop into another, add "end" (the second at which
  // the camera reaches the right window) and "focus" ({ x, y } of that
  // window in the frame, in percent) to its manifest entry by hand.
  // The version makes browsers fetch a new clip.
  manifest[scene] = { src: `/glides/${file}?v=${Date.now()}`, kind: "walkin" };
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

async function generate(scene) {
  const store = STORES[scene];
  const file = `${scene}-walkin.mp4`;
  if (existsSync(path.join(outDir, file)) && !force) {
    // The manifest is left alone: it may hold an "end" and "focus" chosen
    // for this clip, or leave the clip out because it was not usable.
    return "skipped (already exists; use --force to replace)";
  }

  let operation = await ai.models.generateVideos({
    model: MODEL,
    prompt: promptFor(store),
    image: frame("01-midnight-holiday-boulevard.png"),
    config: {
      lastFrame: frame(store.image),
      aspectRatio: "16:9",
      durationSeconds: SECONDS,
      resolution: RESOLUTION,
      numberOfVideos: 1,
      generateAudio: false,
    },
  });

  const startedAt = Date.now();
  while (!operation.done) {
    if (Date.now() - startedAt > GIVE_UP_MS) throw new Error("timed out waiting for Veo");
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    operation = await ai.operations.getVideosOperation({ operation });
  }
  if (operation.error) throw new Error(JSON.stringify(operation.error).slice(0, 400));

  const response = operation.response;
  const video = response?.generatedVideos?.[0]?.video;
  if (!video?.videoBytes) {
    const reasons = response?.raiMediaFilteredReasons?.join("; ");
    throw new Error(reasons ? `filtered: ${reasons}` : "Veo returned no video");
  }
  const bytes = Buffer.from(video.videoBytes, "base64");
  writeFileSync(path.join(outDir, file), bytes);
  compress(file);
  saveManifest(scene, file);
  return `saved ${file} (${Math.round(statSync(path.join(outDir, file)).size / 1024)} KB)`;
}

mkdirSync(outDir, { recursive: true });
console.log(`Veo model ${MODEL}, ${SECONDS}s at ${RESOLUTION}`);
let failed = 0;
// One at a time: each clip takes a minute or two.
for (const scene of scenes) {
  const startedAt = Date.now();
  try {
    const result = await generate(scene);
    console.log(`${scene}: ${result} in ${Math.round((Date.now() - startedAt) / 1000)}s`);
  } catch (caught) {
    failed += 1;
    console.log(`${scene}: FAILED ${String(caught?.message ?? caught).slice(0, 500)}`);
  }
}
process.exit(failed ? 1 : 0);
