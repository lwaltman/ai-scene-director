"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import type { CategoryId, CompanionMood, SceneId } from "@/lib/boulevard/types";

// The companion: a small fox who lives in the scene. It flies to the
// storefront or product worth looking at, points at it, reacts to offers and
// savings, and says the concierge's line in a bubble. Where it goes and when
// it reacts comes from what the app already knows (lit storefronts, picks,
// the bag); the concierge adds a mood for each turn.
//
// The poses are transparent PNGs in public/companion, made by
// scripts/generate-companion-poses.mjs. Every pose faces right and is
// mirrored to face left.

export type Pose = "idle" | "happy" | "point" | "excited" | "celebrate" | "curious";
const POSES: Pose[] = ["idle", "happy", "point", "excited", "celebrate", "curious"];

export type CompanionDoor = { scene: CategoryId; x: number; y: number };
export type CompanionPick = { id: string; x: number; y: number };

// Where the fox waits when nothing in the scene needs pointing at.
const HOME = { boulevard: { x: 57, y: 60 }, store: { x: 50, y: 24 } };
// With several lit storefronts, it moves on to the next after this long.
const TOUR_MS = 7_000;
const LINE_MS = 9_000;
const FLIGHT_MS = 900;
const MOMENT_MS: Record<Pose, number> = {
  idle: 0,
  point: 0,
  happy: 2_000,
  curious: 2_200,
  excited: 2_000,
  celebrate: 2_600,
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  span: number;
  size: number;
  gold: boolean;
};

/**
 * The sparkle trail, drawn on a canvas over the whole stage. It follows the
 * fox element, leaving sparks wherever the fox has moved, and throws a ring
 * of gold ones each time `burst` changes.
 */
export function Trail({
  follow,
  burst,
}: {
  follow: React.RefObject<HTMLElement | null>;
  burst: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const burstRef = useRef(burst);
  const pending = useRef(false);
  if (burstRef.current !== burst) {
    burstRef.current = burst;
    pending.current = true;
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const sparks: Spark[] = [];
    let last: { x: number; y: number } | null = null;
    let frame = 0;
    let before = performance.now();

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const elapsed = Math.min(50, now - before) / 1_000;
      before = now;
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.round(box.width * ratio);
      const height = Math.round(box.height * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const fox = follow.current?.getBoundingClientRect();
      if (fox && fox.width) {
        const at = {
          x: fox.left + fox.width / 2 - box.left,
          y: fox.top + fox.height * 0.6 - box.top,
        };
        const moved = last ? Math.hypot(at.x - last.x, at.y - last.y) : 0;
        // Sparks fall off the tail while it flies; a few drift down at rest.
        const count = moved > 1.5 ? Math.min(4, Math.ceil(moved / 6)) : Math.random() < 0.04 ? 1 : 0;
        for (let index = 0; index < count; index += 1) {
          sparks.push({
            x: at.x + (Math.random() - 0.5) * fox.width * 0.5,
            y: at.y + (Math.random() - 0.5) * fox.height * 0.4,
            vx: (Math.random() - 0.5) * 22,
            vy: 8 + Math.random() * 26,
            life: 0,
            span: 0.7 + Math.random() * 0.8,
            size: 1.2 + Math.random() * 2.2,
            gold: Math.random() < 0.25,
          });
        }
        if (pending.current) {
          pending.current = false;
          for (let index = 0; index < 46; index += 1) {
            const angle = (index / 46) * Math.PI * 2;
            const speed = 90 + Math.random() * 150;
            sparks.push({
              x: at.x,
              y: at.y - fox.height * 0.15,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed - 40,
              life: 0,
              span: 0.9 + Math.random() * 0.7,
              size: 1.6 + Math.random() * 2.6,
              gold: index % 3 !== 0,
            });
          }
        }
        last = at;
      }

      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, box.width, box.height);
      context.globalCompositeOperation = "lighter";
      for (let index = sparks.length - 1; index >= 0; index -= 1) {
        const spark = sparks[index];
        spark.life += elapsed;
        if (spark.life >= spark.span) {
          sparks.splice(index, 1);
          continue;
        }
        spark.vy += 60 * elapsed;
        spark.vx *= 1 - 1.6 * elapsed;
        spark.x += spark.vx * elapsed;
        spark.y += spark.vy * elapsed;
        const fade = 1 - spark.life / spark.span;
        const twinkle = 0.6 + 0.4 * Math.sin(spark.life * 22 + index);
        const radius = spark.size * (0.5 + fade);
        const glow = context.createRadialGradient(spark.x, spark.y, 0, spark.x, spark.y, radius * 3);
        const colour = spark.gold ? "255, 222, 150" : "190, 226, 255";
        glow.addColorStop(0, `rgba(255, 255, 255, ${fade * twinkle})`);
        glow.addColorStop(0.3, `rgba(${colour}, ${fade * twinkle * 0.7})`);
        glow.addColorStop(1, `rgba(${colour}, 0)`);
        context.fillStyle = glow;
        context.beginPath();
        context.arc(spark.x, spark.y, radius * 3, 0, Math.PI * 2);
        context.fill();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [follow]);

  return <canvas ref={canvasRef} className="mhb-fox-trail" aria-hidden="true" />;
}

export function Companion({
  scene,
  doors,
  pick,
  cardOpen,
  thinking,
  line,
  savings,
  reveals,
  reaction,
  hidden,
  onFollow,
}: {
  scene: SceneId;
  /** The lit storefronts on the boulevard, best first. */
  doors: CompanionDoor[];
  /** The concierge's top pick in this storefront, where it sits in the scene. */
  pick: CompanionPick | null;
  cardOpen: boolean;
  thinking: boolean;
  /** What the concierge just said. */
  line: string;
  /** Counts up each time the bag gains savings. */
  savings: number;
  /** How many promo codes have been revealed. */
  reveals: number;
  reaction: { mood: CompanionMood | null; turn: number };
  hidden: boolean;
  /** The fox was clicked: go where it is pointing. */
  onFollow: (target: { door?: CategoryId; product?: string }) => void;
}) {
  const calm = useReducedMotion();
  const foxRef = useRef<HTMLButtonElement>(null);
  const [stop, setStop] = useState(0);
  const [moment, setMoment] = useState<Pose | null>(null);
  const [burst, setBurst] = useState(0);
  const [flying, setFlying] = useState(0);
  const [said, setSaid] = useState("");
  const momentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const react = (pose: Pose) => {
    if (momentTimer.current) clearTimeout(momentTimer.current);
    setMoment(pose);
    if (pose === "celebrate") setBurst((count) => count + 1);
    momentTimer.current = setTimeout(() => setMoment(null), MOMENT_MS[pose]);
  };
  useEffect(() => () => void (momentTimer.current && clearTimeout(momentTimer.current)), []);

  // Reactions. Each effect skips its first run, so nothing fires on mount.
  const seen = useRef({ savings, reveals, turn: reaction.turn });
  useEffect(() => {
    if (seen.current.savings === savings) return;
    seen.current.savings = savings;
    react("celebrate");
  }, [savings]);
  useEffect(() => {
    if (seen.current.reveals === reveals) return;
    seen.current.reveals = reveals;
    react("excited");
  }, [reveals]);
  useEffect(() => {
    if (seen.current.turn === reaction.turn) return;
    seen.current.turn = reaction.turn;
    if (reaction.mood) react(reaction.mood);
  }, [reaction]);

  // The concierge's line stays in the bubble for a while, then clears.
  useEffect(() => {
    if (!line) return;
    setSaid(line);
    const timer = setTimeout(() => setSaid(""), LINE_MS);
    return () => clearTimeout(timer);
  }, [line, reaction.turn]);

  // Tour the lit storefronts while the shopper is on the street.
  const touring = scene === "boulevard" && doors.length > 1 && !hidden;
  useEffect(() => {
    if (!touring) return;
    const timer = setInterval(() => setStop((index) => index + 1), TOUR_MS);
    return () => clearInterval(timer);
  }, [touring]);
  useEffect(() => setStop(0), [scene, doors.length]);

  // Where to be, what to point at, and which way to face.
  const door = scene === "boulevard" && doors.length ? doors[stop % doors.length] : null;
  const target = door ?? (scene !== "boulevard" ? pick : null);
  // Sit on the side of the target nearer the middle of the scene.
  const side = target ? (target.x < 50 ? 1 : -1) : 1;
  const place = target
    ? { x: target.x + side * (door ? 8.5 : 8), y: target.y - (door ? 3 : 9) }
    : scene === "boulevard"
      ? HOME.boulevard
      : HOME.store;
  const x = Math.min(93, Math.max(7, place.x));
  const y = Math.min(80, Math.max(16, place.y));
  const facingLeft = target ? side === 1 : false;
  const pose: Pose = moment ?? (thinking ? "curious" : target && !cardOpen ? "point" : "idle");

  // Lean into each flight.
  const from = useRef({ x, y });
  useEffect(() => {
    const direction = Math.sign(x - from.current.x);
    from.current = { x, y };
    if (!direction) return;
    setFlying(direction);
    const timer = setTimeout(() => setFlying(0), FLIGHT_MS);
    return () => clearTimeout(timer);
  }, [x, y]);

  const followable = Boolean(door || (target && scene !== "boulevard"));
  const bubbleShift = x < 28 ? "-18%" : x > 72 ? "-82%" : "-50%";

  return (
    <div className="mhb-fox-layer" aria-live="polite">
      {!calm && <Trail follow={foxRef} burst={burst} />}
      <motion.div
        className="mhb-fox"
        initial={{ left: "50%", top: "108%", opacity: 0 }}
        animate={{ left: `${x}%`, top: `${y}%`, opacity: hidden ? 0 : 1 }}
        transition={{
          left: { duration: FLIGHT_MS / 1_000, ease: [0.3, 0, 0.2, 1] },
          top: { duration: FLIGHT_MS / 1_000, ease: [0.3, 0, 0.2, 1] },
          opacity: { duration: 0.4 },
        }}
        style={{ x: "-50%", y: "-50%", pointerEvents: hidden ? "none" : undefined }}
      >
        <AnimatePresence>
          {said && !hidden && (
            <motion.p
              key={said}
              className="mhb-fox-says mhb-glass"
              style={{ x: bubbleShift }}
              initial={{ opacity: 0, y: 10, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
            >
              {said}
            </motion.p>
          )}
        </AnimatePresence>
        <motion.button
          ref={foxRef}
          type="button"
          className="mhb-fox-body"
          disabled={!followable}
          title={followable ? "Follow the fox" : undefined}
          aria-label={followable ? "Follow the fox to what it is pointing at" : "Your companion fox"}
          onClick={() =>
            onFollow(door ? { door: door.scene } : pick ? { product: pick.id } : {})
          }
          animate={
            calm
              ? { y: 0, rotate: 0 }
              : {
                  y: moment === "celebrate" || moment === "excited" ? [0, -22, 0, -12, 0] : [0, -7, 0],
                  rotate: flying * 11,
                }
          }
          transition={{
            y:
              moment === "celebrate" || moment === "excited"
                ? { duration: 0.9, repeat: Infinity, ease: "easeOut" }
                : { duration: 3.2, repeat: Infinity, ease: "easeInOut" },
            rotate: { duration: 0.35, ease: "easeOut" },
          }}
          whileHover={followable ? { scale: 1.08 } : undefined}
        >
          <span className="mhb-fox-poses" style={{ transform: facingLeft ? "scaleX(-1)" : undefined }}>
            {POSES.map((name) => (
              // Plain images: small transparent PNGs that swap instantly.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={name}
                src={`/companion/${name}.png`}
                alt=""
                draggable={false}
                style={{ opacity: name === pose ? 1 : 0 }}
              />
            ))}
          </span>
        </motion.button>
      </motion.div>
    </div>
  );
}
