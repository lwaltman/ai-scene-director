"use client";

// Browser state for the Boulevard. The HUD, hotspots, cards and bag all read
// from here, so adding to the bag re-renders only what shows the bag, not
// the stage holding the live video.

import { create } from "zustand";

import type {
  Branch,
  CategoryId,
  CommerceSource,
  CompanionMood,
  ConciergeTurn,
  Product,
  RevealedOffer,
  SceneId,
  SnowLevel,
} from "@/lib/boulevard/types";

/** gate: asking for the intent. arriving: personalising. world: shopping. */
export type Phase = "gate" | "arriving" | "world";

type BoulevardState = {
  phase: Phase;
  intent: string;
  recipient: string;
  interests: string[];
  budget: number | null;
  relevance: Record<CategoryId, number> | null;
  picks: string[];
  products: Product[];
  source: CommerceSource;
  scene: SceneId;
  visited: SceneId[];
  bag: string[];
  /** Promo codes the shopper has revealed, by offer id. */
  revealed: Record<string, RevealedOffer>;
  activeProduct: string | null;
  bagOpen: boolean;
  narration: string;
  branch: Branch | null;
  snow: SnowLevel;
  /** A lasting weather or light sentence for Orbis, or "". */
  atmosphere: string;
  /** Bumped when the bag gains savings, to trigger the sparkle burst. */
  sparkle: number;
  /** The companion's reaction to the latest concierge turn; "turn" counts turns. */
  reaction: { mood: CompanionMood | null; turn: number };

  setPhase: (phase: Phase) => void;
  setIntent: (intent: string) => void;
  setCatalogue: (products: Product[], source: CommerceSource) => void;
  applyTurn: (turn: ConciergeTurn) => void;
  setScene: (scene: SceneId) => void;
  openProduct: (id: string | null) => void;
  setBagOpen: (open: boolean) => void;
  addToBag: (id: string) => void;
  removeFromBag: (id: string) => void;
  setRevealed: (offerId: string, revealed: RevealedOffer) => void;
  setNarration: (narration: string) => void;
  setBranch: (branch: Branch | null) => void;
  reset: () => void;
};

const initial = {
  phase: "gate" as Phase,
  intent: "",
  recipient: "",
  interests: [] as string[],
  budget: null as number | null,
  relevance: null as Record<CategoryId, number> | null,
  picks: [] as string[],
  scene: "boulevard" as SceneId,
  visited: ["boulevard"] as SceneId[],
  bag: [] as string[],
  revealed: {} as Record<string, RevealedOffer>,
  activeProduct: null as string | null,
  bagOpen: false,
  narration: "",
  branch: null as Branch | null,
  snow: "steady" as SnowLevel,
  atmosphere: "",
  sparkle: 0,
  reaction: { mood: null as CompanionMood | null, turn: 0 },
};

export const useBoulevard = create<BoulevardState>((set) => ({
  ...initial,
  products: [],
  source: "sample",

  setPhase: (phase) => set({ phase }),
  setIntent: (intent) => set({ intent }),
  setCatalogue: (products, source) => set({ products, source }),
  applyTurn: (turn) =>
    set((state) => ({
      narration: turn.narration || state.narration,
      recipient: turn.recipient || state.recipient,
      interests: turn.interests.length ? turn.interests : state.interests,
      // A follow-up that names no budget keeps the one already set.
      budget: turn.budget ?? state.budget,
      relevance: turn.relevance ?? state.relevance,
      picks: turn.picks.length ? turn.picks : state.picks,
      branch: turn.branch ?? state.branch,
      snow: turn.snow ?? state.snow,
      atmosphere: turn.atmosphere || state.atmosphere,
      reaction: { mood: turn.mood ?? null, turn: state.reaction.turn + 1 },
    })),
  setScene: (scene) =>
    set((state) => ({
      scene,
      activeProduct: null,
      bagOpen: false,
      visited: state.visited.includes(scene) ? state.visited : [...state.visited, scene],
      // An invitation to the scene just entered has been taken up.
      branch: state.branch?.scene === scene ? null : state.branch,
    })),
  openProduct: (id) => set({ activeProduct: id, bagOpen: false }),
  setBagOpen: (bagOpen) => set({ bagOpen, activeProduct: null }),
  addToBag: (id) =>
    set((state) =>
      state.bag.includes(id)
        ? state
        : { bag: [...state.bag, id], sparkle: state.sparkle + 1 },
    ),
  removeFromBag: (id) =>
    set((state) => ({ bag: state.bag.filter((item) => item !== id) })),
  setRevealed: (offerId, revealed) =>
    set((state) => ({ revealed: { ...state.revealed, [offerId]: revealed } })),
  setNarration: (narration) => set({ narration }),
  setBranch: (branch) => set({ branch }),
  reset: () => set({ ...initial }),
}));
