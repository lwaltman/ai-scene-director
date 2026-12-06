"use client";

import { ReactorView } from "@reactor-team/js-sdk";
import { AnimatePresence, motion } from "motion/react";
import Image, { type StaticImageData } from "next/image";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Snow } from "@/components/boulevard/snow";
import type { SnowLevel } from "@/lib/boulevard/types";

/** What the stage needs to know about a scene: a name for it and its still. */
export type StageScene = { id: string; image: StaticImageData };

// Orbis does not hold the framing of the start image for long: within a few
// seconds the camera walks off down the street, and then the hotspots no
// longer sit on their storefronts. It also shows black or stale frames for a
// moment after a scene swap. So the live layer is shown only while its
// frames match the scene's still: every CHECK_MS a small greyscale copy of
// the live frame is compared with the still. The layer fades in once they
// match, and fades out, calling onDrift, when they stop matching.
const CHECK_MS = 800;
const SHOW_THRESHOLD = 0.55;
const DRIFT_THRESHOLD = 0.45;
const DRIFT_STRIKES = 2;
// Give up waiting for matching frames after this long.
const APPEAR_TIMEOUT_MS = 25_000;
const SAMPLE_W = 64;
const SAMPLE_H = 36;

/**
 * The doorway being entered, as percentages of the frame.
 */
export type Focus = {
  x: number;
  y: number;
  /**
   * Set when a clip has already made the move. "dissolve": the new still
   * fades up under the clip. "match": the clip ends on the new still, so the
   * still is simply put in place with no blur or settle.
   */
  cut?: "dissolve" | "match";
};

// How a scene's still arrives and leaves. Leaving toward a doorway pushes
// the camera into it; AnimatePresence hands the doorway to the leaving still.
const STILL_VARIANTS = {
  enter: (focus: Focus | null) =>
    focus?.cut === "match"
      ? { opacity: 0, scale: 1, filter: "blur(0px)" }
      : { opacity: 0, scale: 1.08, filter: "blur(14px)" },
  // After a push into a doorway, hold back so the push is seen first.
  shown: (focus: Focus | null) => ({
    opacity: 1,
    scale: 1,
    filter: "blur(0px)",
    transition: {
      duration: focus?.cut === "match" ? 0.15 : 1.1,
      delay: focus ? (focus.cut ? 0.05 : 0.65) : 0,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  }),
  exit: (focus: Focus | null) =>
    focus?.cut
      ? { opacity: 0, transition: { duration: 0.15 } }
      : focus
      ? {
          opacity: 0,
          scale: 2.6,
          filter: "blur(8px)",
          transformOrigin: `${focus.x}% ${focus.y}%`,
          transition: {
            duration: 1.3,
            ease: [0.5, 0, 0.75, 0.4] as const,
            opacity: { duration: 0.7, delay: 0.6 },
            transformOrigin: { duration: 0 },
          },
        }
      : { opacity: 0, scale: 1.03 },
};

function luminance(source: CanvasImageSource, canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  try {
    context.drawImage(source, 0, 0, SAMPLE_W, SAMPLE_H);
    const { data } = context.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
    const values = new Float32Array(SAMPLE_W * SAMPLE_H);
    for (let index = 0; index < values.length; index += 1) {
      values[index] =
        0.299 * data[index * 4] + 0.587 * data[index * 4 + 1] + 0.114 * data[index * 4 + 2];
    }
    return values;
  } catch {
    return null;
  }
}

/** Correlation of two small greyscale frames: 1 is the same picture. */
function frameMatch(a: Float32Array, b: Float32Array) {
  let meanA = 0;
  let meanB = 0;
  for (let index = 0; index < a.length; index += 1) {
    meanA += a[index];
    meanB += b[index];
  }
  meanA /= a.length;
  meanB /= b.length;
  let cross = 0;
  let squareA = 0;
  let squareB = 0;
  for (let index = 0; index < a.length; index += 1) {
    const da = a[index] - meanA;
    const db = b[index] - meanB;
    cross += da * db;
    squareA += da * da;
    squareB += db * db;
  }
  return squareA && squareB ? cross / Math.sqrt(squareA * squareB) : 0;
}

/**
 * The full-screen world. One 16:9 box, scaled to cover the window, holds
 * three aligned layers: the scene's still image, the live Orbis video on top
 * of it once that is running, and whatever is passed as children (hotspots).
 * The still shows at once and stays underneath, so a scene change is instant
 * and the world survives Orbis being busy or the session ending.
 */
export function WorldStage({
  scene,
  mountVideo,
  showVideo,
  muted,
  snow,
  spotlights,
  dimmed,
  preload,
  focus,
  onDrift,
  children,
}: {
  /**
   * Where the camera pushes in as this scene is left, as percentages: the
   * doorway being entered. Null for an ordinary crossfade.
   */
  focus: Focus | null;
  /** The live video stopped showing the scene's framing, or never did. */
  onDrift?: () => void;
  scene: StageScene;
  /** Scenes whose stills should load now, so moving to them is instant. */
  preload: StageScene[];
  /** Whether an Orbis run exists to attach a video element to. */
  mountVideo: boolean;
  /** Whether that run is showing this scene. */
  showVideo: boolean;
  muted: boolean;
  /** How much snow falls over the scene. Leave out for none. */
  snow?: SnowLevel;
  /** Emphasised points, as percentages; the rest of the scene darkens. */
  spotlights: { x: number; y: number }[];
  /** Darken the whole scene, behind the intent gate. */
  dimmed: boolean;
  children?: ReactNode;
}) {
  const [liveVisible, setLiveVisible] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const driftHandler = useRef(onDrift);
  driftHandler.current = onDrift;
  useEffect(() => {
    setLiveVisible(false);
    if (!showVideo) return;
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_W;
    canvas.height = SAMPLE_H;
    const startedAt = Date.now();
    let visible = false;
    let strikes = 0;
    const giveUp = () => {
      clearInterval(timer);
      setLiveVisible(false);
      driftHandler.current?.();
    };
    const timer = setInterval(() => {
      if (document.hidden) return;
      const stage = stageRef.current;
      const video = stage?.querySelector<HTMLVideoElement>(".mhb-live video");
      const still = stage?.querySelector<HTMLImageElement>(
        `.mhb-still[data-scene="${scene.id}"] img`,
      );
      const reference = still?.complete ? luminance(still, canvas) : null;
      const frame = reference && video?.videoWidth ? luminance(video, canvas) : null;
      const match = reference && frame ? frameMatch(reference, frame) : null;
      if (match !== null) console.debug("Live world: frame match", match.toFixed(2));

      if (!visible) {
        if (match !== null && match >= SHOW_THRESHOLD) {
          visible = true;
          setLiveVisible(true);
        } else if (Date.now() - startedAt > APPEAR_TIMEOUT_MS) {
          giveUp();
        }
        return;
      }
      if (match === null) return;
      strikes = match < DRIFT_THRESHOLD ? strikes + 1 : 0;
      if (strikes >= DRIFT_STRIKES) giveUp();
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, [showVideo, scene.id]);

  // One mask layer per spotlight; intersecting them leaves a hole at each.
  const mask = spotlights
    .map(
      (spot) =>
        `radial-gradient(ellipse 15% 34% at ${spot.x}% ${spot.y}%, transparent 35%, #000 100%)`,
    )
    .join(", ");

  return (
    <div className="mhb-world">
      <div ref={stageRef} className={`mhb-stage${liveVisible ? " mhb-stage-live" : ""}`}>
        <AnimatePresence initial={false} custom={focus}>
          <motion.div
            key={scene.id}
            data-scene={scene.id}
            className="mhb-still"
            custom={focus}
            variants={STILL_VARIANTS}
            initial="enter"
            animate="shown"
            exit="exit"
            transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <Image
              src={scene.image}
              alt=""
              fill
              priority
              sizes="100vw"
              placeholder="blur"
              style={{ objectFit: "cover" }}
            />
          </motion.div>
        </AnimatePresence>

        <div className="mhb-preload" aria-hidden="true">
          {preload
            .filter((item) => item.id !== scene.id)
            .map((item) => (
              <Image key={item.id} src={item.image} alt="" fill sizes="100vw" loading="eager" />
            ))}
        </div>

        {mountVideo && (
          <div className="mhb-live" style={{ opacity: liveVisible ? 1 : 0 }}>
            <ReactorView
              track="main_video"
              audioTrack="main_audio"
              muted={muted}
              videoObjectFit="cover"
            />
          </div>
        )}

        <AnimatePresence>
          {spotlights.length > 0 && (
            <motion.div
              key="spotlight"
              className="mhb-spotlight"
              style={{ maskImage: mask, WebkitMaskImage: mask }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.6 }}
            />
          )}
        </AnimatePresence>

        {children}
      </div>

      <div className="mhb-vignette" />
      <motion.div
        className="mhb-dim"
        initial={false}
        animate={{ opacity: dimmed ? 1 : 0 }}
        transition={{ duration: 1.2 }}
      />
      {snow && <Snow level={snow} faint={liveVisible} />}
    </div>
  );
}
