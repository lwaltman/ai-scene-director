// Animates the hunter: turns each still pose into a run-cycle sprite sheet.
//
//   node --env-file=.env.local scripts/generate-walk-cycles.mjs [down up side] [--force]
//
// For each direction, the still sprite is put on a plain background and
// given to Veo as the first frame, with a prompt to run on the spot. All
// three directions run, at the same pace, so the hunter does not change gait
// when turning. The frames are taken from after the hunter has got up to
// speed, so the standing (or leaping) still never appears in the cycle.
// scripts/walk-sheet.swift then cuts the
// character out of evenly spaced frames and packs them into
// public/relic/sprites/hunter-walk-<direction>.png: 48 frames in an 8 x 6
// grid of 480 x 280 cells, which is what game/relic/actors.ts expects.
// The clips are kept in images/relic/walk, so a sheet can be re-cut without
// paying for the video again.
//
// Needs VERTEX_PROJECT in .env.local and `gcloud auth application-default
// login` (see .env.example), and macOS 14 or later for the cut-out.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GoogleGenAI } from "@google/genai";

const MODEL = process.env.VEO_MODEL?.trim() || "veo-3.1-fast-generate-001";
const SECONDS = 4;
const FRAMES = 48;
// Wide enough that height, not a streaming coat, sets the scale.
const CELL = [480, 280];
const COLUMNS = 8;
const POLL_MS = 10_000;
const GIVE_UP_MS = 8 * 60_000;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const spriteDir = path.join(root, "public", "relic", "sprites");
const workDir = path.join(root, "images", "relic", "walk");
const tool = path.join(root, "scripts", "walk-sheet.swift");

const RULES =
  "The camera is locked off and does not move. The character stays in exactly the same place in the centre of the frame and stays exactly the same size, as if on a treadmill, for the whole shot. The background stays a completely plain, flat, light grey with nothing in it: no floor, no shadow, no scenery, no other characters. The character's design, clothes and colours do not change.";

const RUN =
  "a steady, even run at a jogging pace, a clean looping run cycle like a video game character animation: knees lifting, legs striding, arms pumping, the long coat streaming";
// Seen head-on or from behind, a run is told from a walk by the bounce, the
// arms and how much of the legs shows, so those are asked for by name.
const BOUNCE =
  "an energetic jog with a clear, exaggerated run cycle like a video game character animation: the whole body bounces up and down with every stride, both feet leave the ground between steps, the knees lift high, the bent elbows pump hard at the sides, and the long coat flies open and flaps so that both legs are clearly visible from the thigh down";

// loop: the still is also the last frame. from/to: the part of the clip used.
const MOVES = {
  down: {
    prompt: `The character runs on the spot straight toward the camera: ${BOUNCE}. The character starts running at once and keeps running at the same fast, even pace until the end. ${RULES}`,
    loop: false,
    from: 0.3,
    to: 1,
  },
  up: {
    prompt: `The character, seen from behind, runs on the spot straight away from the camera: ${BOUNCE}, and the heels kick up behind with each stride. The character starts running at once and keeps running at the same fast, even pace until the end. ${RULES}`,
    loop: false,
    from: 0.3,
    to: 1,
  },
  // The sideways still is a leap, which no run passes through, so the clip
  // is not looped on it: the frames come from after the run has settled.
  side: {
    prompt: `The character runs on the spot facing right, ${RUN} behind. The character is seen in strict side profile for the whole shot: the body and head always face exactly to the right, the chest never turns toward the camera and the back never turns toward it. The character stays upright, starts running at once and keeps running at the same pace until the end. ${RULES}`,
    loop: false,
    from: 0.3,
    to: 1,
  },
};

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
const directions = (wanted.length ? wanted : Object.keys(MOVES)).filter((name) => MOVES[name]);

const swift = (...rest) =>
  execFileSync("swift", [tool, ...rest], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();

async function film(direction, clip) {
  const start = path.join(workDir, `${direction}-start.jpg`);
  swift("compose", path.join(spriteDir, `hunter-${direction}.png`), start);
  const frame = { imageBytes: readFileSync(start).toString("base64"), mimeType: "image/jpeg" };
  let operation = await ai.models.generateVideos({
    model: MODEL,
    prompt: MOVES[direction].prompt,
    image: frame,
    config: {
      ...(MOVES[direction].loop ? { lastFrame: frame } : {}),
      aspectRatio: "16:9",
      durationSeconds: SECONDS,
      resolution: "720p",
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
  if (operation.error) throw new Error(JSON.stringify(operation.error).slice(0, 300));
  const video = operation.response?.generatedVideos?.[0]?.video;
  if (!video?.videoBytes) {
    const reasons = operation.response?.raiMediaFilteredReasons?.join("; ");
    throw new Error(reasons ? `filtered: ${reasons}` : "Veo returned no video");
  }
  writeFileSync(clip, Buffer.from(video.videoBytes, "base64"));
}

mkdirSync(workDir, { recursive: true });
let failed = 0;
for (const direction of directions) {
  const clip = path.join(workDir, `${direction}.mp4`);
  const sheet = path.join(spriteDir, `hunter-walk-${direction}.png`);
  const startedAt = Date.now();
  try {
    if (!existsSync(clip) || force) await film(direction, clip);
    const { from, to } = MOVES[direction];
    const note = swift(
      "sheet", clip, sheet, String(FRAMES), String(CELL[0]), String(CELL[1]), String(COLUMNS),
      String(from), String(to),
    );
    console.log(`${direction}: ${note} in ${Math.round((Date.now() - startedAt) / 1000)}s`);
  } catch (caught) {
    failed += 1;
    console.log(`${direction}: FAILED ${String(caught?.message ?? caught).slice(0, 300)}`);
  }
}
process.exit(failed ? 1 : 0);
