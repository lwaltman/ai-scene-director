"use client";

import { useEffect, useRef } from "react";

import type { SnowLevel } from "@/lib/boulevard/types";

const FLAKES: Record<SnowLevel, number> = { light: 50, steady: 130, heavy: 320 };

type Flake = { x: number; y: number; r: number; speed: number; drift: number; phase: number };

/**
 * Falling snow drawn over the scene. It gives the still image motion before
 * the live video arrives, and its density follows the concierge's weather.
 */
export function Snow({ level, faint }: { level: SnowLevel; faint: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const target = useRef(FLAKES[level]);
  target.current = FLAKES[level];

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let width = 0;
    let height = 0;
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const flake = (anywhere: boolean): Flake => ({
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -10,
      r: 0.6 + Math.random() * 2.2,
      speed: 18 + Math.random() * 46,
      drift: 6 + Math.random() * 16,
      phase: Math.random() * Math.PI * 2,
    });
    const flakes: Flake[] = Array.from({ length: target.current }, () => flake(true));

    let frame = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1_000);
      last = now;
      // Ease toward the wanted density instead of popping.
      if (flakes.length < target.current) flakes.push(flake(false), flake(false));
      else if (flakes.length > target.current) flakes.pop();

      context.clearRect(0, 0, width, height);
      for (const item of flakes) {
        item.y += item.speed * dt;
        item.x += Math.sin(now / 1_400 + item.phase) * item.drift * dt;
        if (item.y > height + 10) Object.assign(item, flake(false));
        context.globalAlpha = 0.25 + (item.r / 2.8) * 0.6;
        context.beginPath();
        context.arc(item.x, item.y, item.r, 0, Math.PI * 2);
        context.fillStyle = "#fff8ea";
        context.fill();
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="mhb-snow"
      style={{ opacity: faint ? 0.35 : 1 }}
      aria-hidden="true"
    />
  );
}
