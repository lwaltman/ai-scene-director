"use client";

import { useEffect, useRef } from "react";

import type { Stage } from "@/lib/reality/narrative";

// The crossing, drawn on one canvas over the whole page. A gold pulse
// crosses the interface; the interface comes apart into motes that spiral
// into the shard as it opens on the city; then a tunnel of light. On a first
// crossing the tunnel then goes wrong: it twists, gold pieces tear away from
// it, and other places flash past, before it thins out to show the game
// already running behind it. The page's own elements lift and fade in CSS at
// the same time (see .rl-dissolving).

type Mote = { x: number; y: number; angle: number; radius: number; speed: number; size: number; gold: boolean };
type Streak = { angle: number; depth: number; speed: number; hue: number; width: number };

const HUES = [186, 186, 186, 42, 42, 318];

export function Transition({
  stage,
  city,
  short,
  calm,
}: {
  stage: Stage;
  city: string;
  /** A later crossing: straight to the tunnel. */
  short: boolean;
  calm: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ stage, since: performance.now() });
  if (live.current.stage !== stage) live.current = { stage, since: performance.now() };

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const picture = new Image();
    picture.src = city;
    // Places glimpsed as the gateway drifts: where it was meant to go, where
    // it is going, and somewhere else again.
    const glimpses = [city, "/relic/rooms/transit.jpg", "/relic/rooms/lab-a.jpg", "/relic/rooms/arena.jpg"].map((src) => {
      const image = new Image();
      image.src = src;
      return image;
    });
    let motes: Mote[] = [];
    const streaks: Streak[] = Array.from({ length: 220 }, () => ({
      angle: Math.random() * Math.PI * 2,
      depth: Math.random(),
      speed: 0.5 + Math.random() * 1.2,
      hue: HUES[Math.floor(Math.random() * HUES.length)],
      width: 0.6 + Math.random() * 2.2,
    }));
    let frame = 0;
    let before = performance.now();

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const elapsed = Math.min(50, now - before) / 1_000;
      before = now;
      const { stage: at, since } = live.current;
      const age = (now - since) / 1_000;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== Math.round(width * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      const reach = Math.hypot(cx, cy);

      if (at === "GATEWAY_OPENED") {
        // A gold pulse out from the centre, and a darkening at the edges.
        context.globalCompositeOperation = "lighter";
        for (const lag of [0, 0.28, 0.56]) {
          const spread = Math.max(0, age - lag) * reach * 1.1;
          if (spread <= 0 || spread > reach * 1.3) continue;
          context.strokeStyle = `rgba(255, 200, 110, ${Math.max(0, 0.8 - spread / (reach * 1.4))})`;
          context.lineWidth = 3;
          context.beginPath();
          context.arc(cx, cy, spread, 0, Math.PI * 2);
          context.stroke();
        }
        context.globalCompositeOperation = "source-over";
        const edge = context.createRadialGradient(cx, cy, reach * 0.4, cx, cy, reach);
        edge.addColorStop(0, "rgba(2, 4, 10, 0)");
        edge.addColorStop(1, `rgba(2, 4, 10, ${Math.min(0.7, age * 0.5)})`);
        context.fillStyle = edge;
        context.fillRect(0, 0, width, height);
        return;
      }

      if (at === "INTERFACE_DISSOLVING") {
        if (!motes.length) {
          // The page, as motes: spread across it, drawn in toward the middle.
          motes = Array.from({ length: calm ? 0 : 1_300 }, () => {
            const x = Math.random() * width;
            const y = Math.random() * height;
            return {
              x,
              y,
              angle: Math.atan2(y - cy, x - cx),
              radius: Math.hypot(x - cx, y - cy),
              speed: 0.5 + Math.random() * 0.9,
              size: 0.7 + Math.random() * 1.8,
              gold: Math.random() < 0.3,
            };
          });
        }
        context.fillStyle = `rgba(2, 4, 10, ${Math.min(0.82, age * 0.45)})`;
        context.fillRect(0, 0, width, height);
        const open = Math.min(1, age / 2.2);
        const mouth = 40 + open * open * Math.min(width, height) * 0.24;
        // The city, through the opening.
        context.save();
        context.beginPath();
        context.arc(cx, cy, mouth, 0, Math.PI * 2);
        context.clip();
        if (picture.complete && picture.naturalWidth) {
          const scale = Math.max((mouth * 3) / picture.naturalHeight, (mouth * 3) / picture.naturalWidth) * (1.4 - open * 0.3);
          context.drawImage(
            picture,
            cx - (picture.naturalWidth * scale) / 2,
            cy - (picture.naturalHeight * scale) / 2,
            picture.naturalWidth * scale,
            picture.naturalHeight * scale,
          );
        }
        context.restore();
        context.globalCompositeOperation = "lighter";
        for (const [grow, alpha, line] of [[1, 0.95, 4], [1.12, 0.5, 2], [1.3, 0.25, 1]] as const) {
          context.strokeStyle = `rgba(255, 205, 120, ${alpha})`;
          context.lineWidth = line;
          context.beginPath();
          context.arc(cx, cy, mouth * grow, age * (grow > 1.1 ? -2 : 3), age * (grow > 1.1 ? -2 : 3) + Math.PI * 1.7);
          context.stroke();
        }
        // Motes spiral in, faster the nearer they get.
        for (const mote of motes) {
          const pull = 0.25 + age * mote.speed * 0.9;
          mote.radius = Math.max(mouth * 0.7, mote.radius - mote.radius * pull * elapsed);
          mote.angle += (1.6 + 220 / (mote.radius + 60)) * elapsed;
          const x = cx + Math.cos(mote.angle) * mote.radius;
          const y = cy + Math.sin(mote.angle) * mote.radius;
          const near = Math.max(0, 1 - (mote.radius - mouth) / reach);
          context.fillStyle = mote.gold
            ? `rgba(255, 210, 130, ${0.35 + near * 0.6})`
            : `rgba(150, 240, 255, ${0.3 + near * 0.6})`;
          context.beginPath();
          context.arc(x, y, mote.size, 0, Math.PI * 2);
          context.fill();
        }
        context.globalCompositeOperation = "source-over";
        return;
      }

      // The tunnel: the transit, its going wrong, and its tail as the city arrives.
      const drifting = at === "GATEWAY_DESTABILIZED";
      const arriving = at !== "DIMENSIONAL_TRANSIT" && !drifting;
      const fade = arriving ? Math.max(0, 1 - age / 0.9) : 1;
      if (fade <= 0) return;
      // On the first crossing the tunnel opens out of the portal's mouth.
      const widen = short || drifting ? 1 : Math.min(1, age / 0.5);
      // As it drifts, the whole tunnel swings off its axis.
      const twist = drifting && !calm ? Math.sin(age * 2.3) * 0.9 + age * 0.5 : 0;
      const offX = drifting && !calm ? Math.sin(age * 1.7) * reach * 0.12 : 0;
      const offY = drifting && !calm ? Math.cos(age * 2.1) * reach * 0.08 : 0;
      context.fillStyle = `rgba(2, 4, 12, ${0.94 * fade})`;
      context.fillRect(0, 0, width, height);
      if (!calm) {
        context.globalCompositeOperation = "lighter";
        const rush = arriving ? 2.6 : 1 + Math.min(2.2, age * 1.4);
        for (const streak of streaks) {
          streak.depth += streak.speed * rush * elapsed * 0.7;
          if (streak.depth > 1) {
            streak.depth -= 1;
            streak.angle = Math.random() * Math.PI * 2;
          }
          const from = streak.depth * streak.depth * reach * 1.25 * widen;
          const to = Math.min(reach * 1.4, from * (1.12 + rush * 0.14) + 6);
          const cos = Math.cos(streak.angle + age * 0.25 + twist);
          const sin = Math.sin(streak.angle + age * 0.25 + twist);
          // Gold tears away from the cyan as the gateway fails.
          const hue = drifting && streak.hue === 186 && streak.depth > 0.5 ? 42 : streak.hue;
          context.strokeStyle = `hsla(${hue}, 100%, ${hue === 42 ? 68 : 70}%, ${(0.15 + streak.depth * 0.8) * fade})`;
          context.lineWidth = streak.width * (0.4 + streak.depth * 1.4);
          context.beginPath();
          context.moveTo(cx + offX + cos * from, cy + offY + sin * from);
          context.lineTo(cx + offX + cos * to, cy + offY + sin * to);
          context.stroke();
        }
        // Rings of broken geometry rushing past.
        for (let ring = 0; ring < 5; ring += 1) {
          const depth = (age * 0.9 + ring / 5) % 1;
          const radius = depth * depth * reach * 1.3 * widen;
          context.strokeStyle = `rgba(${ring % 2 ? "255, 200, 110" : "110, 235, 255"}, ${(1 - depth) * 0.6 * fade})`;
          context.lineWidth = 1 + depth * 3;
          context.beginPath();
          for (let corner = 0; corner <= 6; corner += 1) {
            const angle = (corner / 6) * Math.PI * 2 + ring + age * 0.6;
            const x = cx + Math.cos(angle) * radius;
            const y = cy + Math.sin(angle) * radius * 0.8;
            if (corner === 0) context.moveTo(x, y);
            else context.lineTo(x, y);
          }
          context.stroke();
        }
        if (drifting) {
          // Other places, seen for an instant through tears in the tunnel.
          context.globalCompositeOperation = "source-over";
          const beat = Math.floor(age / 0.8);
          const within = (age % 0.8) / 0.8;
          const image = glimpses[Math.abs(Math.floor(beat)) % glimpses.length];
          if (within < 0.55 && image?.complete && image.naturalWidth) {
            const angle = beat * 2.4;
            const gx = cx + Math.cos(angle) * reach * 0.34;
            const gy = cy + Math.sin(angle) * reach * 0.22;
            const size = reach * (0.2 + within * 0.25);
            context.save();
            context.translate(gx, gy);
            context.rotate(Math.sin(beat * 1.3) * 0.5);
            context.beginPath();
            context.moveTo(-size, -size * 0.3);
            context.lineTo(-size * 0.2, -size * 0.7);
            context.lineTo(size, -size * 0.4);
            context.lineTo(size * 0.7, size * 0.6);
            context.lineTo(-size * 0.6, size * 0.5);
            context.closePath();
            context.globalAlpha = Math.sin((within / 0.55) * Math.PI) * 0.9;
            context.strokeStyle = "rgba(255, 210, 130, 0.9)";
            context.lineWidth = 2;
            context.stroke();
            context.clip();
            const scale = (size * 2.4) / image.naturalHeight;
            context.drawImage(
              image,
              -(image.naturalWidth * scale) / 2,
              -(image.naturalHeight * scale) / 2,
              image.naturalWidth * scale,
              image.naturalHeight * scale,
            );
            context.restore();
            context.globalAlpha = 1;
          }
          context.globalCompositeOperation = "lighter";
        }
        const heart = context.createRadialGradient(cx, cy, 0, cx, cy, reach * 0.3);
        heart.addColorStop(0, `rgba(255, 255, 255, ${0.9 * fade})`);
        heart.addColorStop(0.3, `rgba(150, 240, 255, ${0.35 * fade})`);
        heart.addColorStop(1, "rgba(150, 240, 255, 0)");
        context.fillStyle = heart;
        context.fillRect(0, 0, width, height);
        context.globalCompositeOperation = "source-over";
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [city, short, calm]);

  return <canvas ref={canvasRef} className="rl-transition" aria-hidden="true" />;
}

/** The dissolve back to the shopping page: cyan and gold, closing in. */
export function ReturnVeil() {
  return <div className="rl-return" aria-hidden="true" />;
}
