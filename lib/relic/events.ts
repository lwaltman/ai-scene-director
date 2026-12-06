// The typed event bus between the Phaser game and the React interface.
// Phaser emits what happened in the world; React emits commands the world
// should carry out. Frame-by-frame movement never goes through here.

import type { CommerceFailure } from "@/lib/relic/commerce-types";
import type { Speaker } from "@/lib/reality/narrative";
import type { RoomId } from "@/lib/relic/types";

export type GameEvent =
  | { type: "GAME_READY" }
  | { type: "EXPEDITION_STARTED"; title: string }
  | { type: "ROOM_ENTERED"; room: RoomId }
  | { type: "PLAYER_INTERACTED"; object: string; kind: string }
  | { type: "PLAYER_DASHED" }
  | { type: "PLAYER_ATTACKED"; hit: boolean }
  | { type: "PLAYER_DAMAGED"; health: number }
  | { type: "PLAYER_HEALED"; health: number }
  | { type: "PLAYER_DEFEATED" }
  | { type: "ENEMY_DESTROYED"; kind: "drone" | "sentinel" }
  | { type: "GUARDIAN_ENGAGED" }
  | { type: "GUARDIAN_TELEGRAPH" }
  | { type: "GUARDIAN_SLAM" }
  | { type: "GUARDIAN_DEFEATED" }
  | { type: "RELIC_VISION_USED"; found: number }
  | { type: "NOVA_ABILITY_USED"; target: string | null }
  | { type: "ENERGY_NODE_ACTIVATED"; node: string; byNova: boolean }
  | { type: "PUZZLE_COMPLETED" }
  | { type: "DOOR_UNLOCKED"; door: string }
  | { type: "DOOR_LOCKED"; door: string }
  | { type: "SECRET_FOUND"; id: string }
  | { type: "HAZARD_HIT" }
  | { type: "PORTAL_ENTERED"; to: RoomId }
  | { type: "RELIC_DISCOVERED" }
  | { type: "RELIC_RECOVERED"; relic: string }
  | { type: "MCP_REQUEST_STARTED"; merchant: string }
  | { type: "MCP_REQUEST_COMPLETED"; merchant: string; offers: number }
  | { type: "MCP_REQUEST_FAILED"; merchant: string; failure: CommerceFailure }
  | { type: "MERCHANT_OFFER_DISCOVERED"; merchant: string }
  | { type: "MERCHANT_OFFER_SAVED"; merchant: string }
  | { type: "REWARD_GRANTED"; xp: number; credits: number; reason: string }
  | { type: "EXPEDITION_COMPLETED"; title: string }
  | { type: "HUNTER_ARRIVED" }
  | { type: "NOVA_ASSEMBLING" }
  | { type: "NOVA_MATERIALIZED" }
  | { type: "SECURITY_SHOT" }
  /** In the escape: a pursuer is about to attack, or is wrecked. */
  | { type: "ESCAPE_RIDERS" }
  | { type: "ESCAPE_RIDER_DOWN"; kind: "rider" | "mote" | "graft" | "bloom" | "juggernaut" }
  /** A shot landed on something armoured, and something landed on the road. */
  | { type: "ESCAPE_ARMOUR" }
  | { type: "ESCAPE_SPORES" }
  /** Loose treasure picked up from a wreck. */
  | { type: "ESCAPE_LOOT" }
  | { type: "HOVERCRAFT_BOARDED" }
  /** The escape, as the player drives it. */
  | { type: "ESCAPE_SECTION"; index: number }
  | { type: "ESCAPE_LINE"; who: Speaker; text: string }
  /** A quiet stretch: a moment for a word about the shopping, if there is one. */
  | { type: "ESCAPE_QUIET" }
  | { type: "ESCAPE_BOOSTED" }
  /** The hovercraft's rear cannon. */
  | { type: "ESCAPE_FIRED" }
  | { type: "ESCAPE_HIT"; integrity: number }
  | { type: "ESCAPE_RESTARTED"; index: number }
  | { type: "ESCAPE_BARRIER" }
  | { type: "ESCAPE_FINISHED" }
  | { type: "KEEPER_ARRIVED" }
  /**
   * Where NOVA and the Auditor are standing on the page during the tribunal,
   * in pixels from the top left of the game: the top of each (for what they
   * say) and their feet (for their names).
   */
  | { type: "COURT_LAYOUT"; nova: { x: number; top: number; feet: number }; auditor: { x: number; top: number; feet: number } }
  /** Treasure in the escape: three cards come up, one is picked, the last round ends. */
  | { type: "ATTUNE_ROUND"; index: number }
  | { type: "ATTUNE_CHOSEN"; index: number }
  | { type: "ATTUNE_DONE" }
  /** The Axioms truth graph has answered, with rules or with an honest no. */
  | { type: "TRUTH_CONSULTED"; ok: boolean };

/** Things the interface asks the world to do. */
export type GameCommand =
  | { type: "RESTART_ROOM" }
  | { type: "RETURN_TO_GUILD" }
  /**
   * Bring the hunter and NOVA into the room. In full, it is the first
   * arrival: the hunter appears, then NOVA's body assembles around a light.
   */
  | { type: "ARRIVE"; full: boolean }
  /** Beats of the first arrival, asked for by the story. */
  | { type: "POWER_HOVERCRAFT" }
  | { type: "SECURITY_SCAN" }
  | { type: "AMBUSH" }
  | { type: "START_ESCAPE" }
  | { type: "KEEPER_APPROACH" }
  /** The Auditor projects itself into the plaza, and withdraws. */
  | { type: "AUDITOR_APPEAR" }
  | { type: "AUDITOR_LEAVE"; conceded: boolean }
  /** Who is speaking in the tribunal, so they can be seen to. Null when neither is. */
  /** `weight` is how solid the evidence behind the statement is, 1 to 3: it is how hard the attack lands. */
  | { type: "COURT_SPEAK"; side: "nova" | "auditor" | null; weight?: number }
  /** Everyone is taken to the hall of judgement. */
  | { type: "GO_TO_COURT" }
  /** Leave whatever is happening and stand in the plaza beside the parked hovercraft. */
  | { type: "GO_TO_PLAZA"; parked: boolean }
  | { type: "DEBUG_DEFEAT_ENEMIES" }
  | { type: "DEBUG_GOTO"; room: RoomId };

type Listener<T> = (event: T) => void;
const eventListeners = new Set<Listener<GameEvent>>();
const commandListeners = new Set<Listener<GameCommand>>();

export function emit(event: GameEvent) {
  for (const listener of [...eventListeners]) listener(event);
}

export function onGameEvent(listener: Listener<GameEvent>) {
  eventListeners.add(listener);
  return () => void eventListeners.delete(listener);
}

export function command(order: GameCommand) {
  for (const listener of [...commandListeners]) listener(order);
}

export function onCommand(listener: Listener<GameCommand>) {
  commandListeners.add(listener);
  return () => void commandListeners.delete(listener);
}
