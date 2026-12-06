import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

import { CATEGORY_IDS } from "@/lib/boulevard/types";

// Saves a glide clip recorded on /capture into public/glides, and lists it in
// public/glides/manifest.json. Development only: it writes into the project.

const MAX_BYTES = 40 * 1024 * 1024;
const EXTENSIONS = ["webm", "mp4"];

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Only available in development" }, { status: 404 });
  }
  const url = new URL(request.url);
  const scene = CATEGORY_IDS.find((id) => id === url.searchParams.get("scene"));
  const extension = EXTENSIONS.find((item) => item === url.searchParams.get("ext"));
  if (!scene || !extension) {
    return NextResponse.json({ error: "A scene and an extension are required" }, { status: 400 });
  }
  const bytes = Buffer.from(await request.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_BYTES) {
    return NextResponse.json({ error: "The clip is empty or too large" }, { status: 413 });
  }

  const directory = path.join(process.cwd(), "public", "glides");
  await mkdir(directory, { recursive: true });
  const file = `${scene}.${extension}`;
  await writeFile(path.join(directory, file), bytes);

  const manifestPath = path.join(directory, "manifest.json");
  let manifest: Record<string, unknown> = {};
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch {
    // No manifest yet.
  }
  // The version makes the browser fetch a re-recorded clip.
  // "drift": recorded Orbis footage, which the Boulevard pushes in on.
  manifest[scene] = { src: `/glides/${file}?v=${Date.now()}`, kind: "drift" };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  return NextResponse.json({ file, bytes: bytes.length });
}
