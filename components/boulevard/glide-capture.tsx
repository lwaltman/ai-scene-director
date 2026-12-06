"use client";

import { ReactorView } from "@reactor-team/js-sdk";
import { useEffect, useRef, useState } from "react";

import { OrbisShell } from "@/components/orbis-shell";
import type { OrbisSession } from "@/hooks/use-orbis-session";
import { CATEGORY_IDS, type CategoryId } from "@/lib/boulevard/types";
import { SCENES, glidePrompt, glideSteer } from "@/lib/boulevard/world";
import { ORBIS_DYNAMIC, ORBIS_STABLE } from "@/lib/orbis";

// Records the walk from the boulevard to each storefront, once, so the
// Boulevard can play it the moment a storefront is clicked. Live, the same
// shot takes several seconds to start and cannot be relied on mid-demo.
//
// Open /capture and press Record, or add ?run=1 to start at once and
// ?only=travel,gifts to record some of them. ?model=stable uses Orbis Stable,
// and ?steer=1 also sends a short steering prompt as each recording starts.
// Each clip is drawn to a 1600x900 canvas, recorded, and saved by the
// dev-only route /api/dev/glide into public/glides.

const WIDTH = 1600;
const HEIGHT = 900;
// The Boulevard plays under three seconds of each clip.
const RECORD_MS = 4_000;
const BITS_PER_SECOND = 7_000_000;
// Recording starts at the first frame that still looks like the start image,
// so the clip opens on the boulevard the shopper is already looking at.
const START_MATCH = 0.4;
const FIRST_FRAME_TIMEOUT_MS = 30_000;
// About six minutes of asking before giving up.
const CONNECT_ATTEMPTS = 28;
const CONNECT_RETRY_MS = 13_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function luminance(source: CanvasImageSource, canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const values = new Float32Array(canvas.width * canvas.height);
  for (let index = 0; index < values.length; index += 1) {
    values[index] =
      0.299 * data[index * 4] + 0.587 * data[index * 4 + 1] + 0.114 * data[index * 4 + 2];
  }
  return values;
}

function frameMatch(a: Float32Array, b: Float32Array) {
  const mean = (values: Float32Array) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const meanA = mean(a);
  const meanB = mean(b);
  let cross = 0;
  let squareA = 0;
  let squareB = 0;
  for (let index = 0; index < a.length; index += 1) {
    cross += (a[index] - meanA) * (b[index] - meanB);
    squareA += (a[index] - meanA) ** 2;
    squareB += (b[index] - meanB) ** 2;
  }
  return squareA && squareB ? cross / Math.sqrt(squareA * squareB) : 0;
}

export function GlideCapture() {
  // Chosen before anything connects: changing the model rebuilds the Reactor
  // connection, which would drop a recording that had already begun.
  const [modelName, setModelName] = useState<string | null>(null);
  useEffect(() => {
    const stable = new URLSearchParams(window.location.search).get("model") === "stable";
    setModelName(stable ? ORBIS_STABLE : ORBIS_DYNAMIC);
  }, []);
  if (!modelName) return null;
  return (
    <OrbisShell modelName={modelName}>
      {(session) => <Recorder session={session} modelName={modelName} />}
    </OrbisShell>
  );
}

function Recorder({ session, modelName }: { session: OrbisSession; modelName: string }) {
  const [log, setLog] = useState<string[]>([]);
  const [recording, setRecording] = useState(false);
  const viewRef = useRef<HTMLDivElement>(null);
  const latest = useRef(session);
  latest.current = session;
  const say = (line: string) => setLog((current) => [...current, line]);

  const record = async (scenes: CategoryId[]) => {
    if (recording) return;
    setRecording(true);
    try {
      const live = () => latest.current;
      // Reactor answers "no available capacity" when every server is busy.
      // That usually clears, so keep asking for a while.
      for (let attempt = 1; !live().connected; attempt += 1) {
        if (await live().connectSession()) break;
        await pause(200);
        const busy = /capacity|\b429\b/i.test(live().error);
        if (!busy || attempt >= CONNECT_ATTEMPTS) {
          throw new Error(`Could not connect: ${live().error || "unknown"}`);
        }
        say(`All Orbis servers are busy; trying again (${attempt} of ${CONNECT_ATTEMPTS - 1})`);
        await pause(CONNECT_RETRY_MS);
      }

      const stillResponse = await fetch(SCENES.boulevard.image.src);
      const stillBlob = await stillResponse.blob();
      const file = new File([stillBlob], "boulevard.png", { type: "image/png" });
      const stillImage = await createImageBitmap(stillBlob);
      const sample = document.createElement("canvas");
      sample.width = 64;
      sample.height = 36;
      const reference = luminance(stillImage, sample);

      const canvas = document.createElement("canvas");
      canvas.width = WIDTH;
      canvas.height = HEIGHT;
      const context = canvas.getContext("2d")!;
      const mimeType = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm"].find(
        (type) => MediaRecorder.isTypeSupported(type),
      );
      if (!mimeType) throw new Error("This browser cannot record video");
      const extension = mimeType.startsWith("video/mp4") ? "mp4" : "webm";

      for (const scene of scenes) {
        say(`${scene}: starting`);
        if (live().runStarted) {
          await live().reset();
          await pause(700);
        }
        const started = await live().startFromNanoOutput(file, glidePrompt(scene));
        if (!started) {
          await pause(200);
          say(`${scene}: FAILED to start: ${live().error || "unknown"}`);
          continue;
        }

        // Wait for the first frame of this run that looks like the still.
        const waitStart = Date.now();
        let video: HTMLVideoElement | null = null;
        let match = 0;
        let best = -1;
        while (Date.now() - waitStart < FIRST_FRAME_TIMEOUT_MS) {
          video = viewRef.current?.querySelector("video") ?? null;
          if (video?.videoWidth) {
            match = frameMatch(reference, luminance(video, sample));
            best = Math.max(best, match);
            if (match >= START_MATCH) break;
          }
          await pause(60);
        }
        if (!video?.videoWidth || match < START_MATCH) {
          say(`${scene}: FAILED, no frame matched the still (best ${best.toFixed(2)})`);
          continue;
        }

        const source = video;
        const stream = canvas.captureStream(30);
        const recorder = new MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond: BITS_PER_SECOND,
        });
        const chunks: Blob[] = [];
        recorder.ondataavailable = (event) => {
          if (event.data.size) chunks.push(event.data);
        };
        const stopped = new Promise<void>((resolve) => {
          recorder.onstop = () => resolve();
        });
        const draw = setInterval(() => context.drawImage(source, 0, 0, WIDTH, HEIGHT), 1_000 / 30);
        context.drawImage(source, 0, 0, WIDTH, HEIGHT);
        recorder.start(500);
        if (new URLSearchParams(window.location.search).get("steer") === "1") {
          live().sendSteer(glideSteer(scene));
        }
        await pause(RECORD_MS);
        const endMatch = frameMatch(reference, luminance(source, sample));
        recorder.stop();
        await stopped;
        clearInterval(draw);

        const clip = new Blob(chunks, { type: mimeType });
        const response = await fetch(`/api/dev/glide?scene=${scene}&ext=${extension}`, {
          method: "POST",
          body: clip,
        });
        const saved = (await response.json().catch(() => null)) as { file?: string; error?: string } | null;
        say(
          response.ok
            ? `${scene}: saved ${saved?.file} (${Math.round(clip.size / 1024)} KB, start match ${match.toFixed(2)}, end match ${endMatch.toFixed(2)})`
            : `${scene}: FAILED to save: ${saved?.error || response.status}`,
        );
      }
      say("done");
    } catch (caught) {
      say(`FAILED: ${caught instanceof Error ? caught.message : String(caught)}`);
    } finally {
      if (latest.current.connected) await latest.current.disconnectSession();
      setRecording(false);
    }
  };

  const chosen = () => {
    const only = new URLSearchParams(window.location.search).get("only");
    const wanted = only ? only.split(",") : [...CATEGORY_IDS];
    return CATEGORY_IDS.filter((id) => wanted.includes(id));
  };

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("run") === "1") void record(chosen());
    // Runs once on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mhb mhb-capture">
      <div className="mhb-capture-view" ref={viewRef}>
        {session.connected && session.runStarted && (
          <ReactorView track="main_video" audioTrack="main_audio" muted videoObjectFit="cover" />
        )}
      </div>
      <div className="mhb-capture-side">
        <h1>Record storefront glides</h1>
        <p>
          Records a four-second walk from the boulevard to each storefront on {modelName} and saves
          it to <code>public/glides</code>. Keep this tab visible while it runs.
        </p>
        <button type="button" className="mhb-gold" disabled={recording} onClick={() => void record(chosen())}>
          {recording ? "Recording…" : "Record"}
        </button>
        <ol id="capture-log">
          {log.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
