"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

import { ESCAPE_SECTIONS, KEEPER_NAME, SPEAKER_NAMES } from "@/lib/reality/narrative";
import { objective } from "@/lib/relic/lines";
import { ATTUNE_ROUNDS } from "@/lib/relic/taste";
import { type Ability, MAX_HEALTH, useRelic } from "@/lib/relic/store";
import { ROOMS } from "@/game/relic/rooms";

const ABILITIES: { id: Ability; key: string; name: string }[] = [
  { id: "dash", key: "Space", name: "Phase Dash" },
  { id: "vision", key: "Q", name: "Relic Vision" },
  { id: "nova", key: "F", name: "NOVA" },
];

/** One ability: lit when ready, filling back up while it cools down. */
function AbilityChip({ id, hotkey, name }: { id: Ability; hotkey: string; name: string }) {
  const cooldown = useRelic((state) => state.cooldowns[id]);
  const [, tick] = useState(0);
  const left = Math.max(0, cooldown.at + cooldown.ms - Date.now());
  useEffect(() => {
    if (left <= 0) return;
    const timer = setInterval(() => tick((count) => count + 1), 60);
    const stop = setTimeout(() => clearInterval(timer), left + 80);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
    // Restarts on each use of the ability.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cooldown.at]);
  const ready = left <= 0;
  return (
    <div className={`rh-ability${ready ? " rh-ability-ready" : ""}`}>
      <i style={{ height: ready ? "100%" : `${100 - (left / Math.max(1, cooldown.ms)) * 100}%` }} />
      <kbd>{hotkey}</kbd>
      <span>{name}</span>
    </div>
  );
}

export function Hud({
  onOffers,
  onVault,
  onPause,
  onReturn,
}: {
  onOffers: () => void;
  onVault: () => void;
  onPause: () => void;
  /** Back to the shopping page. */
  onReturn: () => void;
}) {
  const health = useRelic((state) => state.health);
  const room = useRelic((state) => state.room);
  const expedition = useRelic((state) => state.expedition);
  const progress = useRelic((state) => state.progress);
  const hint = useRelic((state) => state.hint);
  const relics = useRelic((state) => state.relics.length);
  const mode = useRelic((state) => state.mode);
  const looking = useRelic((state) => state.looking);
  const stage = useRelic((state) => state.stage);
  const goal =
    stage === "AMBUSH_STARTED"
      ? "Get to the hovercraft"
      : objective(expedition, progress, room);
  return (
    <div className="rh-hud">
      <div className="rh-top-left">
        <div className="rh-health" aria-label={`Health ${health} of ${MAX_HEALTH}`}>
          {Array.from({ length: MAX_HEALTH }, (_, index) => (
            <i key={index} className={index < health ? "rh-pip-full" : ""} />
          ))}
        </div>
        <p className="rh-eyebrow">{ROOMS[room].name}</p>
        <div className="rh-objective">
          {expedition && <strong>{expedition.title}</strong>}
          <AnimatePresence mode="wait">
            <motion.span
              key={goal}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            >
              {goal}
            </motion.span>
          </AnimatePresence>
        </div>
      </div>

      <div className="rh-top-right">
        <button type="button" className="rh-chip" onClick={onVault} title="The Relic Vault (V)">
          Relics {relics}
        </button>
        <button type="button" className="rh-chip" onClick={onOffers} title="See offers without playing (O)">
          Offers{looking ? " …" : ""}
        </button>
        <button type="button" className="rh-chip" onClick={onPause} title="Pause (Esc)">
          Pause
        </button>
        <button
          type="button"
          className="rh-chip rh-chip-return"
          onClick={onReturn}
          title="Back to the shopping page. Nothing is lost."
        >
          Return to NOVA
        </button>
        {mode === "demo" && (
          <span
            className="rh-chip rh-chip-demo"
            title="Merchants and offers are fictional until a SimplyCodes key is configured."
          >
            Simulated offers
          </span>
        )}
        {mode === "simplycodes" && <span className="rh-chip rh-chip-live">Live · SimplyCodes</span>}
      </div>

      <div className="rh-abilities">
        {ABILITIES.map((ability) => (
          <AbilityChip key={ability.id} id={ability.id} hotkey={ability.key} name={ability.name} />
        ))}
      </div>

      <AnimatePresence>
        {hint && (
          <motion.p
            key={hint}
            className="rh-hint"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <kbd>Click</kbd> {hint}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The hovercraft escape: how the vehicle is holding up and how far there is to go. */
export function EscapeHud() {
  const escape = useRelic((state) => state.escape);
  const learned = useRelic((state) => state.attune.picks.length);
  const [, tick] = useState(0);
  const left = Math.max(0, escape.boostAt + escape.boostMs - Date.now());
  useEffect(() => {
    if (left <= 0) return;
    const timer = setInterval(() => tick((count) => count + 1), 80);
    const stop = setTimeout(() => clearInterval(timer), left + 100);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
    // Restarts on each boost.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [escape.boostAt]);
  return (
    <div className="rh-hud">
      <div className="rh-top-left">
        <div className="rh-health" aria-label={`Hovercraft integrity ${escape.integrity} of 4`}>
          {Array.from({ length: 4 }, (_, index) => (
            <i key={index} className={index < escape.integrity ? "rh-pip-full" : ""} />
          ))}
        </div>
        <p className="rh-eyebrow">{ESCAPE_SECTIONS[escape.section]?.name ?? "Escape"}</p>
        <div className="rh-objective">
          <strong>Escape</strong>
          <span>{escape.section >= 3 ? "Reach the plaza" : "Follow the cyan markers"}</span>
        </div>
      </div>
      <div className="rh-intel" aria-label={`Shopping intelligence ${learned} of ${ATTUNE_ROUNDS}`}>
        <span>Shopping intelligence</span>
        <div>
          {Array.from({ length: ATTUNE_ROUNDS }, (_, index) => (
            <i key={index} className={index < learned ? "rh-intel-on" : ""} />
          ))}
        </div>
      </div>
      <div className="rh-route" aria-label="Distance to the plaza">
        <i style={{ width: `${Math.round(escape.progress * 100)}%` }} />
        <b aria-hidden="true" />
      </div>
      <div className="rh-abilities">
        <div className="rh-ability rh-ability-ready">
          <kbd>A</kbd>
          <span>Fire behind</span>
        </div>
        <div className="rh-ability rh-ability-ready">
          <kbd>D</kbd>
          <span>Fire ahead</span>
        </div>
        <div className={`rh-ability${left <= 0 ? " rh-ability-ready" : ""}`}>
          <i style={{ height: left <= 0 ? "100%" : `${100 - (left / Math.max(1, escape.boostMs)) * 100}%` }} />
          <kbd>Space</kbd>
          <span>Boost</span>
        </div>
        <div className="rh-ability rh-ability-ready">
          <kbd>W S</kbd>
          <span>Steer</span>
        </div>
      </div>
    </div>
  );
}

/** Who is speaking and what they said: a small box, not a chat window. */
export function Dialogue({ speaker }: { speaker: { name: string; line: string; at: number } | null }) {
  const nova = useRelic((state) => state.nova);
  const stage = useRelic((state) => state.stage);
  const met = useRelic((state) => state.discovered) && stage !== "ESCAPE" && stage !== "VEHICLE_PARKED";
  // Whoever spoke last has the box.
  const other = speaker && speaker.at > nova.at ? speaker : null;
  const line = other ? other.line : nova.line;
  const stamp = other ? other.at : nova.at;
  const who = other ? null : nova.who;
  // The voice in the shard has no name until its owner has been met.
  const name = other
    ? other.name
    : who === "keeper"
      ? met
        ? KEEPER_NAME
        : SPEAKER_NAMES.keeper
      : SPEAKER_NAMES[who ?? "nova"];
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!line) return;
    setShown(true);
    // Long enough to read: a base, plus time per character.
    const timer = setTimeout(() => setShown(false), 4_200 + line.length * 45);
    return () => clearTimeout(timer);
  }, [line, stamp]);
  const portrait = other
    ? "/relic/sprites/guildmaster.png"
    : who === "keeper"
      ? met
        ? "/relic/sprites/keeper.png"
        : null
      : who === "system"
        ? "/relic/sprites/auditor.png"
        : `/relic/sprites/nova-${nova.mood}.png`;
  return (
    <AnimatePresence>
      {shown && line && (
        <motion.div
          key={stamp}
          className={`rh-dialogue rh-dialogue-${other ? "other" : who}`}
          role="status"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.3 }}
        >
          {portrait ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={`rh-portrait${who === "nova" ? " rh-portrait-nova" : ""}`} src={portrait} alt="" />
          ) : (
            <span className="rh-portrait rh-portrait-shard" aria-hidden="true" />
          )}
          <p>
            <b>{name}</b>
            {line}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
