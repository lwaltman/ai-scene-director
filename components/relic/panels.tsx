"use client";

import { motion } from "motion/react";
import { type FormEvent, useEffect, useRef, useState, useMemo } from "react";

import { shortDate } from "@/lib/relic/offers";
import { novaOnOffers, offersFound } from "@/lib/relic/lines";
import { useRelic } from "@/lib/relic/store";
import {
  CATEGORY_NAMES,
  PRIORITY_NAMES,
  SAVING_NAMES,
  type Taste,
  bestOffer,
  offerFit,
  ATTUNE_ROUNDS,
  subjectOf,
} from "@/lib/relic/taste";
import { RELICS, type Rarity, rankFor } from "@/lib/relic/types";

import { OfferCard, SourceLine, TruthCard } from "./offer-card";

const pop = {
  initial: { opacity: 0, scale: 0.95, y: 16 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.97, y: 8 },
  transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] as const },
};

function Modal({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      className="rh-modal"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      <motion.section className={`rh-panel ${className}`} role="dialog" aria-label={label} {...pop}>
        {children}
      </motion.section>
    </motion.div>
  );
}

const EXAMPLES = [
  "Find a great holiday deal on headphones",
  "Gifts for someone who loves photography",
  "Stylish gifts under $200",
  "Surprise me with an adventure",
];

const WORLDS = [
  { name: "The Velvet Ruins", note: "An abandoned luxury district" },
  { name: "The Eden Complex", note: "A bioluminescent research garden" },
  { name: "The Orbital Outpost", note: "A deserted station" },
  { name: "The Fractured Simulation", note: "A corrupted digital world" },
  { name: "The Midnight Rift", note: "A golden realm of rare relics" },
];

/** Choose or ask for an expedition. */
export function ExpeditionBoard({ onClose }: { onClose: () => void }) {
  const { expedition, planning, planError, planExpedition, signals, looking } = useRelic();
  const [request, setRequest] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (request.trim() && !planning) void planExpedition(request.trim());
  };
  const found = offersFound(signals).length;
  return (
    <Modal label="Expedition board" className="rh-board">
      <header>
        <p className="rh-eyebrow">Relic Hunters Guild · Expedition board</p>
        <h2>Where to, Commander?</h2>
        <button type="button" className="rh-x" onClick={onClose} aria-label="Close the board">
          ×
        </button>
      </header>

      <div className={`rh-card rh-card-live${expedition ? " rh-card-chosen" : ""}`}>
        <div className="rh-card-art" style={{ backgroundImage: "url(/relic/rooms/lab-a.jpg)" }} />
        <div className="rh-card-body">
          <p className="rh-eyebrow rh-gold">
            {expedition ? "Expedition accepted" : "Rift open"} · The Forgotten Laboratory
          </p>
          <h3>{expedition?.title ?? "The Sonic Phantom"}</h3>
          <p>
            {expedition?.storyline ??
              "An abandoned acoustic research laboratory beneath the city has suddenly come back online, and something inside it is singing."}
          </p>
          <ul className="rh-facts">
            <li>Difficulty: Apprentice</li>
            <li>Relic: Sonic Core (Rare)</li>
            <li>250 XP · 120 Neon Credits</li>
            {expedition?.shoppingGoal && (
              <li className="rh-gold">
                NOVA is looking into: {expedition.shoppingGoal}
                {looking ? " …" : found ? ` (${found} found)` : ""}
              </li>
            )}
          </ul>
          <div className="rh-row">
            {expedition ? (
              <button type="button" className="rh-button rh-button-main" onClick={onClose}>
                To the rift
              </button>
            ) : (
              <button
                type="button"
                className="rh-button rh-button-main"
                disabled={planning}
                onClick={() => void planExpedition("").then((ok) => ok && onClose())}
              >
                Accept the expedition
              </button>
            )}
          </div>
        </div>
      </div>

      <form className="rh-ask" onSubmit={submit}>
        <input
          ref={inputRef}
          type="text"
          value={request}
          maxLength={300}
          disabled={planning}
          placeholder="Or ask NOVA for an adventure: “find me a deal on headphones”"
          aria-label="Ask NOVA for an expedition"
          onChange={(event) => setRequest(event.target.value)}
        />
        <button type="submit" className="rh-button" disabled={planning || !request.trim()}>
          {planning ? "Charting…" : "Ask NOVA"}
        </button>
      </form>
      <div className="rh-examples">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            disabled={planning}
            onClick={() => {
              setRequest(example);
              void planExpedition(example);
            }}
          >
            {example}
          </button>
        ))}
      </div>
      {planError && <p className="rh-error">{planError}</p>}

      <div className="rh-future">
        {WORLDS.map((world) => (
          <div key={world.name} className="rh-card rh-card-shut">
            <strong>{world.name}</strong>
            <small>{world.note}</small>
            <em>Rift dormant</em>
          </div>
        ))}
      </div>
    </Modal>
  );
}

const RARITY_CLASS: Record<Rarity, string> = {
  Common: "rh-rarity-common",
  Uncommon: "rh-rarity-uncommon",
  Rare: "rh-rarity-rare",
  Epic: "rh-rarity-epic",
  Legendary: "rh-rarity-legendary",
};

/** The relic has been recovered: what it gives, and what NOVA found. */
export function TreasureReveal({ onReturn }: { onReturn: () => void }) {
  const state = useRelic();
  const { expedition, signals, looking, earned, offers, taste } = state;
  const relic = RELICS[expedition?.relic ?? "sonic-core"];
  const found = offersFound(signals, taste);
  const nova = novaOnOffers(expedition, signals, looking, taste);
  const xp = earned.reduce((sum, item) => sum + item.xp, 0);
  const credits = earned.reduce((sum, item) => sum + item.credits, 0);
  return (
    <motion.div
      className="rh-reveal"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.7 }}
    >
      <div className="rh-rays" aria-hidden="true" />
      <motion.section
        className="rh-panel rh-reveal-card"
        role="dialog"
        aria-label="Relic recovered"
        initial={{ scale: 0.86, y: 40 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ duration: 0.8, ease: [0.22, 1.2, 0.36, 1] }}
      >
        <div className="rh-reveal-relic">
          <motion.img
            src={`/relic/sprites/${relic.sprite}.png`}
            alt=""
            initial={{ scale: 0.4, rotate: -12, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ duration: 1, delay: 0.2, ease: [0.22, 1.4, 0.36, 1] }}
          />
        </div>
        <div className="rh-reveal-body">
          <p className="rh-eyebrow rh-gold">Relic recovered · {expedition?.title ?? "Expedition"}</p>
          <h2>{relic.name}</h2>
          <p className={`rh-rarity ${RARITY_CLASS[relic.rarity]}`}>{relic.rarity} relic</p>
          <p className="rh-muted">{relic.description}</p>

          <h3>Guild rewards</h3>
          <div className="rh-rewards">
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
              <strong>+{xp}</strong>
              <span>XP</span>
            </motion.div>
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.62 }}>
              <strong>+{credits}</strong>
              <span>Neon Credits</span>
            </motion.div>
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.74 }}>
              <strong>Sonic Gold</strong>
              <span>NOVA aura</span>
            </motion.div>
          </div>
          <p className="rh-note">Guild rewards are part of the game and have no cash value.</p>

          <h3>Real-world intelligence</h3>
          <p className="rh-nova-says">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/relic/sprites/nova-${nova.mood}.png`} alt="" />
            <span>
              <b>NOVA</b>
              {nova.line}
            </span>
          </p>
          <div className="rh-reveal-offers">
            {found.map((signal) => {
              const offer = bestOffer(signal.intel!.offers, taste);
              return (
                <OfferCard
                  key={signal.id}
                  merchant={signal.merchant.name} merchantId={signal.merchant.id}
                  offer={offer}
                  fit={offerFit(offer, taste).reasons}
                  source={signal.intel!.source}
                  budget={expedition?.budget ?? null}
                  saved={offers.some((item) => item.id === `${signal.merchant.id}:${offer.ref}`)}
                  onSave={() => state.saveOffer(signal.id, offer.ref)}
                />
              );
            })}
            {found.length > 0 && (
              <>
                <SourceLine
                  source={found[0].intel!.source}
                  fetchedAt={found[0].intel!.fetchedAt}
                  verification={found.length === 1 ? found[0].intel!.verification : undefined}
                />
                <p className="rh-note">
                  No product prices are known, so no dollar saving is estimated.{" "}
                  {taste
                    ? "For each merchant, the offer that best suits what NOVA learned in the escape is shown"
                    : "Each merchant\u2019s first-listed offer is shown"}
                  ; the rest are under Offers.
                </p>
              </>
            )}
          </div>

          <p className="rh-tagline">THE WORLD IS FICTIONAL. THE TREASURE IS REAL.</p>
          <div className="rh-row rh-row-center">
            <button type="button" className="rh-button rh-button-main" onClick={onReturn}>
              Return to the Guild
            </button>
          </div>
        </div>
      </motion.section>
    </motion.div>
  );
}

/** The Vault: recovered relics, and saved offers, kept apart. */
export function RelicVault({ onClose }: { onClose: () => void }) {
  const state = useRelic();
  const [tab, setTab] = useState<"relics" | "offers">("relics");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const rank = rankFor(state.xp);
  return (
    <Modal label="The Relic Vault" className="rh-vault">
      <header>
        <p className="rh-eyebrow">Relic Hunters Guild · The Relic Vault</p>
        <h2>The collection</h2>
        <button type="button" className="rh-x" onClick={onClose} aria-label="Close the Vault">
          ×
        </button>
      </header>
      <div className="rh-rank">
        <div>
          <strong>{rank.name}</strong>
          <span>
            {state.xp} XP · {state.credits} Neon Credits
          </span>
        </div>
        <div className="rh-bar">
          <i style={{ width: `${Math.round(rank.progress * 100)}%` }} />
        </div>
        <small>{rank.next ? `${rank.toNext} XP to ${rank.next}` : "Highest rank reached"}</small>
      </div>
      <div className="rh-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "relics"} onClick={() => setTab("relics")}>
          Artifacts ({state.relics.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === "offers"} onClick={() => setTab("offers")}>
          Commerce intelligence ({state.offers.length})
        </button>
      </div>

      {tab === "relics" ? (
        <div className="rh-cases">
          {Object.values(RELICS).map((relic) => {
            const held = state.relics.find((item) => item.id === relic.id);
            return (
              <div key={relic.id} className={`rh-case${held ? "" : " rh-case-empty"}`}>
                <div className="rh-case-glass">
                  {held ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/relic/sprites/${relic.sprite}.png`} alt="" />
                  ) : (
                    <span>?</span>
                  )}
                </div>
                <strong>{held ? relic.name : "Undiscovered"}</strong>
                {held ? (
                  <>
                    <em className={RARITY_CLASS[relic.rarity]}>{relic.rarity}</em>
                    <small>{relic.description}</small>
                    <small>
                      {held.expeditionTitle} · {shortDate(held.collectedAt)}
                    </small>
                  </>
                ) : (
                  <small>Somewhere beyond a rift.</small>
                )}
              </div>
            );
          })}
          <p className="rh-note">Rarity describes the game&rsquo;s artifacts only, never a merchant offer.</p>
        </div>
      ) : (
        <div className="rh-scroll">
          {state.offers.length === 0 && (
            <p className="rh-empty">
              Offers NOVA finds on an expedition, or that you look up under Offers, can be saved here.
            </p>
          )}
          {state.offers.map((item) => (
            <div key={item.id} className="rh-saved">
              <OfferCard merchant={item.merchant.name} merchantId={item.merchant.id} offer={item.offer} source={item.source} budget={null}>
                <button
                  type="button"
                  className="rh-button"
                  onClick={async () => {
                    setNotes((current) => ({ ...current, [item.id]: "Checking…" }));
                    const note = await state.refreshOffer(item.id);
                    setNotes((current) => ({ ...current, [item.id]: note }));
                  }}
                >
                  Refresh
                </button>
                <button type="button" className="rh-button" onClick={() => state.removeOffer(item.id)}>
                  Remove
                </button>
              </OfferCard>
              <p className="rh-muted">
                {item.expeditionTitle} · saved {shortDate(item.savedAt)}
                {notes[item.id] ? ` · ${notes[item.id]}` : ""}
              </p>
              <SourceLine source={item.source} fetchedAt={item.fetchedAt} />
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** Direct shopping access: the offers, with no game in the way. */
export function OffersPanel({ onClose }: { onClose: () => void }) {
  const state = useRelic();
  const { expedition, signals, looking, planning, offers, taste } = state;
  const [request, setRequest] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (request.trim() && !planning) void state.planExpedition(request.trim());
  };
  return (
    <Modal label="Offers" className="rh-offers">
      <header>
        <p className="rh-eyebrow">Commerce intelligence · Direct access</p>
        <h2>Offers, without the adventure</h2>
        <button type="button" className="rh-x" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>
      <form className="rh-ask" onSubmit={submit}>
        <input
          type="text"
          value={request}
          maxLength={300}
          disabled={planning}
          placeholder="What are you shopping for?"
          aria-label="What are you shopping for?"
          onChange={(event) => setRequest(event.target.value)}
        />
        <button type="submit" className="rh-button rh-button-main" disabled={planning || !request.trim()}>
          {planning ? "Looking…" : "Look it up"}
        </button>
      </form>
      <p className="rh-note">
        Looking something up also sets it as your expedition, should you want to play for it. You
        never have to.
      </p>
      <div className="rh-scroll">
        {taste && <TasteCard taste={taste} onForget={state.forgetTaste} folded />}
        {state.truth && <TruthCard truth={state.truth} limit={4} />}
        {expedition?.shoppingGoal && (
          <p className="rh-muted">
            For: {expedition.shoppingGoal}
            {looking ? " · reading the merchants…" : ""}
          </p>
        )}
        {!expedition?.merchants.length && !planning && (
          <p className="rh-empty">Nothing has been looked up yet.</p>
        )}
        {signals.map((signal) => (
          <div key={signal.id} className="rh-saved">
            {signal.status === "scanning" && <p className="rh-muted">{signal.merchant.name}: reading…</p>}
            {signal.status === "empty" && (
              <p className="rh-muted">{signal.merchant.name}: no current offer found.</p>
            )}
            {signal.status === "failed" && (
              <p className="rh-error">
                {signal.merchant.name}: {signal.failure?.message ?? "could not be read"}
              </p>
            )}
            {signal.intel?.offers.map((offer) => (
              <OfferCard
                key={offer.ref}
                merchant={signal.merchant.name} merchantId={signal.merchant.id}
                offer={offer}
                fit={offerFit(offer, taste).reasons}
                source={signal.intel!.source}
                budget={expedition?.budget ?? null}
                saved={offers.some((item) => item.id === `${signal.merchant.id}:${offer.ref}`)}
                onSave={() => state.saveOffer(signal.id, offer.ref)}
              />
            ))}
            {signal.intel?.note && <p className="rh-note">{signal.intel.note}</p>}
            {signal.intel && (signal.intel.offers.length > 0 || signal.intel.verification) && (
              <SourceLine
                source={signal.intel.source}
                fetchedAt={signal.intel.fetchedAt}
                verification={signal.intel.verification}
              />
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}

/** What the treasure of the escape taught NOVA, and a way to make her forget it. */
export function TasteCard({
  taste,
  onForget,
  folded = false,
}: {
  taste: Taste;
  onForget?: () => void;
  /** Show the sentence only, with the rest behind a disclosure. */
  folded?: boolean;
}) {
  // When the request is a gift, the first three are about the person it is for.
  const subject = subjectOf(useRelic((state) => state.expedition?.plan));
  const who = subject ? `${subject.name.charAt(0).toUpperCase()}${subject.name.slice(1)}` : "";
  const rows: [string, string][] = [
    [subject ? `${who} is into` : "Looking among", taste.categories.map((id) => CATEGORY_NAMES[id]).join(", ")],
    [subject ? "Shops that suit them" : "Shops that suit it", taste.merchants.map((merchant) => merchant.name).join(", ")],
    [subject ? "Would reach for" : "The kind that fits", taste.styles.join(", ")],
    ["You like to save by", taste.saving ? SAVING_NAMES[taste.saving] : ""],
    ["Matters most to you", taste.priority ? PRIORITY_NAMES[taste.priority] : ""],
  ];
  const Rest = folded ? "details" : "div";
  return (
    <div className="rh-taste">
      <p className="rh-eyebrow rh-gold">
        {subject ? `What NOVA has learned about shopping for ${subject.name}` : "What NOVA has learned about your request"}
      </p>
      {taste.summary && <p className="rh-taste-summary">{taste.summary}</p>}
      <Rest className="rh-taste-rest">
        {folded && <summary>What this is based on, and how to forget it</summary>}
      <dl>
        {rows
          .filter(([, value]) => value)
          .map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      <p className="rh-note">
        NOVA uses this to choose which merchants to look into and which of their offers to show
        first. It never changes what an offer says. It is kept in this browser only.
      </p>
      {onForget && (
        <div className="rh-row">
          <button type="button" className="rh-button" onClick={onForget}>
            Forget this
          </button>
        </div>
      )}
      </Rest>
    </div>
  );
}

/**
 * A treasure taken in the escape: three cards, of which the player picks
 * one. The chase holds still while they are up. Each pick is one more thing
 * NOVA knows about how the player shops.
 */
// Rules already shown in this visit, so each treasure turns up a new one.
const SHOWN_LAWS = new Set<string>();

export function TrovePanel({ onClose }: { onClose: () => void }) {
  // The round is cleared from the store as soon as one is picked; keep what was shown.
  const [round] = useState(() => useRelic.getState().attune.round);
  const learned = useRelic((state) => state.attune.picks.length);
  const truth = useRelic((state) => state.truth);
  const [chosen, setChosen] = useState<number | null>(null);
  const consulting = useRelic((state) => state.consulting);
  const subject = subjectOf(useRelic((state) => state.expedition?.plan));
  // Each pick asks the truth graph again with the choice, and turns up the
  // rule that now matters most which has not been shown before.
  // Only a choice about the product bears on the rules. A shop, or a way of
  // saving, changes something else, and the panel says what.
  const aboutProduct = round?.kind === "category" || round?.kind === "style";
  const picked = chosen !== null ? round?.options[chosen] : undefined;
  const shop = useRelic((state) => (round?.kind === "merchant" && picked ? state.signals.find((signal) => signal.id === picked.value) : undefined));
  const law = useMemo(() => {
    if (chosen === null || truth?.status !== "ok" || !aboutProduct) return null;
    if (truth.narrowedBy?.length) return truth.laws.find((item) => !SHOWN_LAWS.has(item.id)) ?? truth.laws[0];
    return truth.laws[(Math.max(1, learned) - 1) % truth.laws.length];
  }, [chosen, truth, learned, aboutProduct]);
  const lawRef = useRef(law);
  lawRef.current = law;
  useEffect(
    () => () => {
      if (lawRef.current) SHOWN_LAWS.add(lawRef.current.id);
    },
    [],
  );
  const done = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pick = (index: number) => {
    if (chosen !== null || !round?.options[index]) return;
    setChosen(index);
    void useRelic.getState().chooseAttunement(index);
    // Longer when there is something to read; Continue ends it sooner.
    const kind = round.kind;
    done.current = setTimeout(
      onClose,
      kind === "merchant" ? 7_500 : kind === "saving" || kind === "priority" ? 4_000 : useRelic.getState().truth?.status === "ok" ? 6_000 : 1_300,
    );
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const index = ["1", "2", "3"].indexOf(event.key);
      if (index >= 0) pickRef.current(index);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (done.current) clearTimeout(done.current);
      useRelic.getState().offerAttunement(false);
    };
  }, []);
  useEffect(() => {
    if (!round) onClose();
  }, [round, onClose]);
  if (!round) return null;
  return (
    <motion.div
      className="rh-cards"
      role="dialog"
      aria-label="Choose a treasure"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <header>
        <p className="rh-eyebrow rh-gold">
          Treasure · {round.index + 1} of {round.total}
        </p>
        <h2>{round.question}</h2>
      </header>
      <ol>
        {round.options.map((option, index) => (
          <motion.li
            key={option.value}
            initial={{ opacity: 0, y: 40, rotate: (index - 1) * 5 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            transition={{ duration: 0.35, delay: 0.08 * index }}
          >
            <button
              type="button"
              disabled={chosen !== null}
              className={chosen === index ? "rh-card-chosen" : chosen !== null ? "rh-card-passed" : ""}
              onClick={() => pick(index)}
            >
              <kbd>{index + 1}</kbd>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/relic/sprites/treasure.png" alt="" />
              <strong>{option.label}</strong>
              <small>{option.detail}</small>
            </button>
          </motion.li>
        ))}
      </ol>
      <p className={`rh-cards-gain${chosen !== null ? " rh-cards-gained" : ""}`} role="status">
        {chosen !== null
          ? `NOVA knows more about your request · ${Math.min(round.total, learned)} of ${round.total}`
          : subject
            ? `Pick the one that fits ${round.kind === "saving" || round.kind === "priority" ? "how you want to save on this" : subject.name}. The chase waits. No offer is being made.`
            : "Pick the one that fits what you are after. The chase waits. No offer is being made."}
      </p>
      {law && truth?.status === "ok" && (
        <motion.div className="rh-cards-law" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
          <p className="rh-eyebrow rh-gold">What actually matters · {truth.category.replace(/-/g, " ")}</p>
          <p className="rh-truth-narrow">
            {consulting ? (
              <i>Asking the truth graph again, with your choice…</i>
            ) : truth.narrowedBy?.length ? (
              <>
                <span>Narrowed by your choices</span>
                {truth.narrowedBy.map((choice) => (
                  <b key={choice}>{choice}</b>
                ))}
              </>
            ) : (
              <i>An overview so far. Your next choices narrow it.</i>
            )}
          </p>
          <p>{law.text}</p>
          <p className="rh-source rh-source-live">
            <span>
              <b>From the Axioms truth graph</b> · {law.tier === "forged" ? "verified rule" : "probable rule"} ·
              generated {new Date(truth.generatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
            </span>
          </p>
          <button type="button" className="rh-button rh-button-main" onClick={onClose}>
            Continue
          </button>
        </motion.div>
      )}
      {picked && !aboutProduct && (
        <motion.div className="rh-cards-law" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
          <p className="rh-eyebrow rh-gold">What this changes</p>
          {round.kind === "merchant" ? (
            <>
              <p>
                <b>{picked.label}</b> will be looked at first, and its offers shown first.
              </p>
              {!shop ? (
                <p className="rh-note">It is not among the stores for this request, and there is no request to look it up for.</p>
              ) : shop.status === "scanning" ? (
                <p className="rh-note rh-claim-wait">Asking SimplyCodes about {picked.label} now…</p>
              ) : shop.status === "failed" ? (
                <p className="rh-note">{picked.label} could not be read: {shop.failure?.message ?? "no answer"} Nothing is made up in its place.</p>
              ) : (
                <p>
                  {shop.intel?.verification && shop.intel.verification.workingCount !== null && shop.intel.verification.testedCount !== null
                    ? `SimplyCodes has ${shop.intel.verification.workingCount} working ${shop.intel.verification.workingCount === 1 ? "code" : "codes"} and ${shop.intel.verification.testedCount.toLocaleString("en-US")} checkout tests on record for it. `
                    : ""}
                  {shop.intel?.offers.length
                    ? `${shop.intel.offers.length} ${shop.intel.offers.length === 1 ? "offer is" : "offers are"} now under Offers.`
                    : "It has no working code right now, so no offer is shown for it."}
                </p>
              )}
              {shop?.intel && (
                <p className="rh-source rh-source-live">
                  <span>
                    {shop.intel.source === "simplycodes"
                      ? "Read live from SimplyCodes (get_merchant_verification, get_merchant_codes)."
                      : "A simulated store, for development."}
                  </span>
                </p>
              )}
            </>
          ) : (
            <p>
              Offers that give you <b>{picked.detail || picked.label}</b> will be shown first. It does not change what any offer
              says, and no offer is hidden.
            </p>
          )}
          <button type="button" className="rh-button rh-button-main" onClick={onClose}>
            Continue
          </button>
        </motion.div>
      )}
      {chosen !== null && !consulting && aboutProduct && truth?.status === "guessed" && (
        <motion.div className="rh-cards-law" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
          <p className="rh-eyebrow">Axioms truth graph · no category for this</p>
          <p className="rh-note">
            It has no rules for <q>{truth.topic}</q>. Its nearest category is <b>{truth.nearest}</b>, which is a guess, so
            those rules are not shown.
          </p>
          <button type="button" className="rh-button rh-button-main" onClick={onClose}>
            Continue
          </button>
        </motion.div>
      )}
      {round.simulated && (
        <p className="rh-source rh-source-demo">Simulated merchants, for development. They are fictional.</p>
      )}
      {chosen === null && (
        <button type="button" className="rh-button" onClick={onClose}>
          Leave it for now
        </button>
      )}
    </motion.div>
  );
}

/** In the plaza after the escape: what the treasure the player took taught NOVA. */
export function AttunedPanel({ onClose }: { onClose: () => void }) {
  const taste = useRelic((state) => state.taste);
  const taken = useRelic((state) => state.attune.picks.length);
  const truth = useRelic((state) => state.truth);
  return (
    <Modal label="What the treasure told NOVA" className="rh-attuned">
      <header>
        <p className="rh-eyebrow">
          What the treasure told NOVA · {taken} of {ATTUNE_ROUNDS}
        </p>
        <h2>NOVA understands your request better</h2>
      </header>
      <p className="rh-nova-says">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/relic/sprites/nova-celebrating.png" alt="" />
        <span>
          <b>NOVA</b>
          {taken >= ATTUNE_ROUNDS
            ? "Every treasure you picked told me more about what we are shopping for, Commander. This is what I have."
            : "You only picked some of the treasure, Commander, so this is a partial picture of the request. It is still more than I had."}
        </span>
      </p>
      {taste && <TasteCard taste={taste} />}
      {truth && <TruthCard truth={truth} />}
      <p className="rh-note">Guild rewards are part of the game and have no cash value.</p>
      <div className="rh-row">
        <button type="button" className="rh-button rh-button-main" onClick={onClose}>
          Continue
        </button>
      </div>
    </Modal>
  );
}

export function PausePanel({ onClose }: { onClose: () => void }) {
  const state = useRelic();
  return (
    <Modal label="Paused" className="rh-pause">
      <header>
        <p className="rh-eyebrow">Paused</p>
        <h2>Neon Protocol: Relic Hunters</h2>
      </header>
      <dl className="rh-keys">
        <dt>Click the floor</dt>
        <dd>Walk there (hold to keep walking)</dd>
        <dt>Click a portal, door, person or object</dt>
        <dd>Go to it and use it</dd>
        <dt>Click an enemy</dt>
        <dd>Go to it and strike (hold to keep striking)</dd>
        <dt>W A S D / arrows · J</dt>
        <dd>Move and strike from the keyboard</dd>
        <dt>Space</dt>
        <dd>Phase Dash</dd>
        <dt>Q</dt>
        <dd>Relic Vision</dd>
        <dt>F</dt>
        <dd>NOVA&rsquo;s ability</dd>
        <dt>M · V · O</dt>
        <dd>Board · Vault · Offers</dd>
      </dl>
      <div className="rh-row">
        <button type="button" className="rh-button" onClick={state.toggleMuted}>
          Sound: {state.muted ? "off" : "on"}
        </button>
        <button type="button" className="rh-button" onClick={state.toggleVoice}>
          NOVA&rsquo;s voice: {state.voice ? "on" : "off"}
        </button>
        <button type="button" className="rh-button" onClick={state.toggleReducedMotion}>
          Reduced motion: {state.reducedMotion ? "on" : "off"}
        </button>
        <button type="button" className="rh-button rh-button-main" onClick={onClose}>
          Resume
        </button>
      </div>
    </Modal>
  );
}

export function DefeatPanel({ onRetry }: { onRetry: () => void }) {
  return (
    <Modal label="Defeated" className="rh-pause">
      <header>
        <p className="rh-eyebrow rh-red">Systems critical</p>
        <h2>NOVA pulls you back</h2>
      </header>
      <p className="rh-muted">
        You restart this room at full health. Everything you have recovered or saved is kept.
      </p>
      <div className="rh-row">
        <button type="button" className="rh-button rh-button-main" autoFocus onClick={onRetry}>
          Try again
        </button>
      </div>
    </Modal>
  );
}
