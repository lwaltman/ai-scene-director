"use client";

// Shared state for Relic Hunters. Phaser writes what the interface needs to
// show (health, room, cooldowns, the interaction hint) a few times a second
// at most, never per frame. The interface writes what the world needs to
// know (whether a panel has the keyboard). Relics, saved offers, experience,
// credits and settings are kept in localStorage.

import { create } from "zustand";
import { persist } from "zustand/middleware";

import { signalStrength } from "@/lib/relic/offers";
import type { ScanResponse, TruthPack } from "@/lib/relic/commerce-types";
import type { Speaker, Stage } from "@/lib/reality/narrative";
import {
  DEMO_ROUNDS,
  type DebateCase,
  type GiftIdeas,
  ROUNDS,
  type Side,
  type Turn,
  type Verdict,
  buildCase,
  evenSplit,
  giftCase,
  verdictOf,
} from "@/lib/relic/debate";
import { emit } from "@/lib/relic/events";
import {
  type AttunePick,
  type AttuneResponse,
  type AttuneRound,
  type Taste,
  TRUTH_TOPICS,
  categoryOf,
  narrowing,
  subjectOf,
  withPick,
} from "@/lib/relic/taste";
import {
  type CollectedRelic,
  type CommerceMode,
  type Expedition,
  type NovaMood,
  REWARDS,
  type RoomId,
  type SavedOffer,
  type Signal,
} from "@/lib/relic/types";

export type Panel = null | "board" | "reveal" | "vault" | "offers" | "pause" | "defeat" | "attuned" | "trove";

/**
 * What the treasure thrown in the escape has taught NOVA so far. A pursuer
 * wrecked throws a treasure, which comes up as three cards; the one the
 * player picks is a choice. It is kept after the escape until the plaza has shown it.
 */
export type Attunement = {
  status: "idle" | "loading" | "ready" | "done" | "failed";
  /** The next three treasures, ready to be thrown. */
  round: AttuneRound | null;
  picks: AttunePick[];
  /** True while those three are up on screen as cards. */
  offered: boolean;
};

const noAttunement: Attunement = { status: "idle", round: null, picks: [], offered: false };
// Counts escapes and choices, so an answer that arrives late is ignored.
let attuneRun = 0;
export type Ability = "dash" | "vision" | "nova";

/** How far the current expedition has got. All of it is set by the game. */
export type Progress = {
  entered: boolean;
  nodes: string[];
  powered: boolean;
  guardianDown: boolean;
  relic: boolean;
  secrets: string[];
};

const noProgress: Progress = {
  entered: false,
  nodes: [],
  powered: false,
  guardianDown: false,
  relic: false,
  secrets: [],
};

export const NODES_NEEDED = 2;
export const MAX_HEALTH = 6;

type RelicState = {
  /** The game has built its first room and can be shown. */
  ready: boolean;
  /** Where the opening story has got to. Also says which reality is on screen. */
  stage: Stage;
  /** The Echo Shard has been seen and set aside for now. */
  fragmentParked: boolean;
  /** Neon City has been found, on this visit or an earlier one. */
  discovered: boolean;
  room: RoomId;
  health: number;
  /** When each ability was last used and for how long it is unavailable. */
  cooldowns: Record<Ability, { at: number; ms: number }>;
  /** The interaction on offer, such as "Enter the rift", or "". */
  hint: string;
  /** The line being said in the city, who is saying it, and NOVA's mood. */
  nova: { mood: NovaMood; line: string; at: number; who: Speaker };
  panel: Panel;
  expedition: Expedition | null;
  /** True while the Game Master is writing an expedition. */
  planning: boolean;
  planError: string;
  progress: Progress;
  /** What NOVA has found out about the expedition's merchants. */
  signals: Signal[];
  looking: boolean;
  mode: CommerceMode | null;
  /** In the ambush: whether the hovercraft can be boarded yet. */
  wayOut: boolean;
  /** The hovercraft escape, as the interface needs to show it. */
  escape: { section: number; integrity: number; progress: number; boostAt: number; boostMs: number };
  /** Experience and credits earned in this expedition, for the reveal. */
  earned: { xp: number; credits: number; reason: string }[];
  attune: Attunement;
  /** What actually matters in what the player is shopping for, from the Axioms truth graph. */
  truth: TruthPack | null;
  /** The last call to the Axioms truth graph, so the page can show it being made. */
  consultCall: { topic: string; question: string; at: number } | null;
  /** True for the short cut of the opening, which is the default. ?full=1 plays it at full length. */
  demo: boolean;
  /**
   * The tribunal. "none" means there was nothing to argue about. The case is
   * set as soon as it is known; the statements arrive one at a time after it.
   */
  debate: {
    status: "idle" | "preparing" | "ready" | "none";
    theCase: DebateCase | null;
    turns: Turn[];
    /** Whom the shopper sided with, round by round. */
    rulings: Side[];
    verdict: Verdict | null;
  };
  consulting: boolean;

  /** What the treasure of the escape has taught NOVA about how the player shops. Kept. */
  taste: Taste | null;
  relics: CollectedRelic[];
  offers: SavedOffer[];
  xp: number;
  credits: number;
  expeditionsCompleted: number;
  muted: boolean;
  /** Whether NOVA speaks her lines aloud. */
  voice: boolean;
  reducedMotion: boolean;

  setReady: () => void;
  setStage: (stage: Stage) => void;
  parkFragment: (parked: boolean) => void;
  markDiscovered: () => void;
  setRoom: (room: RoomId) => void;
  setHealth: (health: number) => void;
  useAbility: (ability: Ability, ms: number) => void;
  setHint: (hint: string) => void;
  setWayOut: (open: boolean) => void;
  setEscape: (patch: Partial<RelicState["escape"]>) => void;
  say: (mood: NovaMood, line: string, who?: Speaker) => void;
  setPanel: (panel: Panel) => void;
  /** Ask the Game Master for an expedition. An empty request gives the opening one. */
  planExpedition: (request: string) => Promise<boolean>;
  lookIntoMerchants: () => Promise<void>;
  /** Look one more store up for this request: a shop the player has just chosen. Does nothing if it is already being read. */
  lookIntoMerchant: (id: string, name: string) => Promise<void>;
  mark: (patch: Partial<Progress>) => void;
  grant: (xp: number, credits: number, reason: string) => void;
  collectRelic: (id: string) => void;
  saveOffer: (signalId: string, offerRef: string) => void;
  removeOffer: (id: string) => void;
  refreshOffer: (id: string) => Promise<string>;
  finishExpedition: () => void;
  /** The escape has begun: have the first three treasures written. */
  beginAttunement: () => Promise<void>;
  /** The three cards have come up, or have gone. */
  offerAttunement: (offered: boolean) => void;
  /** The player has picked one of the three. */
  chooseAttunement: (index: number) => Promise<void>;
  /** Ask again for a round that could not be fetched. */
  retryAttunement: () => Promise<void>;
  /** What the escape taught has been shown: nothing more is pending. */
  leaveAttunement: () => void;
  /** Ask the Axioms truth graph what matters when choosing `topic`. */
  /** `narrowedBy` marks a follow-up turn: the choices that narrowed it. A failed follow-up keeps the rules already shown. */
  consultTruth: (topic: string, question?: string, narrowedBy?: string[]) => Promise<void>;
  forgetTaste: () => void;
  /**
   * Forget previous adventures: that Neon City was ever found, the relics,
   * experience and credits. Saved offers are real shopping finds, so they
   * are only cleared when asked for.
   */
  /** Work out the case and have the two sides write their statements, in turn. */
  prepareDebate: () => Promise<void>;
  ruleDebate: (side: Side) => void;
  forget: (savedOffersToo: boolean) => void;
  toggleMuted: () => void;
  toggleVoice: () => void;
  toggleReducedMotion: () => void;
};

// Stores added to a request because the player chose them from a treasure.
// They are read and shown like any other, but are not put before the hall.
const fromTreasure = new Set<string>();

const noDebate: RelicState["debate"] = { status: "idle", theCase: null, turns: [], rulings: [], verdict: null };
let debateRun = 0;

async function post<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || `Request failed (${response.status})`);
  return data;
}

export const useRelic = create<RelicState>()(
  persist(
    (set, get) => ({
      ready: false,
      stage: "REALITY_INITIALIZING",
      fragmentParked: false,
      discovered: false,
      room: "plaza",
      health: MAX_HEALTH,
      cooldowns: {
        dash: { at: 0, ms: 0 },
        vision: { at: 0, ms: 0 },
        nova: { at: 0, ms: 0 },
      },
      hint: "",
      nova: { mood: "idle", line: "", at: 0, who: "nova" },
      panel: null,
      expedition: null,
      planning: false,
      planError: "",
      progress: noProgress,
      signals: [],
      looking: false,
      mode: null,
      wayOut: false,
      escape: { section: 0, integrity: 4, progress: 0, boostAt: 0, boostMs: 0 },
      earned: [],
      attune: noAttunement,
      truth: null,
      consultCall: null,
      demo: true,
      debate: noDebate,
      consulting: false,

      taste: null,
      relics: [],
      offers: [],
      xp: 0,
      credits: 0,
      expeditionsCompleted: 0,
      muted: false,
      voice: true,
      reducedMotion: false,

      setReady: () => set({ ready: true }),
      setStage: (stage) => set({ stage }),
      parkFragment: (fragmentParked) => set({ fragmentParked }),
      markDiscovered: () => set({ discovered: true }),
      setRoom: (room) => set({ room }),
      setHealth: (health) => set({ health }),
      useAbility: (ability, ms) =>
        set((state) => ({
          cooldowns: { ...state.cooldowns, [ability]: { at: Date.now(), ms } },
        })),
      setHint: (hint) => {
        if (get().hint !== hint) set({ hint });
      },
      setWayOut: (wayOut) => set({ wayOut }),
      setEscape: (patch) => set((state) => ({ escape: { ...state.escape, ...patch } })),
      say: (mood, line, who = "nova") => set({ nova: { mood, line, at: Date.now(), who } }),
      setPanel: (panel) => set({ panel }),

      planExpedition: async (request) => {
        set({ planning: true, planError: "" });
        try {
          const expedition = await post<Expedition>("/api/relic/expedition", {
            request,
            taste: get().taste,
          });
          debateRun += 1;
          fromTreasure.clear();
          set({
            debate: noDebate,
            expedition,
            mode: expedition.mode,
            planning: false,
            progress: noProgress,
            signals: [],
            earned: [],
          });
          emit({ type: "EXPEDITION_STARTED", title: expedition.title });
          // What matters when choosing this, from the truth graph, alongside the offers.
          // It covers mainline product categories, so it is asked about the
          // product (never the whole request, which may name people), and
          // failing that about the best-known product of the leading category.
          const goal = expedition.shoppingGoal.trim();
          const lead = [...expedition.merchants].sort((a, b) => b.relevance - a.relevance)[0];
          const mainline = lead ? TRUTH_TOPICS[lead.category] : "";
          void (async () => {
            if (goal) await get().consultTruth(goal, goal);
            if (mainline && get().truth?.status !== "ok") await get().consultTruth(mainline);
          })();
          // NOVA starts looking into the merchants while the player sets off.
          void get().lookIntoMerchants();
          return true;
        } catch (caught) {
          set({
            planning: false,
            planError: caught instanceof Error ? caught.message : String(caught),
          });
          return false;
        }
      },

      lookIntoMerchants: async () => {
        const expedition = get().expedition;
        if (!expedition || get().looking || !expedition.merchants.length) return;
        set({
          looking: true,
          signals: expedition.merchants.map((merchant) => ({
            id: merchant.id,
            merchant,
            status: "scanning" as const,
            intel: null,
            failure: null,
            strength: 0,
            decoded: false,
            solved: false,
          })),
        });
        const patch = (id: string, change: Partial<Signal>) =>
          set((state) => ({
            signals: state.signals.map((signal) =>
              signal.id === id ? { ...signal, ...change } : signal,
            ),
          }));
        await Promise.all(
          expedition.merchants.map(async (merchant) => {
            emit({ type: "MCP_REQUEST_STARTED", merchant: merchant.name });
            let answer: ScanResponse;
            try {
              answer = await post<ScanResponse>("/api/relic/scan", { merchant: merchant.id });
            } catch {
              answer = {
                failure: { kind: "unavailable", message: "The commerce source could not answer." },
              };
            }
            if (get().expedition?.id !== expedition.id) return;
            if ("failure" in answer) {
              patch(merchant.id, { status: "failed", failure: answer.failure });
              emit({ type: "MCP_REQUEST_FAILED", merchant: merchant.name, failure: answer.failure });
              return;
            }
            const { intel } = answer;
            patch(merchant.id, {
              status: intel.offers.length ? "detected" : "empty",
              intel,
              strength: signalStrength(merchant.relevance, intel),
            });
            emit({
              type: "MCP_REQUEST_COMPLETED",
              merchant: merchant.name,
              offers: intel.offers.length,
            });
            if (intel.offers.length) {
              emit({ type: "MERCHANT_OFFER_DISCOVERED", merchant: merchant.name });
            }
          }),
        );
        if (get().expedition?.id === expedition.id) set({ looking: false });
      },

      mark: (patch) => set((state) => ({ progress: { ...state.progress, ...patch } })),

      grant: (xp, credits, reason) => {
        set((state) => ({
          xp: state.xp + xp,
          credits: state.credits + credits,
          earned: [...state.earned, { xp, credits, reason }],
        }));
        emit({ type: "REWARD_GRANTED", xp, credits, reason });
      },

      collectRelic: (id) => {
        const expedition = get().expedition;
        // A relic already in the collection is kept once; the rewards still count.
        if (!get().relics.some((relic) => relic.id === id)) {
          set((state) => ({
            relics: [
              {
                id,
                expeditionTitle: expedition?.title ?? "An expedition",
                collectedAt: new Date().toISOString(),
              },
              ...state.relics,
            ],
          }));
        }
        get().grant(REWARDS.relicXp, REWARDS.relicCredits, "Recovered the relic");
      },

      saveOffer: (signalId, offerRef) => {
        const { expedition, signals, offers } = get();
        const signal = signals.find((item) => item.id === signalId);
        const offer = signal?.intel?.offers.find((item) => item.ref === offerRef);
        if (!signal?.intel || !offer) return;
        const id = `${signal.merchant.id}:${offer.ref}`;
        if (offers.some((item) => item.id === id)) return;
        set({
          offers: [
            {
              id,
              offer,
              merchant: signal.intel.merchant,
              expeditionTitle: expedition?.title ?? "Direct access",
              savedAt: new Date().toISOString(),
              fetchedAt: signal.intel.fetchedAt,
              source: signal.intel.source,
            },
            ...offers,
          ],
        });
        emit({ type: "MERCHANT_OFFER_SAVED", merchant: signal.merchant.name });
        get().grant(REWARDS.offerXp, 0, `Saved an offer from ${signal.merchant.name}`);
      },

      removeOffer: (id) =>
        set((state) => ({ offers: state.offers.filter((item) => item.id !== id) })),

      refreshOffer: async (id) => {
        const item = get().offers.find((entry) => entry.id === id);
        if (!item) return "";
        let answer: ScanResponse;
        try {
          answer = await post<ScanResponse>("/api/relic/scan", { merchant: item.merchant.id });
        } catch {
          return "Could not reach the commerce source.";
        }
        if ("failure" in answer) return answer.failure.message;
        const current = answer.intel.offers.find((offer) => offer.ref === item.offer.ref);
        if (!current) return "This offer is no longer listed.";
        set((state) => ({
          offers: state.offers.map((entry) =>
            entry.id === id ? { ...entry, offer: current, fetchedAt: answer.intel.fetchedAt } : entry,
          ),
        }));
        return "Up to date.";
      },

      finishExpedition: () => {
        const expedition = get().expedition;
        if (!expedition) return;
        emit({ type: "EXPEDITION_COMPLETED", title: expedition.title });
        set((state) => ({
          expedition: null,
          progress: noProgress,
          signals: [],
          earned: [],
          expeditionsCompleted: state.expeditionsCompleted + 1,
        }));
      },

      lookIntoMerchant: async (id, name) => {
        const expedition = get().expedition;
        if (!expedition || get().signals.some((signal) => signal.id === id)) return;
        // Until the source answers, what is known of it is its name.
        const placeholder = {
          id,
          name,
          domain: null,
          category: get().taste?.categories[0] ?? expedition.merchants[0]?.category ?? ("home" as const),
          tags: [] as string[],
          // The player chose it: it leads.
          relevance: 1,
        };
        set((state) => ({
          expedition: state.expedition ? { ...state.expedition, merchants: [...state.expedition.merchants, placeholder] } : state.expedition,
          signals: [
            ...state.signals,
            { id, merchant: placeholder, status: "scanning" as const, intel: null, failure: null, strength: 0, decoded: false, solved: false },
          ],
        }));
        fromTreasure.add(id);
        emit({ type: "MCP_REQUEST_STARTED", merchant: name });
        let answer: ScanResponse;
        try {
          answer = await post<ScanResponse>("/api/relic/scan", { merchant: id });
        } catch {
          answer = { failure: { kind: "unavailable", message: "The commerce source could not answer." } };
        }
        if (get().expedition?.id !== expedition.id) return;
        const patch = (change: Partial<Signal>) =>
          set((state) => ({ signals: state.signals.map((signal) => (signal.id === id ? { ...signal, ...change } : signal)) }));
        if ("failure" in answer) {
          patch({ status: "failed", failure: answer.failure });
          emit({ type: "MCP_REQUEST_FAILED", merchant: name, failure: answer.failure });
          return;
        }
        const { intel } = answer;
        // What the source says the store is replaces the placeholder.
        const merchant = { ...intel.merchant, relevance: 1 };
        set((state) => ({
          expedition: state.expedition
            ? { ...state.expedition, merchants: state.expedition.merchants.map((item) => (item.id === id ? merchant : item)) }
            : state.expedition,
        }));
        patch({ merchant, status: intel.offers.length ? "detected" : "empty", intel, strength: signalStrength(1, intel) });
        emit({ type: "MCP_REQUEST_COMPLETED", merchant: name, offers: intel.offers.length });
        if (intel.offers.length) emit({ type: "MERCHANT_OFFER_DISCOVERED", merchant: name });
      },

      beginAttunement: async () => {
        set({ attune: noAttunement });
        await get().retryAttunement();
      },

      retryAttunement: async () => {
        const { attune } = get();
        if (attune.status === "loading" || attune.status === "ready" || attune.status === "done") return;
        const run = ++attuneRun;
        const { picks } = attune;
        set({ attune: { status: "loading", round: null, picks, offered: false } });
        try {
          const answer = await post<AttuneResponse>("/api/relic/attune", {
            picks,
            request: get().expedition?.request ?? "",
            // Who the request is for, when it is a gift: the treasures are about them.
            subject: subjectOf(get().expedition?.plan),
            // The mainline product, for the truth graph: never the whole request.
            topic:
              get().truth?.status === "ok"
                ? (get().truth as { category: string }).category.replace(/-/g, " ")
                : (get().expedition?.shoppingGoal ?? ""),
          });
          if (run !== attuneRun) return;
          if ("round" in answer) {
            set({ attune: { status: "ready", round: answer.round, picks, offered: false } });
            return;
          }
          set((state) => ({
            attune: { status: "done", round: null, picks, offered: false },
            taste: state.taste
              ? { ...state.taste, summary: answer.done.summary || state.taste.summary }
              : state.taste,
          }));
          get().say("celebrating", answer.done.line);
          get().grant(REWARDS.attuneXp, 0, "Taught NOVA how you shop");
          emit({ type: "ATTUNE_DONE" });
        } catch {
          if (run !== attuneRun) return;
          set({ attune: { status: "failed", round: null, picks, offered: false } });
        }
      },

      offerAttunement: (offered) => {
        const { attune } = get();
        if (attune.offered !== offered) set({ attune: { ...attune, offered } });
      },

      chooseAttunement: async (index) => {
        const { attune } = get();
        const option = attune.round?.options[index];
        if (attune.status !== "ready" || !attune.round || !option) return;
        const pick: AttunePick = {
          kind: attune.round.kind,
          value: option.value,
          label: option.label,
          passed: attune.round.options.filter((other) => other !== option).map((other) => other.label),
        };
        // Each choice is kept as it is made, so a crash loses nothing.
        set((state) => ({
          attune: { status: "idle", round: null, picks: [...attune.picks, pick], offered: false },
          taste: withPick(state.taste, pick),
        }));
        emit({ type: "ATTUNE_CHOSEN", index });
        // Each choice is another turn with the truth graph: the same mainline
        // product, asked again with what the shopper has said so far.
        const truth = get().truth;
        const chosen = [...attune.picks, pick];
        const category = categoryOf(chosen.find((item) => item.kind === "category")?.value);
        const subject = subjectOf(get().expedition?.plan);
        const { said, question } = narrowing(chosen);
        // The kind of thing just chosen is what the truth graph is asked about
        // from here on, with what the request said the person is into.
        // A shop they chose is looked up there and then, if it is not already being read.
        if (pick.kind === "merchant") void get().lookIntoMerchant(pick.value, pick.label);
        if (pick.kind === "category" && category) {
          // With a request, it is asked about what the card they took actually
          // covers ("band tees, jackets and accessories"), not about a stock
          // product for the whole category. If it has no rules for that, it
          // says so, and no unrelated rules are shown in their place. Only
          // with no request at all is the category's best-known product used.
          const about = get().expedition ? option.detail || option.label : TRUTH_TOPICS[category];
          void get().consultTruth(about, subject?.interests.join(", ") ?? "");
          await get().retryAttunement();
          return;
        }
        const topic =
          truth?.status === "ok"
            ? truth.category.replace(/-/g, " ")
            : get().expedition?.shoppingGoal.trim() || (category ? TRUTH_TOPICS[category] : "");
        if (topic && question && !(truth?.status === "ok" && truth.question === question)) {
          void get().consultTruth(topic, question, said);
        } else if (topic && truth?.status !== "ok") {
          void get().consultTruth(topic);
        }
        await get().retryAttunement();
      },

      leaveAttunement: () => {
        attuneRun += 1;
        set({ attune: noAttunement });
      },

      consultTruth: async (topic, question = "", narrowedBy) => {
        set({ consulting: true, consultCall: { topic, question, at: Date.now() } });
        let pack: TruthPack;
        try {
          pack = await post<TruthPack>("/api/relic/truth", { topic, question });
        } catch {
          pack = { status: "unavailable", topic, reason: "The Axioms truth graph could not be reached." };
        }
        const before = get().truth;
        // A follow-up turn that fails does not take away rules already shown.
        if (narrowedBy && pack.status !== "ok" && before?.status === "ok") {
          set({ consulting: false });
          return;
        }
        set({ truth: pack.status === "ok" && narrowedBy?.length ? { ...pack, narrowedBy } : pack, consulting: false });
        emit({ type: "TRUTH_CONSULTED", ok: pack.status === "ok" });
      },

      forgetTaste: () => set({ taste: null }),

      prepareDebate: async () => {
        const { debate, expedition, signals, taste, truth } = get();
        if (debate.status === "preparing" || debate.status === "ready") return;
        const run = ++debateRun;
        if (!expedition) {
          set({ debate: { ...noDebate, status: "none" } });
          return;
        }
        set({ debate: { ...noDebate, status: "preparing" } });
        // The argument is about what to buy: two different gifts that answer
        // the request, with whatever the truth graph knows about each.
        let theCase: DebateCase | null = null;
        // Why the argument is not about what to buy, if it turns out not to be.
        let fellBack = "The two gifts to argue over could not be worked out this time, so this argument is about which offer to use instead.";
        const goal = expedition.shoppingGoal.trim() || expedition.request;
        const subject = subjectOf(expedition.plan);
        // The treasures do not reach the hall. They narrow what NOVA shows and
        // where she looks; the argument is about the request as it was made,
        // so that it is not narrowed to something the truth graph has no
        // rules for.
        const chosen = null;
        try {
          // A model names two different gifts that answer the request, each sold by a store that was checked.
          const { ideas } = await post<{ ideas: GiftIdeas | null }>("/api/relic/debate", {
            op: "ideas",
            goal,
            subject: subject ? `${subject.name}${subject.interests.length ? `, who is into ${subject.interests.join(", ")}` : ""}` : "",
            // The stores the request itself led to, not ones added from a treasure.
            stores: expedition.merchants
              .filter((merchant) => !fromTreasure.has(merchant.id))
              .map((merchant) => ({ id: merchant.id, name: merchant.name, sells: merchant.tags })),
          });
          if (run !== debateRun) return;
          if (ideas) {
            // The truth graph is asked what it knows about each of the two.
            const rules: Record<Side, TruthPack | null> = { nova: null, auditor: null };
            for (const side of ["nova", "auditor"] as const) {
              const topic = ideas[side].product;
              set({ consulting: true, consultCall: { topic, question: goal, at: Date.now() } });
              try {
                rules[side] = await post<TruthPack>("/api/relic/truth", { topic, question: goal });
              } catch {
                rules[side] = null;
              }
              // What it answered is shown as it is, including that it has no category for this.
              set(rules[side] ? { truth: rules[side], consulting: false } : { consulting: false });
              if (run !== debateRun) return;
            }
            theCase = giftCase(expedition, get().signals, chosen, ideas, rules);
            if (!theCase) {
              fellBack = `The Axioms truth graph has no rules for either gift that fits this request (${ideas.nova.product}, ${ideas.auditor.product}), so there is nothing researched to argue from. This argument is about which offer to use instead.`;
            }
          }
        } catch {
          theCase = null;
        }
        if (run !== debateRun) return;
        // The truth graph had too little on this: argue about which offer to use, if there are any.
        if (!theCase) {
          const offers = buildCase(expedition, get().signals, chosen, get().truth);
          theCase = offers ? { ...offers, fellBack } : null;
        }
        if (!theCase) {
          set({ debate: { ...noDebate, status: "none" } });
          return;
        }
        set({ debate: { ...noDebate, status: "preparing", theCase } });
        // Two models, one statement at a time: each sees only what the other has said.
        const rounds = get().demo ? DEMO_ROUNDS : ROUNDS;
        for (let index = 0; index < rounds * 2; index += 1) {
          const side: Side = index % 2 === 0 ? "nova" : "auditor";
          let turn: Turn;
          try {
            turn = await post<Turn>("/api/relic/debate", { side, case: theCase, turns: get().debate.turns, rounds });
          } catch {
            // The route answers with a plain statement when a model does not; if even that fails, stop here.
            if (run === debateRun) set((state) => ({ debate: { ...state.debate, status: state.debate.turns.length >= 2 ? "ready" : "none" } }));
            return;
          }
          if (run !== debateRun) return;
          set((state) => ({ debate: { ...state.debate, turns: [...state.debate.turns, turn] } }));
        }
        set((state) => ({ debate: { ...state.debate, status: "ready" } }));
      },

      ruleDebate: (side) =>
        set((state) => {
          const { debate } = state;
          if (!debate.theCase || debate.verdict) return {};
          const rounds = Math.min(ROUNDS, Math.floor(debate.turns.length / 2));
          // Every round is ruled on and they are level: this is the shopper choosing between the two outright.
          if (debate.status === "ready" && debate.rulings.length >= rounds) {
            return { debate: { ...debate, verdict: verdictOf(debate.theCase, debate.turns, debate.rulings, side) } };
          }
          const rulings = [...debate.rulings, side];
          const done = rulings.length >= rounds && debate.status === "ready";
          // An even split is not settled for them: they are asked.
          return {
            debate: {
              ...debate,
              rulings,
              verdict: done && !evenSplit(rulings) ? verdictOf(debate.theCase, debate.turns, rulings) : null,
            },
          };
        }),

      forget: (savedOffersToo) =>
        set((state) => ({
          debate: noDebate,
          discovered: false,
          fragmentParked: false,
          relics: [],
          xp: 0,
          credits: 0,
          expeditionsCompleted: 0,
          expedition: null,
          progress: noProgress,
          signals: [],
          earned: [],
          offers: savedOffersToo ? [] : state.offers,
        })),
      toggleMuted: () => set((state) => ({ muted: !state.muted })),
      toggleVoice: () => set((state) => ({ voice: !state.voice })),
      toggleReducedMotion: () => set((state) => ({ reducedMotion: !state.reducedMotion })),
    }),
    {
      name: "relic-hunters",
      partialize: (state) => ({
        discovered: state.discovered,
        taste: state.taste,
        relics: state.relics,
        offers: state.offers,
        xp: state.xp,
        credits: state.credits,
        expeditionsCompleted: state.expeditionsCompleted,
        muted: state.muted,
        voice: state.voice,
        reducedMotion: state.reducedMotion,
      }),
      // Read after the page has hydrated, so the server and client agree.
      skipHydration: true,
    },
  ),
);
