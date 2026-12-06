// Shared types for Neon Protocol: Relic Hunters.

import type { CommerceMode, MissionMerchant, Offer, Merchant, Signal } from "@/lib/relic/commerce-types";

export type { CommerceMode, Merchant, MissionMerchant, Offer, Signal };

export type RoomId = "transit" | "plaza" | "tribunal" | "guild" | "lab-a" | "lab-b" | "arena";

/** What NOVA is doing, which picks her picture and how she moves. */
export type NovaMood = "idle" | "scanning" | "beam" | "alarmed" | "celebrating" | "skeptical";

export type Rarity = "Common" | "Uncommon" | "Rare" | "Epic" | "Legendary";

/** A fictional artifact. Its rarity says nothing about any merchant offer. */
export type RelicDef = {
  id: string;
  name: string;
  rarity: Rarity;
  description: string;
  sprite: string;
};

export type CollectedRelic = {
  id: string;
  expeditionTitle: string;
  collectedAt: string;
};

/** Someone the player is buying for, and what NOVA is doing about it. */
export type GiftRecipient = {
  id: string;
  /** As the player named them: "your girlfriend", "your parents". */
  name: string;
  interests: string[];
  /** Their share of the total budget in dollars, or null when no total was given. */
  share: number | null;
  /** Ids of the merchants NOVA looks into for this person. */
  merchants: string[];
};

/** A holiday shopping plan: who is being bought for, within what budget. */
export type GiftPlan = {
  /** Dollars for everyone together, or null when none was given. */
  total: number | null;
  recipients: GiftRecipient[];
};

/** An adventure, as the Game Master wrote it around a playable template. */
export type Expedition = {
  id: string;
  /** The playable template. Only this one exists so far. */
  template: "forgotten-laboratory";
  request: string;
  title: string;
  storyline: string;
  /** What the player is really shopping for, or "" for a pure adventure. */
  shoppingGoal: string;
  /** Dollars, or null when none was given. */
  budget: number | null;
  /** The merchants NOVA looks into while the expedition runs. May be empty. */
  merchants: MissionMerchant[];
  /** Who the shopping is for, when the request named people. */
  plan: GiftPlan | null;
  /** What NOVA says as the expedition is accepted. */
  briefing: string;
  relic: string;
  startedAt: string;
  engine: "claude" | "keywords";
  mode: CommerceMode;
};

/** A real (or, in demo mode, simulated and labelled) offer the player kept. */
export type SavedOffer = {
  id: string;
  offer: Offer;
  merchant: Merchant;
  expeditionTitle: string;
  savedAt: string;
  fetchedAt: string;
  source: CommerceMode;
};

export const RELICS: Record<string, RelicDef> = {
  "sonic-core": {
    id: "sonic-core",
    name: "Sonic Core",
    rarity: "Rare",
    description:
      "The heart of a resonance engine, still humming a note nobody has heard for a hundred and seventy years.",
    sprite: "relic-sonic-core",
  },
  "quantum-compass": {
    id: "quantum-compass",
    name: "Quantum Compass",
    rarity: "Uncommon",
    description: "It points at wherever you were about to decide to go.",
    sprite: "relic-quantum-compass",
  },
};

export const RANKS = [
  { at: 0, name: "Apprentice Hunter" },
  { at: 300, name: "Rift Scout" },
  { at: 800, name: "Relic Seeker" },
  { at: 1_600, name: "Rift Guardian" },
  { at: 3_000, name: "Master Relic Hunter" },
] as const;

export function rankFor(xp: number) {
  let index = 0;
  for (let step = 0; step < RANKS.length; step += 1) if (xp >= RANKS[step].at) index = step;
  const next = RANKS[index + 1] ?? null;
  return {
    name: RANKS[index].name,
    next: next?.name ?? null,
    progress: next ? (xp - RANKS[index].at) / (next.at - RANKS[index].at) : 1,
    toNext: next ? next.at - xp : 0,
  };
}

/** What an expedition pays out in the game. None of it is real money. */
export const REWARDS = {
  relicXp: 250,
  relicCredits: 120,
  guardianXp: 80,
  droneXp: 25,
  puzzleXp: 60,
  shardXp: 40,
  shardCredits: 30,
  offerXp: 20,
  attuneXp: 60,
  /** Credits for a pursuer wrecked in the escape, and for a treasure caught. */
  wreckCredits: 5,
  treasureCredits: 15,
} as const;
