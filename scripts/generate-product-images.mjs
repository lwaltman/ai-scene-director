// Generates the placeholder product photos for the sample catalogue.
//
//   node --env-file=.env.local scripts/generate-product-images.mjs [--force]
//
// Uses Vertex AI when VERTEX_PROJECT is set (see .env.example), otherwise
// GEMINI_API_KEY, which needs a paid tier for the image model. Images that
// already exist are skipped unless --force is given. Output goes to
// public/products/<product id>.jpg, resized with macOS `sips` when available.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GoogleGenAI } from "@google/genai";

const MODEL = "gemini-2.5-flash-image";
// On a trial billing account Vertex answers this model only some of the
// time (403, or no answer at all), so each image is tried a few times, one
// at a time, and then on a lighter model in the global region.
const FALLBACK = { model: "gemini-3.1-flash-lite-image", location: "global" };
const ATTEMPTS = 3;
const CONCURRENCY = 1;
const TIMEOUT_MS = 40_000;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "public", "products");
const catalog = JSON.parse(
  readFileSync(path.join(root, "lib/server/commerce/sample-catalog.json"), "utf8"),
);
const force = process.argv.includes("--force");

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

async function requestImage(client, model, prompt) {
  const response = await client.models.generateContent({
    model,
    contents: prompt,
    config: { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
  });
  const image = (response.candidates?.[0]?.content?.parts ?? []).find(
    (part) => part.inlineData?.data,
  )?.inlineData;
  if (!image?.data) throw new Error("no image returned");
  return image;
}

const promptFor = (product) =>
  `A luxury catalogue product photograph of ${product.imagePrompt}. The product is centred and fills most of a square frame, resting on polished dark marble against a deep midnight-blue backdrop with soft out-of-focus warm golden lights behind it. Warm key light, gentle reflection on the marble. One product only, no people, no text, no logos, no watermark.`;

async function generate(product) {
  const file = path.join(outDir, `${product.id}.jpg`);
  if (existsSync(file) && !force) return "skipped";
  let image;
  let via = MODEL;
  let lastError;
  for (let attempt = 1; attempt <= ATTEMPTS && !image; attempt += 1) {
    try {
      image = await requestImage(ai, MODEL, promptFor(product));
    } catch (caught) {
      lastError = caught;
    }
  }
  if (!image && fallbackAi) {
    try {
      image = await requestImage(fallbackAi, FALLBACK.model, promptFor(product));
      via = FALLBACK.model;
    } catch (caught) {
      lastError = caught;
    }
  }
  if (!image) throw lastError;

  const extension = image.mimeType === "image/jpeg" ? "jpg" : "png";
  const raw = path.join(outDir, `${product.id}.raw.${extension}`);
  writeFileSync(raw, Buffer.from(image.data, "base64"));
  try {
    // 720 px JPEG keeps each card image near 100 KB.
    execFileSync(
      "sips",
      ["-Z", "720", "-s", "format", "jpeg", "-s", "formatOptions", "82", raw, "--out", file],
      { stdio: "ignore" },
    );
    execFileSync("rm", [raw]);
  } catch {
    // No sips (not macOS): keep the image as the model returned it.
    renameSync(raw, file);
  }
  return `generated with ${via}`;
}

mkdirSync(outDir, { recursive: true });
const queue = [...catalog.products];
let failed = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let product = queue.shift(); product; product = queue.shift()) {
      const startedAt = Date.now();
      try {
        const result = await generate(product);
        console.log(`${product.id}: ${result} (${Date.now() - startedAt} ms)`);
      } catch (caught) {
        failed += 1;
        console.log(
          `${product.id}: FAILED ${String(caught?.message ?? caught).slice(0, 200)}`,
        );
      }
    }
  }),
);
console.log(failed ? `${failed} image(s) failed; run again to retry.` : "All images ready.");
process.exit(failed ? 1 : 0);
