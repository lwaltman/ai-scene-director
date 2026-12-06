"use client";

import { useEffect, useRef } from "react";

import type { OrbMood } from "@/lib/reality/narrative";

// NOVA in Reality Mode: an orb drawn on a canvas. Rings turn about a cyan
// core, particles orbit, a waveform runs round it and the whole thing
// breathes. The same cyan is the light her robot body assembles around in
// the game. Nothing here is video; it is drawn every frame.

type Particle = { angle: number; radius: number; speed: number; size: number; tilt: number };

const MOODS: Record<OrbMood, { spin: number; wave: number; glow: number }> = {
  idle: { spin: 1, wave: 0.25, glow: 0.8 },
  listening: { spin: 0.7, wave: 0.6, glow: 0.95 },
  thinking: { spin: 2.4, wave: 0.9, glow: 1 },
  found: { spin: 1.5, wave: 0.5, glow: 1.25 },
  curious: { spin: 0.55, wave: 0.4, glow: 0.9 },
  anomaly: { spin: 0, wave: 0.15, glow: 0.7 },
  opening: { spin: 5, wave: 1.2, glow: 1.4 },
};

export function Orb({
  mood,
  gold,
  speaking,
  calm,
}: {
  mood: OrbMood;
  /** 0 to 1: how much of the gold mote shows in the core. */
  gold: number;
  /** True while a line is being shown, for the waveform. */
  speaking: boolean;
  calm: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ mood, gold, speaking, calm });
  live.current = { mood, gold, speaking, calm };

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const particles: Particle[] = Array.from({ length: 70 }, () => ({
      angle: Math.random() * Math.PI * 2,
      radius: 0.5 + Math.random() * 0.55,
      speed: (0.15 + Math.random() * 0.45) * (Math.random() < 0.5 ? 1 : -1),
      size: 0.6 + Math.random() * 1.6,
      tilt: 0.3 + Math.random() * 0.6,
    }));
    const pointer = { x: 0, y: 0 };
    const onMove = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      pointer.x = (event.clientX - (box.left + box.width / 2)) / window.innerWidth;
      pointer.y = (event.clientY - (box.top + box.height / 2)) / window.innerHeight;
    };
    window.addEventListener("pointermove", onMove);

    let frame = 0;
    let before = performance.now();
    let turn = 0;
    // Eased toward the mood's values, so changes of mood are not abrupt.
    const eased = { spin: 1, wave: 0.25, glow: 0.8, gold: 0, lean: { x: 0, y: 0 } };

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const elapsed = Math.min(50, now - before) / 1_000;
      before = now;
      const state = live.current;
      const want = MOODS[state.mood];
      const ease = 1 - Math.exp(-elapsed * 4);
      // The anomaly stops her dead: no easing into it.
      eased.spin = state.mood === "anomaly" ? 0 : eased.spin + (want.spin - eased.spin) * ease;
      eased.wave += ((state.speaking ? Math.max(want.wave, 0.8) : want.wave) - eased.wave) * ease;
      eased.glow += (want.glow - eased.glow) * ease;
      eased.gold += (state.gold - eased.gold) * ease;
      eased.lean.x += (pointer.x - eased.lean.x) * ease;
      eased.lean.y += (pointer.y - eased.lean.y) * ease;
      if (!state.calm) turn += elapsed * eased.spin;

      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const size = canvas.clientWidth;
      if (canvas.width !== Math.round(size * ratio)) {
        canvas.width = Math.round(size * ratio);
        canvas.height = Math.round(size * ratio);
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, size, size);
      const centre = size / 2;
      const breath = state.calm ? 1 : 1 + Math.sin(now / 1_400) * 0.025;
      const unit = (size / 2) * 0.62 * breath;
      context.save();
      context.translate(centre + eased.lean.x * 26, centre + eased.lean.y * 26);
      context.globalCompositeOperation = "lighter";

      // Atmosphere.
      const halo = context.createRadialGradient(0, 0, unit * 0.1, 0, 0, unit * 1.55);
      halo.addColorStop(0, `rgba(90, 240, 255, ${0.22 * eased.glow})`);
      halo.addColorStop(0.5, `rgba(60, 160, 255, ${0.08 * eased.glow})`);
      halo.addColorStop(1, "rgba(60, 160, 255, 0)");
      context.fillStyle = halo;
      context.beginPath();
      context.arc(0, 0, unit * 1.55, 0, Math.PI * 2);
      context.fill();

      // Rings: ellipses at different tilts, each a few broken arcs.
      const rings = [
        { radius: 1.0, squash: 0.36, speed: 0.5, width: 1.4, arcs: 3 },
        { radius: 0.86, squash: 0.78, speed: -0.8, width: 1, arcs: 4 },
        { radius: 0.7, squash: 0.52, speed: 1.2, width: 1.8, arcs: 2 },
        { radius: 1.12, squash: 0.94, speed: -0.3, width: 0.8, arcs: 6 },
      ];
      rings.forEach((ring, index) => {
        context.save();
        context.rotate(index * 0.9 + eased.lean.x * 0.5);
        context.scale(1, ring.squash + eased.lean.y * 0.15);
        context.rotate(turn * ring.speed);
        context.lineWidth = ring.width;
        for (let arc = 0; arc < ring.arcs; arc += 1) {
          const from = (arc / ring.arcs) * Math.PI * 2;
          const sweep = (Math.PI * 2) / ring.arcs - 0.28;
          context.strokeStyle = `rgba(140, 240, 255, ${0.5 * eased.glow})`;
          context.beginPath();
          context.arc(0, 0, unit * ring.radius, from, from + sweep);
          context.stroke();
        }
        // A bright bead rides each ring.
        context.fillStyle = "rgba(255, 255, 255, 0.9)";
        context.beginPath();
        context.arc(unit * ring.radius, 0, ring.width + 1.2, 0, Math.PI * 2);
        context.fill();
        context.restore();
      });

      // Geometry: a slowly turning hexagon inside the rings.
      context.save();
      context.rotate(-turn * 0.2);
      context.strokeStyle = `rgba(120, 220, 255, ${0.22 * eased.glow})`;
      context.lineWidth = 1;
      context.beginPath();
      for (let corner = 0; corner <= 6; corner += 1) {
        const angle = (corner / 6) * Math.PI * 2;
        const x = Math.cos(angle) * unit * 0.56;
        const y = Math.sin(angle) * unit * 0.56;
        if (corner === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
      context.restore();

      // The waveform, wrapped round the core.
      context.strokeStyle = `rgba(200, 250, 255, ${0.6 * eased.glow})`;
      context.lineWidth = 1.3;
      context.beginPath();
      for (let step = 0; step <= 160; step += 1) {
        const angle = (step / 160) * Math.PI * 2;
        const wobble =
          Math.sin(angle * 9 + now / 190) * 0.5 +
          Math.sin(angle * 17 - now / 130) * 0.3 +
          Math.sin(angle * 4 + now / 420) * 0.2;
        const radius = unit * (0.4 + wobble * 0.05 * eased.wave);
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (step === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();

      // The core. Gold rises through it as the anomaly grows.
      const core = context.createRadialGradient(0, 0, 0, 0, 0, unit * 0.36);
      core.addColorStop(0, "rgba(255, 255, 255, 1)");
      core.addColorStop(0.25, `rgba(150, 245, 255, ${0.95 * eased.glow})`);
      core.addColorStop(0.6, `rgba(60, 200, 255, ${0.45 * eased.glow})`);
      core.addColorStop(1, "rgba(40, 150, 255, 0)");
      context.fillStyle = core;
      context.beginPath();
      context.arc(0, 0, unit * 0.36, 0, Math.PI * 2);
      context.fill();
      if (eased.gold > 0.01) {
        const mote = context.createRadialGradient(0, 0, 0, 0, 0, unit * (0.05 + eased.gold * 0.2));
        mote.addColorStop(0, `rgba(255, 244, 200, ${eased.gold})`);
        mote.addColorStop(0.5, `rgba(255, 190, 92, ${eased.gold * 0.85})`);
        mote.addColorStop(1, "rgba(255, 190, 92, 0)");
        context.fillStyle = mote;
        context.beginPath();
        context.arc(0, 0, unit * (0.05 + eased.gold * 0.2), 0, Math.PI * 2);
        context.fill();
      }

      // Particles in orbit.
      for (const particle of particles) {
        if (!state.calm) particle.angle += particle.speed * elapsed * (0.4 + eased.spin * 0.6);
        const x = Math.cos(particle.angle) * unit * particle.radius * 1.18;
        const y = Math.sin(particle.angle) * unit * particle.radius * 1.18 * particle.tilt;
        const near = 0.5 + 0.5 * Math.sin(particle.angle);
        context.fillStyle = `rgba(190, 245, 255, ${0.25 + near * 0.6})`;
        context.beginPath();
        context.arc(x, y, particle.size * (0.6 + near * 0.6), 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={canvasRef} className="rl-orb" aria-hidden="true" />;
}
