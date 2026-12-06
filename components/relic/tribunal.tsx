"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";

import {
  DEMO_ROUNDS,
  ROUNDS,
  SIDE_NAMES,
  type Evidence,
  type Side,
  type Turn,
  dealsFor,
  positionLine,
} from "@/lib/relic/debate";
import * as audio from "@/lib/relic/audio";
import { command, onGameEvent } from "@/lib/relic/events";
import { useRelic } from "@/lib/relic/store";
import * as voice from "@/lib/relic/voice";

import { OfferCard } from "./offer-card";
import { Summary } from "./summary";

// The tribunal, in the plaza. NOVA and the Auditor stand apart in the world
// itself, and what each says appears over its head. There is no screen of
// its own: the statements follow one another without being asked to, and
// after each exchange the shopper is asked who had the better of it. When
// the last round is ruled on, the position left standing is the
// recommendation.
//
// The statements are written by two separate models and arrive one at a
// time, so a side may still be writing when its turn comes: that is shown
// as it is.

const MIN_MS = 3_600;
const MAX_MS = 14_000;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Spot = { x: number; top: number; feet: number };
type Layout = Record<Side, Spot>;

function Rests({ evidence }: { evidence: Evidence }) {
  return (
    <p className="rh-say-rests" title={evidence.text}>
      <span className="rh-court-weight" aria-label={`Weight ${evidence.weight} of 3`}>
        {[1, 2, 3].map((pip) => (
          <i key={pip} className={pip <= evidence.weight ? "rh-court-pip" : ""} />
        ))}
      </span>
      <b>{evidence.label}</b>
      <code>{evidence.source}</code>
    </p>
  );
}

export function Tribunal({ onClose }: { onClose: () => void }) {
  const debate = useRelic((state) => state.debate);
  const signals = useRelic((state) => state.signals);
  const taste = useRelic((state) => state.taste);
  const budget = useRelic((state) => state.expedition?.budget ?? null);
  const saved = useRelic((state) => state.offers);
  const planned = useRelic((state) => state.demo) ? DEMO_ROUNDS : ROUNDS;
  const { theCase, turns, rulings, verdict } = debate;
  // Which statement is being made, and whether it has been made in full.
  const [at, setAt] = useState(0);
  const [heard, setHeard] = useState(false);
  // Where the two of them are standing on the page, as the game reports it.
  const [layout, setLayout] = useState<Layout | null>(null);
  // The summary of everything, opened from the ruling.
  const [summary, setSummary] = useState(false);

  useEffect(() => {
    const stop = onGameEvent((event) => {
      if (event.type === "COURT_LAYOUT") setLayout({ nova: event.nova, auditor: event.auditor });
    });
    // The game is asked where they are standing now: it only says so when that changes.
    command({ type: "COURT_SPEAK", side: null });
    return stop;
  }, []);

  const turn: Turn | undefined = turns[at];
  const round = Math.floor(at / 2);
  const speaker: Side = at % 2 === 0 ? "nova" : "auditor";
  const ruling = heard && at % 2 === 1 && rulings.length === round && !verdict;
  // If the writing stopped short, the rounds that were finished are the whole of it.
  const rounds = debate.status === "ready" ? Math.min(planned, Math.floor(turns.length / 2)) : planned;
  const stopped = !turn && (debate.status === "ready" || debate.status === "none");
  // Every round ruled on, and level: the shopper chooses between the two outright.
  const level = !verdict && debate.status === "ready" && rounds > 0 && rulings.length >= rounds;

  // Each statement is said, held until it has been said or read, and followed by the next.
  useEffect(() => {
    if (!turn || verdict) return;
    let cancelled = false;
    setHeard(false);
    // The attack lands as hard as the evidence behind the statement is solid.
    command({
      type: "COURT_SPEAK",
      side: turn.side,
      weight: theCase?.evidence.find((item) => item.id === turn.cite)?.weight ?? 2,
    });
    audio.sfx[turn.side === "nova" ? "blade" : "shot"]();
    void Promise.all([
      wait(MIN_MS),
      Promise.race([voice.speak(turn.text, turn.side === "nova" ? "nova" : "system"), wait(MAX_MS)]),
    ]).then(() => {
      if (cancelled) return;
      setHeard(true);
      command({ type: "COURT_SPEAK", side: null });
      // NOVA's point is answered at once; the round then waits for the ruling.
      if (at % 2 === 0) setAt(at + 1);
    });
    return () => {
      cancelled = true;
    };
    // One run per statement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, turn?.text, Boolean(verdict)]);

  const rule = useCallback(
    (side: Side) => {
      const state = useRelic.getState();
      if (state.debate.verdict || state.debate.rulings.length !== round) return;
      voice.stop();
      audio.sfx.tick();
      state.ruleDebate(side);
      if (round + 1 < rounds) setAt((round + 1) * 2);
    },
    [round, rounds],
  );

  useEffect(() => {
    if (!ruling && !level) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const side = event.key === "1" ? "nova" : event.key === "2" ? "auditor" : null;
      if (!side) return;
      if (level) useRelic.getState().ruleDebate(side);
      else rule(side);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ruling, level, rule]);

  // The ruling is read for a moment, and then the summary of everything opens by itself.
  useEffect(() => {
    if (!verdict) return;
    audio.sfx.title();
    const timer = setTimeout(() => setSummary(true), 2_600);
    return () => clearTimeout(timer);
  }, [verdict]);

  if (!theCase) return null;
  // Nothing is put over their heads until the game has said where they are.
  const spots = layout;
  // What each has said in this round. NOVA's stays up while the Auditor answers.
  const said: Record<Side, Turn | undefined> = {
    nova: at >= round * 2 ? turns[round * 2] : undefined,
    auditor: at >= round * 2 + 1 ? turns[round * 2 + 1] : undefined,
  };
  const scripted = turns.filter((item) => item.engine === "scripted").length;
  // The deal shown with the ruling is the same one the summary recommends:
  // never an ended offer or one for another country.
  const best = verdict ? dealsFor(theCase, signals, verdict)[0] : undefined;
  const won = best ? { signal: best.signal, offer: best.offer } : null;

  return (
    <motion.div
      className="rh-court"
      role="group"
      aria-label="The tribunal"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      {spots && (["nova", "auditor"] as const).map((side) => {
        const spot = spots[side];
        const mine = said[side];
        const cited = mine ? theCase.evidence.find((item) => item.id === mine.cite) : undefined;
        const writing = !mine && !verdict && speaker === side && !stopped;
        const position = side === "nova" ? theCase.nova : theCase.auditor;
        return (
          <div key={side}>
            {/* Who it is and what it stands for, at its feet. */}
            <p className={`rh-say-name rh-say-name-${side}`} style={{ left: spot.x, top: spot.feet }}>
              <b>{SIDE_NAMES[side]}</b>
              <span>
                {theCase.about === "product" ? "says buy" : "stands for"} {positionLine(position)}
              </span>
            </p>
            {/* Placed beside the speaker, level with its head and clear of it: NOVA's to her right, the Auditor's to its left. */}
            <div className={`rh-say-at rh-say-at-${side}`} style={{ left: spot.x, top: spot.top }}>
            <AnimatePresence mode="wait">
              {!verdict && (mine || writing) && (
                <motion.div
                  key={mine ? `${side}-${round}` : `${side}-writing`}
                  className={`rh-say rh-say-${side}${mine && at % 2 === (side === "nova" ? 0 : 1) && !heard ? " rh-say-now" : ""}`}
                  role="status"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  {mine ? (
                    <>
                      <p className="rh-say-text">{mine.text}</p>
                      {cited && <Rests evidence={cited} />}
                      {mine.engine === "scripted" && <p className="rh-say-plain">Read plainly from the evidence.</p>}
                    </>
                  ) : (
                    <p className="rh-say-writing" aria-label={`${SIDE_NAMES[side]} is writing`}>
                      <i />
                      <i />
                      <i />
                    </p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
            </div>
          </div>
        );
      })}

      {theCase.fellBack && !verdict && (
        <p className="rh-court-fellback" role="note">
          {theCase.fellBack}
        </p>
      )}

      <AnimatePresence>{summary && verdict && <Summary key="summary" onBack={() => setSummary(false)} onClose={onClose} />}</AnimatePresence>

      <div className="rh-court-bar">
        <AnimatePresence mode="wait">
          {verdict ? (
            <motion.div key="verdict" className="rh-court-verdict" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
              <p className="rh-eyebrow rh-gold">
                The ruling · you sided with NOVA {verdict.rulings.nova}, the Auditor {verdict.rulings.auditor}
                {verdict.casting ? " · level, so you chose between them" : ""}
              </p>
              <h3>
                {verdict.winner === "nova" ? "NOVA's recommendation stands" : "The Auditor's case carries"}:{" "}
                {positionLine(verdict.position)}
              </h3>
              {/* First, where they cannot be scrolled out of sight. */}
              <div className="rh-row">
                <button type="button" className="rh-button rh-button-main" onClick={() => setSummary(true)}>
                  Summary: what we learned, what to buy and why
                </button>
                <button type="button" className="rh-button" onClick={onClose}>
                  Continue
                </button>
              </div>
              {theCase.about === "product" && (
                <p className="rh-note">
                  {theCase.subject}.{" "}
                  {won
                    ? "Where to buy it, by the code most thoroughly proven at checkout:"
                    : "No store checked has a working code for it right now, and none is made up."}
                </p>
              )}
              {won ? (
                <OfferCard
                  merchant={won.signal.merchant.name}
                  merchantId={won.signal.merchant.id}
                  offer={won.offer}
                  source={won.signal.intel!.source}
                  budget={budget}
                  saved={saved.some((item) => item.id === `${won.signal.merchant.id}:${won.offer.ref}`)}
                  onSave={() => useRelic.getState().saveOffer(won.signal.id, won.offer.ref)}
                />
              ) : theCase.about === "product" ? null : (
                <p className="rh-note">
                  No code is recommended. Nothing here has been proven recently enough to rely on, and no saving is made
                  up in its place. The offers are still under Offers.
                </p>
              )}
              <p className="rh-note">
                Two separate models argued from the same evidence, and every statement was checked against it in code.
                {scripted ? ` ${scripted} of ${turns.length} could not be shown as written and ${scripted === 1 ? "was" : "were"} read plainly from the evidence instead.` : ""}
                {theCase.simulated ? " The offers argued over are simulated." : ""}
                {theCase.fellBack ? ` ${theCase.fellBack}` : ""}
              </p>
            </motion.div>
          ) : level ? (
            <motion.div key="level" className="rh-court-rule" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
              <p>
                It is level: NOVA {rulings.filter((side) => side === "nova").length}, the Auditor{" "}
                {rulings.filter((side) => side === "auditor").length}. The decision is yours. Which is it to be?
              </p>
              <button type="button" className="rh-button rh-court-for-nova" onClick={() => useRelic.getState().ruleDebate("nova")}>
                <kbd>1</kbd> {positionLine(theCase.nova)}
              </button>
              <button type="button" className="rh-button rh-court-for-auditor" onClick={() => useRelic.getState().ruleDebate("auditor")}>
                <kbd>2</kbd> {positionLine(theCase.auditor)}
              </button>
            </motion.div>
          ) : ruling ? (
            <motion.div key={`rule-${round}`} className="rh-court-rule" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
              <p>
                Round {round + 1} of {rounds}: who had the better of that?
              </p>
              <button type="button" className="rh-button rh-court-for-nova" onClick={() => rule("nova")}>
                <kbd>1</kbd> NOVA
              </button>
              <button type="button" className="rh-button rh-court-for-auditor" onClick={() => rule("auditor")}>
                <kbd>2</kbd> The Auditor
              </button>
            </motion.div>
          ) : stopped ? (
            <motion.div key="stopped" className="rh-court-rule" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <p>The argument stopped short.</p>
              <button type="button" className="rh-button" onClick={onClose}>
                Continue
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
