"use client";

import { AnimatePresence, motion } from "motion/react";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { ClaimCheck } from "@/components/relic/claim-check";
import { OfferCard, SourceLine, TruthCard } from "@/components/relic/offer-card";
import { CROSSING, type OrbMood, SHARD_OUT, type Speaker, type Stage } from "@/lib/reality/narrative";
import { money, offerHeadline, shortDate } from "@/lib/relic/offers";
import { useRelic } from "@/lib/relic/store";
import type { GiftPlan, Signal } from "@/lib/relic/types";

import { Fragment } from "./fragment";
import { Orb } from "./orb";

// Reality Mode: NOVA as a shopping assistant, and a real one. A request is
// read by the same planner the game uses, the merchants it picks are looked
// up through the commerce layer, and what comes back is shown as it arrives.
// Nothing on this page is staged except the anomaly, which is fiction and is
// kept apart from every commerce result.

// What is argued over when "Skip to the arena" is used with nothing in the box.
const COURT_REQUEST = "Find holiday gifts for someone who loves music";

const EXAMPLES = [
  "Find holiday gifts for someone who loves music",
  "Find me the best available deals on headphones",
  "I need gifts for my girlfriend, my parents and my brother. My total budget is $400",
  "Discover holiday gaming deals",
];

const CITY = "/relic/rooms/plaza.jpg";

/** What NOVA is doing right now, from the requests actually in flight. */
/** Stores in the order they are shown: the most working codes on record first. */
function ranked(signals: Signal[]) {
  const working = (signal: Signal) => signal.intel?.verification?.workingCount ?? (signal.intel?.offers.length ? 0.5 : -1);
  return [...signals].sort((x, y) => working(y) - working(x) || y.merchant.relevance - x.merchant.relevance);
}

/**
 * The three steps this page goes deep on, and what is handed from each to
 * the next. Claude reads the request and states no facts; everything about a
 * store or a code is from the tool named on the step.
 */
function Chain() {
  const { expedition, planning, signals, looking, mode, truth, consulting } = useRelic();
  // What the truth graph said about what is being bought, in a line.
  const rules = consulting
    ? "The Axioms truth graph is being asked what actually matters for this."
    : truth?.status === "ok"
      ? `The Axioms truth graph has ${truth.laws.length} researched rules for ${truth.category.replace(/-/g, " ")}: see “What actually matters” below.`
      : truth?.status === "guessed"
        ? `The Axioms truth graph has no category for this (its nearest, ${truth.nearest}, is a guess and is not shown).`
        : truth && truth.status !== "not_configured"
          ? truth.reason
          : "";
  // Which source answers is only known once the request has been planned:
  // until then nothing is said to be simulated.
  const known = !planning && Boolean(expedition);
  const live = mode === "simplycodes";
  const merchants = expedition?.merchants.length ?? 0;
  const read = signals.filter((signal) => signal.intel);
  const tests = read.reduce((sum, signal) => sum + (signal.intel?.verification?.testedCount ?? 0), 0);
  const withCodes = read.filter((signal) => signal.intel!.offers.length);
  const offers = withCodes.reduce((sum, signal) => sum + signal.intel!.offers.length, 0);
  const none = read.length - withCodes.length;
  const scanning = looking || signals.some((signal) => signal.status === "scanning");
  type Step = {
    number: number;
    name: string;
    ask: string;
    tool: string;
    /** A second tool used in the step, and what it found. */
    second?: { tool: string; text: string };
    state: "busy" | "done" | "wait";
    text: string;
    hands: string;
  };
  const steps: Step[] = [
    {
      number: 1,
      name: "Discover",
      ask: "Who am I buying for, and what fits?",
      tool: expedition?.engine === "keywords" ? "keyword match" : "Claude",
      // Claude reads the request; the truth graph says what matters when buying it.
      second: { tool: "axioms_consult", text: planning ? "" : rules },
      state: planning || consulting ? "busy" : "done",
      text: planning
        ? "Reading your request."
        : `Read as ${expedition?.shoppingGoal ? `“${expedition.shoppingGoal}”` : "an adventure"}${expedition?.plan ? `, for ${expedition.plan.recipients.length} ${expedition.plan.recipients.length === 1 ? "person" : "people"}` : ""}. Claude reads the request and picks the stores; it states no facts about stores, codes or prices.`,
      hands: planning ? "" : `${merchants} ${merchants === 1 ? "store" : "stores"} to check`,
    },
    {
      number: 5,
      name: "Where to buy",
      ask: "Which store is the safest bet?",
      tool: !known ? "" : live ? "get_merchant_verification" : "simulated data",
      state: planning ? "wait" : scanning ? "busy" : "done",
      text: !known
        ? "Each store is asked how its codes have done in real checkout tests."
        : !live
          ? "Simulated stores for development. None of this is a real merchant."
        : read.length
          ? `SimplyCodes' record of real checkout tests, read live for ${read.length} of ${merchants} stores: ${tests.toLocaleString("en-US")} tests in all.`
          : "Each store is asked how its codes have done in real checkout tests.",
      hands: read.length
        ? `${withCodes.length} with working codes${none ? `, ${none} with none` : ""}`
        : "",
    },
    {
      number: 6,
      name: "Deals & codes",
      ask: "Is there a code that really works?",
      tool: !known ? "" : live ? "get_merchant_codes" : "simulated data",
      state: planning || !read.length ? "wait" : scanning ? "busy" : "done",
      text: !known
        ? "Stores with a working code on record are then asked for their offers."
        : !live
          ? "Simulated offers, labelled as such. They cannot be redeemed."
        : read.length
          ? "Only stores with a working code on record are asked for their offers. A store with none is shown as having none: no saving is invented."
          : "Stores with a working code on record are then asked for their offers.",
      hands: read.length ? `${offers} ${offers === 1 ? "offer" : "offers"}, in SimplyCodes' own order` : "",
    },
  ];
  return (
    <section className="rl-chain" aria-label="How this answer is put together">
      <ol>
        {steps.map((step) => (
          <li key={step.number} className={`rl-chain-${step.state}`}>
            <header>
              <i aria-hidden="true">{step.number}</i>
              <h3>{step.name}</h3>
              {step.tool && <code>{step.tool}</code>}
              {step.second && <code>{step.second.tool}</code>}
            </header>
            <p className="rl-chain-ask">{step.ask}</p>
            <p>{step.text}</p>
            {step.second?.text && <p className="rl-chain-second">{step.second.text}</p>}
            {step.hands && <p className="rl-chain-hands">→ {step.hands}</p>}
          </li>
        ))}
      </ol>
      <p className="rl-chain-more">
        Also here: what actually matters for this product (axioms_consult), checking a claim you were told
        (axioms_check), and &ldquo;Get me to checkout&rdquo; on any offer (axioms_resolve_checkout).
      </p>
    </section>
  );
}

const VERDICTS: Record<string, string> = {
  VERIFIED_OK: "Codes proven at checkout",
  CONFIDENT_NO: "No working code",
  UNTESTED: "Not tested yet",
  WITHHELD: "Withheld by SimplyCodes",
};

/**
 * Step 5, store by store: what SimplyCodes' checkout tests say about each
 * one, and what was done about it. A store with nothing working is listed
 * with the rest and says so.
 */
function Stores({ signals }: { signals: Signal[] }) {
  if (!signals.length) return null;
  const order = ranked(signals);
  const best = order.find((signal) => (signal.intel?.verification?.workingCount ?? 0) > 0);
  return (
    <section className="rl-stores-check" aria-label="Where to buy">
      <header>
        <h2>
          <i aria-hidden="true">5</i> Where to buy
        </h2>
        <p>Most working codes on record first</p>
      </header>
      <ul>
        {order.map((signal) => {
          const check = signal.intel?.verification;
          const offers = signal.intel?.offers.length ?? 0;
          return (
            <motion.li
              key={signal.id}
              className={`rl-store rl-store-${signal.status}`}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.3 }}
            >
              <div className="rl-store-name">
                <strong>{signal.merchant.name}</strong>
                {signal.merchant.domain && <span>{signal.merchant.domain}</span>}
                {signal === best && <b>Most working codes</b>}
              </div>
              {signal.status === "scanning" && <p className="rl-quiet">Asking SimplyCodes…</p>}
              {signal.status === "failed" && <p className="rl-store-none">Could not be read: {signal.failure?.message ?? "no answer"}</p>}
              {check && (
                <div className="rl-store-record">
                  <p>
                    {/* SimplyCodes' own two numbers, side by side: they are not a ratio. */}
                    {check.testedCount !== null && check.workingCount !== null ? (
                      <>
                        <b>{check.workingCount}</b> working {check.workingCount === 1 ? "code" : "codes"} ·{" "}
                        {check.testedCount.toLocaleString("en-US")} checkout tests on record
                      </>
                    ) : (
                      (VERDICTS[check.verdict ?? ""] ?? "No test record")
                    )}
                    {check.lastVerifiedAt ? ` · last checkout test ${shortDate(check.lastVerifiedAt)}` : ""}
                  </p>
                </div>
              )}
              {signal.intel && !check && <p className="rl-quiet">Simulated store: no checkout tests exist for it.</p>}
              {signal.intel && (
                <p className={offers ? "rl-store-hand" : "rl-store-none"}>
                  {offers
                    ? `→ asked for its codes: ${offers} ${offers === 1 ? "offer" : "offers"} below`
                    : (signal.intel.note ?? "No working code right now, so none is shown.")}
                </p>
              )}
            </motion.li>
          );
        })}
      </ul>
    </section>
  );
}

function ResearchLog({ planning, signals }: { planning: boolean; signals: Signal[] }) {
  const lines: { key: string; text: string; state: "busy" | "done" | "none" | "failed" }[] = [];
  if (planning) lines.push({ key: "plan", text: "Reading your request and choosing merchants", state: "busy" });
  for (const signal of signals) {
    const name = signal.merchant.name;
    if (signal.status === "scanning") lines.push({ key: signal.id, text: `Retrieving promotions from ${name}`, state: "busy" });
    else if (signal.status === "detected") {
      const count = signal.intel?.offers.length ?? 0;
      lines.push({ key: signal.id, text: `${name}: ${count} ${count === 1 ? "offer" : "offers"} found`, state: "done" });
    } else if (signal.status === "empty") lines.push({ key: signal.id, text: `${name}: no current offer`, state: "none" });
    else lines.push({ key: signal.id, text: `${name}: ${signal.failure?.message ?? "could not be read"}`, state: "failed" });
  }
  if (!lines.length) return null;
  return (
    <ul className="rl-log" aria-live="polite">
      {lines.map((line) => (
        <motion.li
          key={line.key}
          className={`rl-log-${line.state}`}
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3 }}
        >
          <i aria-hidden="true" />
          {line.text}
        </motion.li>
      ))}
    </ul>
  );
}

/** Who is being bought for, each with their share and what was found for them. */
function GiftList({ plan, signals }: { plan: GiftPlan; signals: Signal[] }) {
  return (
    <section className="rl-plan" aria-label="Gift list">
      <header>
        <h2>Your gift list</h2>
        <p>
          {plan.recipients.length} {plan.recipients.length === 1 ? "person" : "people"}
          {plan.total !== null ? ` · ${money(plan.total)} in all` : ""}
        </p>
      </header>
      <div className="rl-people">
        {plan.recipients.map((person) => {
          const theirs = signals.filter((signal) => person.merchants.includes(signal.id));
          return (
            <article key={person.id} className="rl-person">
              <h3>{person.name}</h3>
              {person.share !== null && <p className="rl-share">{money(person.share)}</p>}
              {person.interests.length > 0 && (
                <ul className="rl-tags">
                  {person.interests.map((interest) => (
                    <li key={interest}>{interest}</li>
                  ))}
                </ul>
              )}
              <ul className="rl-stores">
                {theirs.length === 0 && <li className="rl-quiet">No merchant matched yet</li>}
                {theirs.map((signal) => {
                  const offer = signal.intel?.offers[0];
                  const over =
                    offer?.minimumSpend && person.share !== null && offer.minimumSpend > person.share;
                  return (
                    <li key={signal.id}>
                      <strong>{signal.merchant.name}</strong>
                      {signal.status === "scanning" && <span className="rl-quiet">looking…</span>}
                      {signal.status === "empty" && <span className="rl-quiet">no current offer</span>}
                      {signal.status === "failed" && <span className="rl-quiet">could not be read</span>}
                      {offer && (
                        <span className={over ? "rl-over" : "rl-good"}>
                          {offerHeadline(offer)}
                          {over ? ` · needs ${money(offer.minimumSpend!)}, over their share` : ""}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </article>
          );
        })}
      </div>
      {plan.total !== null && (
        <p className="rl-fine">
          The shares divide your total between people; they are a plan, not prices. No product prices
          are known, so nothing here estimates what you will pay.
        </p>
      )}
    </section>
  );
}

export function Reality({
  stage,
  line,
  speaker,
  orbMood,
  onSubmit,
  onInvestigate,
  onContinue,
  onReopenFragment,
  onEnterCity,
  onCourt,
}: {
  stage: Stage;
  /** What is being said, and by whom. */
  line: string;
  speaker: Speaker;
  orbMood: OrbMood;
  onSubmit: (request: string) => void;
  onInvestigate: () => void;
  onContinue: () => void;
  onReopenFragment: () => void;
  onEnterCity: () => void;
  /** Skip the crossing and the chase: research this request, then go straight to the tribunal. */
  onCourt: (request: string) => void;
}) {
  const { expedition, planning, planError, signals, looking, offers, mode, truth } = useRelic();
  const discovered = useRelic((state) => state.discovered);
  const parked = useRelic((state) => state.fragmentParked);
  const calm = useRelic((state) => state.reducedMotion);
  const saveOffer = useRelic((state) => state.saveOffer);
  const removeOffer = useRelic((state) => state.removeOffer);
  const voiceOn = useRelic((state) => state.voice);
  const toggleVoice = useRelic((state) => state.toggleVoice);
  const [request, setRequest] = useState("");
  const [focused, setFocused] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  const [resetting, setResetting] = useState(false);
  const forget = useRelic((state) => state.forget);
  const relicCount = useRelic((state) => state.relics.length);
  const startOver = (savedOffersToo: boolean) => {
    forget(savedOffersToo);
    // A fresh page: the opening plays again from the greeting.
    // Whatever the address asked for (?full=1, say) is asked for again.
    window.location.replace(window.location.pathname + window.location.search);
  };
  const inputRef = useRef<HTMLInputElement>(null);

  const anomaly = stage === "ECHO_SHARD_DISCOVERED";
  const fragmentOut = SHARD_OUT.includes(stage);
  const crossing = CROSSING.includes(stage);
  const hasResults = Boolean(expedition) || planning;
  // The story has the floor while the anomaly is playing out.
  const busy = planning || anomaly || fragmentOut || crossing;

  useEffect(() => {
    if (stage === "SHOPPING_READY" && !hasResults) inputRef.current?.focus();
  }, [stage, hasResults]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = request.trim();
    if (text && !busy) onSubmit(text);
  };
  const ask = (text: string) => {
    setRequest(text);
    if (!busy) onSubmit(text);
  };
  // An example is put in the box to be edited: the player sends it themselves.
  const start = (text: string) => {
    setRequest(text);
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    // The cursor goes to the end, once the new text is in.
    requestAnimationFrame(() => input.setSelectionRange(text.length, text.length));
  };

  const found = signals.filter((signal) => signal.status === "detected" && signal.intel);
  const mood: OrbMood = focused && orbMood === "idle" ? "listening" : orbMood;

  return (
    <div
      className={`rl${hasResults ? " rl-working" : ""}${stage === "GATEWAY_OPENED" ? " rl-lifting" : ""}${
        crossing && stage !== "GATEWAY_OPENED" ? " rl-dissolving" : ""
      }`}
    >
      <div className="rl-grid" aria-hidden="true" />
      <header className="rl-top rl-piece">
        <span className="rl-mark">NOVA</span>
        <span className="rl-sub">Shopping intelligence</span>
        <nav>
          <button type="button" onClick={() => setShowSaved((open) => !open)}>
            Saved offers ({offers.length})
          </button>
          <button type="button" onClick={toggleVoice} title="Whether NOVA speaks her lines aloud">
            Voice {voiceOn ? "on" : "off"}
          </button>
          <button
            type="button"
            onClick={() => setResetting((open) => !open)}
            title="Forget previous adventures and start from the beginning"
          >
            Reset
          </button>
          {!crossing && (
            <button
              type="button"
              className="rl-court"
              disabled={busy}
              title="Researches what is in the box (or a music gift, if it is empty) and goes straight to NOVA and the Auditor arguing over it"
              onClick={() => onCourt(request.trim() || COURT_REQUEST)}
            >
              Skip to the arena
            </button>
          )}
          {discovered && !crossing && (
            <button type="button" className="rl-enter" onClick={onEnterCity}>
              Enter Neon City
            </button>
          )}
          {mode === "demo" && expedition && !planning && (
            <span className="rl-demo" title="Merchants and offers are fictional until a SimplyCodes key is configured.">
              Simulated offers
            </span>
          )}
        </nav>
      </header>

      <main className="rl-main">
        <div className="rl-presence">
          <Orb mood={mood} gold={anomaly ? 1 : 0} speaking={Boolean(line)} calm={calm} />
          <AnimatePresence>
            {fragmentOut && (
              <motion.div
                key="fragment"
                className="rl-artifact"
                initial={{ opacity: 0, scale: 0.1, x: "-50%", y: "-50%" }}
                animate={{ opacity: 1, scale: 1, x: "22%", y: "-58%" }}
                exit={{ opacity: 0, scale: 0.4 }}
                transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
              >
                <Fragment size={240} city={CITY} calm={calm} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="rl-voice" aria-live="polite">
          <AnimatePresence mode="wait">
            {line && (
              <motion.p
                key={line}
                className={speaker === "keeper" ? "rl-other" : undefined}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.35 }}
              >
                {speaker === "keeper" && <small>Unknown voice</small>}
                {line}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {stage === "INVESTIGATION_CHOICE" && (
            <motion.div
              key="choice"
              className="rl-choice"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5 }}
            >
              <button type="button" className="rl-investigate" onClick={onInvestigate}>
                Investigate the anomaly
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <form className="rl-ask rl-piece" onSubmit={submit}>
          <input
            ref={inputRef}
            type="text"
            value={request}
            maxLength={300}
            disabled={busy}
            placeholder="What are we looking for?"
            aria-label="What are you shopping for?"
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(event) => setRequest(event.target.value)}
          />
          <button type="submit" disabled={busy || !request.trim()}>
            {planning ? "Working…" : "Ask NOVA"}
          </button>
        </form>

        {!hasResults && (
          <>
            <div className="rl-examples rl-piece">
              {EXAMPLES.map((example) => (
                <button key={example} type="button" disabled={busy} onClick={() => start(example)}>
                  {example}
                </button>
              ))}
            </div>
            <div className="rl-quick rl-piece">
              <button type="button" onClick={() => start("Find coupon codes for ")}>
                Find coupon codes
              </button>
              <button type="button" disabled={busy} onClick={() => ask("Surprise me with gift ideas")}>
                Discover gifts
              </button>
              <button type="button" onClick={() => start("I need gifts for … My total budget is $")}>
                Plan holiday shopping
              </button>
              <button type="button" onClick={() => setShowSaved(true)}>
                My saved offers
              </button>
            </div>
          </>
        )}
        {planError && <p className="rl-error">{planError}</p>}

        {hasResults && (
          <div className="rl-results">
            <div className="rl-piece">
              {expedition?.shoppingGoal && (
                <p className="rl-goal">
                  <span>Looking for</span> {expedition.shoppingGoal}
                  {expedition.budget !== null ? ` · budget ${money(expedition.budget)}` : ""}
                </p>
              )}
              {planning && <ResearchLog planning={planning} signals={[]} />}
            </div>
            <div className="rl-piece">
              <Chain />
            </div>
            {expedition?.plan && (
              <div className="rl-piece">
                <GiftList plan={expedition.plan} signals={signals} />
              </div>
            )}
            {signals.length > 0 && (
              <div className="rl-piece">
                <Stores signals={signals} />
              </div>
            )}
            {found.length > 0 && (
              <h2 className="rl-step-title rl-piece">
                <i aria-hidden="true">6</i> Deals &amp; codes
              </h2>
            )}
            {found.length > 0 && (
              <section className="rl-offers" aria-label="Offers">
                {ranked(found).map((signal) => (
                  <div key={signal.id} className="rl-merchant rl-piece">
                    {signal.intel!.offers.slice(0, 2).map((offer) => (
                      <OfferCard
                        key={offer.ref}
                        merchant={signal.merchant.name} merchantId={signal.merchant.id}
                        offer={offer}
                        source={signal.intel!.source}
                        budget={expedition?.budget ?? null}
                        saved={offers.some((item) => item.id === `${signal.merchant.id}:${offer.ref}`)}
                        onSave={() => saveOffer(signal.id, offer.ref)}
                      />
                    ))}
                  </div>
                ))}
                <div className="rl-piece">
                  <SourceLine
                    source={found[0].intel!.source}
                    fetchedAt={found[0].intel!.fetchedAt}
                    verification={found.length === 1 ? found[0].intel!.verification : undefined}
                  />
                </div>
              </section>
            )}
            {expedition && truth && truth.status !== "not_configured" && (
              <div className="rl-piece">
                <TruthCard truth={truth} limit={4} />
              </div>
            )}
            <div className="rl-piece">
              <ClaimCheck category={truth?.status === "ok" ? truth.category : undefined} />
            </div>
            {expedition && !planning && !looking && !expedition.merchants.length && (
              <p className="rl-quiet rl-piece">
                Tell me what, or who, you are shopping for and I will find merchants and offers for it.
              </p>
            )}
          </div>
        )}
      </main>

      <AnimatePresence>
        {parked && !fragmentOut && !crossing && !discovered && (
          <motion.button
            key="parked"
            type="button"
            className="rl-parked"
            title="The thing that is not a gift idea"
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            onClick={onReopenFragment}
          >
            <Fragment size={76} city={CITY} calm={calm} />
            <span>Still here</span>
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {resetting && (
          <motion.div
            key="reset"
            className="rl-reset"
            role="dialog"
            aria-label="Reset"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <h2>Start from the beginning?</h2>
            <p>
              NOVA forgets that Neon City was ever found, along with {relicCount}{" "}
              {relicCount === 1 ? "relic" : "relics"}, your rank and Neon Credits. The opening plays
              again. This cannot be undone.
            </p>
            <div>
              <button type="button" className="rl-reset-go" onClick={() => startOver(false)}>
                Forget adventures
              </button>
              {offers.length > 0 && (
                <button type="button" onClick={() => startOver(true)}>
                  Also clear {offers.length} saved {offers.length === 1 ? "offer" : "offers"}
                </button>
              )}
              <button type="button" onClick={() => setResetting(false)}>
                Cancel
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSaved && (
          <motion.aside
            key="saved"
            className="rl-saved"
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 30 }}
            transition={{ duration: 0.3 }}
          >
            <header>
              <h2>Saved offers</h2>
              <button type="button" onClick={() => setShowSaved(false)} aria-label="Close">
                ×
              </button>
            </header>
            {offers.length === 0 && <p className="rl-quiet">Offers you save are kept here, on this device.</p>}
            {offers.map((item) => (
              <OfferCard key={item.id} merchant={item.merchant.name} merchantId={item.merchant.id} offer={item.offer} source={item.source} budget={null}>
                <button type="button" className="rh-button" onClick={() => removeOffer(item.id)}>
                  Remove
                </button>
              </OfferCard>
            ))}
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The title, shown over the city once the player has arrived. */
export function TitleCard() {
  return (
    <motion.div
      className="rl-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.9 }}
    >
      <div className="rl-title-rule">
        <i />
        <motion.svg
          viewBox="-60 -60 120 120"
          initial={{ scale: 0.4, rotate: -45, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ duration: 1.1, ease: [0.22, 1.2, 0.36, 1] }}
          aria-hidden="true"
        >
          <polygon points="0,-56 56,0 0,56 -56,0" fill="#0c1a26" stroke="#7fe4f5" strokeWidth="2" />
          <polygon points="0,-38 38,0 0,38 -38,0" fill="#232d2f" stroke="#dcba74" strokeWidth="2" />
          <circle r="15" fill="#dcba74" />
        </motion.svg>
        <i />
      </div>
      <motion.h1 initial={{ opacity: 0, letterSpacing: "0.7em" }} animate={{ opacity: 1, letterSpacing: "0.32em" }} transition={{ duration: 1.3, delay: 0.3 }}>
        NEON PROTOCOL
      </motion.h1>
      <motion.h2 initial={{ opacity: 0, letterSpacing: "0.7em" }} animate={{ opacity: 1, letterSpacing: "0.3em" }} transition={{ duration: 1.3, delay: 0.6 }}>
        RELIC HUNTERS
      </motion.h2>
      <motion.div className="rl-title-foot" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 1.2 }}>
        <p>THE FORGOTTEN FESTIVAL</p>
        <em>Every gift begins with an intention.</em>
      </motion.div>
    </motion.div>
  );
}
