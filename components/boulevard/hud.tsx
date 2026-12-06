"use client";

import { AnimatePresence, animate, motion } from "motion/react";
import { type FormEvent, type RefObject, useEffect, useRef, useState } from "react";

import { type BagTotals, money } from "@/lib/boulevard/savings";
import type { Branch, CommerceSource, SceneId } from "@/lib/boulevard/types";
import { SCENES } from "@/lib/boulevard/world";

export type LiveStatus =
  | "still"
  | "connecting"
  | "live"
  | "unavailable"
  | "ended"
  | "settled";

const LIVE_LABEL: Record<LiveStatus, string> = {
  still: "Still world",
  connecting: "Waking the live world…",
  live: "Live world",
  unavailable: "Live world unavailable",
  ended: "Live world ended",
  settled: "Live world settled",
};

/** A dollar figure that counts up or down to its new value. */
function Counter({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const controls = animate(from.current, value, {
      duration: 0.9,
      ease: "easeOut",
      onUpdate: (latest) => setShown(latest),
    });
    from.current = value;
    return () => controls.stop();
  }, [value]);
  return <>{money(Math.round(shown * 100) / 100)}</>;
}

/** Gold sparks thrown from the savings counter when the bag gains savings. */
function Sparkle({ burst }: { burst: number }) {
  const [live, setLive] = useState(0);
  useEffect(() => {
    if (!burst) return;
    setLive(burst);
    const timer = setTimeout(() => setLive(0), 1_400);
    return () => clearTimeout(timer);
  }, [burst]);
  if (!live) return null;
  return (
    <span className="mhb-sparkle" aria-hidden="true" key={live}>
      {Array.from({ length: 16 }, (_, index) => {
        const angle = (index / 16) * Math.PI * 2;
        const reach = 46 + (index % 4) * 16;
        return (
          <motion.i
            key={index}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{
              x: Math.cos(angle) * reach,
              y: Math.sin(angle) * reach + 18,
              opacity: 0,
              scale: 0.3,
            }}
            transition={{ duration: 1.1, ease: "easeOut" }}
          />
        );
      })}
    </span>
  );
}

export function Hud({
  scene,
  totals,
  budget,
  sparkle,
  narration,
  branch,
  source,
  liveStatus,
  muted,
  busy,
  inputRef,
  onBack,
  onBag,
  onDirect,
  onFollowBranch,
  onDismissBranch,
  onToggleLive,
  onToggleMuted,
  onRestart,
}: {
  scene: SceneId;
  totals: BagTotals;
  budget: number | null;
  sparkle: number;
  narration: string;
  branch: Branch | null;
  source: CommerceSource;
  liveStatus: LiveStatus;
  muted: boolean;
  busy: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onBack: () => void;
  onBag: () => void;
  onDirect: (text: string) => void;
  onFollowBranch: () => void;
  onDismissBranch: () => void;
  onToggleLive: () => void;
  onToggleMuted: () => void;
  onRestart: () => void;
}) {
  const [direction, setDirection] = useState("");
  const current = SCENES[scene];
  const remaining = budget === null ? null : budget - totals.afterSavings;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = direction.trim();
    if (!text || busy) return;
    setDirection("");
    onDirect(text);
  };

  return (
    <motion.div
      className="mhb-hud"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 1, delay: 0.3 }}
    >
      <div className="mhb-place">
        <button type="button" className="mhb-wordmark" onClick={onRestart} title="Start over">
          Midnight Holiday Boulevard
        </button>
        <AnimatePresence mode="wait">
          <motion.div
            key={scene}
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 12 }}
            transition={{ duration: 0.5 }}
          >
            <h2>{scene === "boulevard" ? "The Boulevard" : current.name}</h2>
            <p>{current.tagline}</p>
            {scene !== "boulevard" && (
              <button type="button" className="mhb-back" onClick={onBack}>
                ← Back to the boulevard
              </button>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="mhb-meters mhb-glass">
        <div className="mhb-meter">
          <span>Budget</span>
          {budget === null ? (
            <strong className="mhb-muted">Open</strong>
          ) : (
            <>
              <strong>{money(budget)}</strong>
              <small className={remaining !== null && remaining < 0 ? "mhb-over" : ""}>
                {remaining !== null && remaining < 0
                  ? `${money(-remaining)} over`
                  : `${money(remaining ?? 0)} left`}
              </small>
            </>
          )}
        </div>
        <div className="mhb-meter mhb-meter-savings">
          <span>Potential savings</span>
          <strong>
            <Counter value={totals.savings} />
          </strong>
          {totals.unestimated > 0 && <small>+ {totals.unestimated} not yet priced</small>}
          <Sparkle burst={sparkle} />
        </div>
        <button type="button" className="mhb-bag-button" onClick={onBag}>
          <span>Bag</span>
          <strong>{totals.count}</strong>
        </button>
      </div>

      <div className="mhb-lower">
        <AnimatePresence mode="wait">
          {branch && (
            <motion.div
              key={branch.line}
              className="mhb-branch mhb-glass"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.5 }}
            >
              <span>A related discovery</span>
              <p>{branch.line}</p>
              <div>
                <button type="button" className="mhb-gold" onClick={onFollowBranch}>
                  Follow to {SCENES[branch.scene].name}
                </button>
                <button type="button" onClick={onDismissBranch}>
                  Not now
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {narration && (
            <motion.p
              key={narration}
              className="mhb-narration"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.6 }}
            >
              {narration}
            </motion.p>
          )}
        </AnimatePresence>

        <form className="mhb-prompt mhb-glass" onSubmit={submit}>
          <input
            ref={inputRef}
            type="text"
            value={direction}
            maxLength={300}
            placeholder={
              busy
                ? "The concierge is thinking…"
                : "Direct the scene: “take me to the beauty atelier”, “make the snow heavier”"
            }
            aria-label="Direct the scene"
            onChange={(event) => setDirection(event.target.value)}
          />
          <button type="submit" disabled={busy || !direction.trim()} aria-label="Send">
            ↵
          </button>
        </form>
      </div>

      <div className="mhb-status">
        {source === "sample" && (
          <span
            className="mhb-chip"
            title="Merchants, products and offers are fictional placeholders until the SimplyCodes MCP is connected."
          >
            Sample data
          </span>
        )}
        <button
          type="button"
          className={`mhb-chip mhb-chip-${liveStatus}`}
          onClick={onToggleLive}
          title={
            liveStatus === "live" || liveStatus === "connecting"
              ? "Switch to the still world"
              : liveStatus === "still"
                ? "Start the live world"
                : "Try the live world again"
          }
        >
          <i aria-hidden="true" />
          {LIVE_LABEL[liveStatus]}
        </button>
        {liveStatus === "live" && (
          <button type="button" className="mhb-chip" onClick={onToggleMuted}>
            {muted ? "Sound off" : "Sound on"}
          </button>
        )}
      </div>
    </motion.div>
  );
}
