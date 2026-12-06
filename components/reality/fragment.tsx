"use client";

import { useEffect, useRef } from "react";

// The Echo Shard: the thing that should not be in a shopping assistant.
// It is drawn in gold, against NOVA's cyan: two interlocking solids turning
// in ways that do not quite agree, loose shards around them, and at the
// heart a small window on the city, which clears as the user looks closer.

type Vec = [number, number, number];

const OCTAHEDRON: { points: Vec[]; edges: [number, number][] } = {
  points: [
    [0, 1.15, 0],
    [0, -1.15, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
  ],
  edges: [
    [0, 2], [0, 3], [0, 4], [0, 5],
    [1, 2], [1, 3], [1, 4], [1, 5],
    [2, 4], [4, 3], [3, 5], [5, 2],
  ],
};

const CUBE: { points: Vec[]; edges: [number, number][] } = {
  points: [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  ].map(([x, y, z]) => [x * 0.5, y * 0.5, z * 0.5] as Vec),
  edges: [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ],
};

function turn([x, y, z]: Vec, pitch: number, yaw: number, roll: number): Vec {
  let a = x * Math.cos(yaw) + z * Math.sin(yaw);
  let c = -x * Math.sin(yaw) + z * Math.cos(yaw);
  let b = y * Math.cos(pitch) - c * Math.sin(pitch);
  c = y * Math.sin(pitch) + c * Math.cos(pitch);
  const a2 = a * Math.cos(roll) - b * Math.sin(roll);
  b = a * Math.sin(roll) + b * Math.cos(roll);
  a = a2;
  return [a, b, c];
}

export function Fragment({
  size,
  city,
  onInspect,
  calm,
}: {
  /** Drawn width in pixels. */
  size: number;
  /** The picture seen inside it. */
  city: string;
  /** Called as the pointer moves over it, with how clear the city has become, 0 to 1. */
  onInspect?: (clarity: number) => void;
  calm: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inspect = useRef(onInspect);
  inspect.current = onInspect;
  const calmRef = useRef(calm);
  calmRef.current = calm;

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const picture = new Image();
    picture.src = city;
    const shards = Array.from({ length: 9 }, (_, index) => ({
      angle: (index / 9) * Math.PI * 2,
      radius: 1.45 + Math.random() * 0.5,
      speed: 0.25 + Math.random() * 0.4,
      size: 0.07 + Math.random() * 0.09,
      spin: Math.random() * 6,
      lift: Math.random() * 6,
    }));
    const pointer = { x: 0, y: 0 };
    let clarity = 0;
    const onMove = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width - 0.5;
      const y = (event.clientY - box.top) / box.height - 0.5;
      if (Math.abs(x) < 0.6 && Math.abs(y) < 0.6) {
        pointer.x = x;
        pointer.y = y;
        // Looking at it brings the city into focus.
        clarity = Math.min(1, clarity + 0.012);
        inspect.current?.(clarity);
      }
    };
    window.addEventListener("pointermove", onMove);

    let frame = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const time = calmRef.current ? 2 : now / 1_000;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth;
      if (canvas.width !== Math.round(width * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(width * ratio);
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, width);
      const centre = width / 2;
      const unit = width * 0.24;
      context.save();
      context.translate(centre, centre);

      // Warm light.
      context.globalCompositeOperation = "lighter";
      const halo = context.createRadialGradient(0, 0, 0, 0, 0, unit * 2);
      halo.addColorStop(0, "rgba(255, 210, 120, 0.4)");
      halo.addColorStop(0.5, "rgba(255, 170, 70, 0.12)");
      halo.addColorStop(1, "rgba(255, 170, 70, 0)");
      context.fillStyle = halo;
      context.beginPath();
      context.arc(0, 0, unit * 2, 0, Math.PI * 2);
      context.fill();

      // The city at its heart.
      context.globalCompositeOperation = "source-over";
      const window_ = unit * 0.62;
      context.save();
      context.beginPath();
      context.arc(0, 0, window_, 0, Math.PI * 2);
      context.clip();
      context.fillStyle = "#1a1206";
      context.fillRect(-window_, -window_, window_ * 2, window_ * 2);
      if (picture.complete && picture.naturalWidth) {
        const scale = (window_ * 2.6) / picture.naturalHeight;
        context.globalAlpha = 0.25 + clarity * 0.75;
        context.filter = `blur(${(1 - clarity) * 5}px) saturate(1.3)`;
        context.drawImage(
          picture,
          -(picture.naturalWidth * scale) / 2 - pointer.x * 40,
          -(picture.naturalHeight * scale) / 2 - pointer.y * 30,
          picture.naturalWidth * scale,
          picture.naturalHeight * scale,
        );
        context.filter = "none";
        context.globalAlpha = 1;
      }
      const sheen = context.createRadialGradient(0, 0, window_ * 0.2, 0, 0, window_);
      sheen.addColorStop(0, "rgba(255, 220, 150, 0)");
      sheen.addColorStop(1, "rgba(255, 200, 110, 0.55)");
      context.fillStyle = sheen;
      context.fillRect(-window_, -window_, window_ * 2, window_ * 2);
      context.restore();

      // Two solids, turning against each other.
      context.globalCompositeOperation = "lighter";
      const wire = (
        shape: typeof OCTAHEDRON,
        pitch: number,
        yaw: number,
        roll: number,
        scale: number,
        colour: string,
        line: number,
      ) => {
        const flat = shape.points.map((point) => {
          const [x, y, z] = turn(point, pitch, yaw, roll);
          const depth = 1 / (1 + z * 0.28);
          return { x: x * unit * scale * depth, y: -y * unit * scale * depth, z };
        });
        for (const [from, to] of shape.edges) {
          const front = (flat[from].z + flat[to].z) / 2 < 0;
          context.strokeStyle = colour.replace("ALPHA", String(front ? 0.95 : 0.4));
          context.lineWidth = front ? line : line * 0.6;
          context.beginPath();
          context.moveTo(flat[from].x, flat[from].y);
          context.lineTo(flat[to].x, flat[to].y);
          context.stroke();
        }
        for (const point of flat) {
          context.fillStyle = "rgba(255, 240, 200, 0.9)";
          context.beginPath();
          context.arc(point.x, point.y, 1.8, 0, Math.PI * 2);
          context.fill();
        }
      };
      const lean = { x: pointer.x * 1.4, y: pointer.y * 1.4 };
      wire(OCTAHEDRON, 0.35 + lean.y, time * 0.5 + lean.x, 0.12, 1.32, "rgba(255, 196, 96, ALPHA)", 2.2);
      wire(CUBE, time * 0.7 - lean.y, -time * 0.9, time * 0.3, 1.5, "rgba(255, 226, 150, ALPHA)", 1.4);
      // Cyan runs through it: the one thing it shares with her.
      wire(OCTAHEDRON, 0.35 + lean.y, time * 0.5 + lean.x + Math.PI / 4, 0.12, 0.82, "rgba(90, 240, 255, ALPHA)", 0.9);

      // Loose pieces.
      for (const shard of shards) {
        const angle = shard.angle + time * shard.speed;
        const x = Math.cos(angle) * unit * shard.radius;
        const y = Math.sin(angle) * unit * shard.radius * 0.55 + Math.sin(time + shard.lift) * 6;
        const near = 0.5 + 0.5 * Math.sin(angle);
        context.save();
        context.translate(x, y);
        context.rotate(shard.spin + time * 1.3);
        context.fillStyle = `rgba(255, 205, 110, ${0.3 + near * 0.6})`;
        context.strokeStyle = "rgba(255, 240, 200, 0.8)";
        context.lineWidth = 0.8;
        const reach = unit * shard.size * (0.7 + near * 0.6);
        context.beginPath();
        context.moveTo(0, -reach);
        context.lineTo(reach * 0.7, reach * 0.6);
        context.lineTo(-reach * 0.6, reach * 0.4);
        context.closePath();
        context.fill();
        context.stroke();
        context.restore();
      }
      context.restore();
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, [city]);

  return <canvas ref={canvasRef} className="rl-fragment" style={{ width: size, height: size }} aria-hidden="true" />;
}
