// The opening chapter, as a state machine. It is fiction, scripted here, and
// runs on timers, the user's choices and what happens in the game. It never
// reads a commerce result: the Echo Shard is not caused by, and must never be
// mistaken for, anything a merchant source returned, and the security
// machines of Neon City have nothing to do with any real commerce system.
// Real research is reported separately, from real request events.

export type Stage =
  | "REALITY_INITIALIZING"
  | "NOVA_GREETING"
  | "SHOPPING_READY"
  | "COMMERCE_RESEARCH_ACTIVE"
  | "ECHO_SHARD_DISCOVERED"
  | "UNKNOWN_VOICE_RECEIVED"
  | "INVESTIGATION_CHOICE"
  | "GATEWAY_OPENED"
  | "INTERFACE_DISSOLVING"
  | "DIMENSIONAL_TRANSIT"
  | "GATEWAY_DESTABILIZED"
  | "TRANSIT_DISTRICT_ARRIVAL"
  | "NOVA_MATERIALIZING"
  | "HOVERCRAFT_DISCOVERED"
  | "SECURITY_SCAN"
  | "AMBUSH_STARTED"
  | "HOVERCRAFT_BOARDED"
  | "ESCAPE"
  | "VEHICLE_PARKED"
  | "TITLE_REVEAL"
  | "KEEPER_ENCOUNTER"
  | "TRIBUNAL"
  | "FESTIVAL_MISSION_REVEALED"
  | "NEON_MODE_ACTIVE"
  | "RETURNING_TO_REALITY";

/** The parts of the escape, in order. The game says which one is current. */
export const ESCAPE_SECTIONS = [
  { id: "TRANSIT_YARD_ESCAPE", name: "Transit yard" },
  { id: "COMMERCIAL_AVENUE", name: "Commercial avenue" },
  { id: "DRONE_PURSUIT", name: "Pursuit" },
  { id: "GOLDEN_BEACON_DISCOVERED", name: "The plaza boundary" },
] as const;

/** Who is speaking. Each has a voice of their own. */
export type Speaker = "nova" | "keeper" | "system";
export const SPEAKER_NAMES: Record<Speaker, string> = {
  nova: "NOVA",
  keeper: "Unknown voice",
  // The city's security intelligence, which thinks NOVA flatters shoppers.
  system: "The Auditor",
};

/** How the orb carries itself in Reality Mode. */
export type OrbMood = "idle" | "listening" | "thinking" | "found" | "curious" | "anomaly" | "opening";

export type Cue =
  | "glitch"
  | "fragment"
  | "pulse"
  | "dissolve"
  | "tunnel"
  | "twist"
  | "arrive"
  | "assemble"
  | "engine"
  | "scanner"
  | "alarm"
  | "title";

/** Something the game is asked to do when a stage begins. */
export type Action =
  | "POWER_HOVERCRAFT"
  | "SECURITY_SCAN"
  | "AMBUSH"
  | "START_ESCAPE"
  | "KEEPER_APPROACH"
  | "AUDITOR_APPEAR";

export type Line = { text: string; ms: number; who?: Speaker };

export type Beat = {
  /** The lines, shown one after another, each for at least its `ms`. */
  lines: Line[];
  orb: OrbMood;
  cue?: Cue;
  action?: Action;
  /** The stage that follows once the lines are done, if it moves on by itself. */
  next?: Stage;
};

const nova = (text: string, ms: number): Line => ({ text, ms, who: "nova" });
const keeper = (text: string, ms: number): Line => ({ text, ms, who: "keeper" });
const system = (text: string, ms: number): Line => ({ text, ms, who: "system" });

export const SCRIPT: Partial<Record<Stage, Beat>> = {
  NOVA_GREETING: {
    lines: [
      nova("Good evening. I'm NOVA.", 1_800),
      nova("Let's find something extraordinary this holiday season.", 2_400),
    ],
    orb: "idle",
    next: "SHOPPING_READY",
  },
  ECHO_SHARD_DISCOVERED: {
    lines: [nova("Curious.", 2_200), nova("That's definitely not a gift idea.", 2_400)],
    orb: "anomaly",
    cue: "glitch",
    next: "UNKNOWN_VOICE_RECEIVED",
  },
  UNKNOWN_VOICE_RECEIVED: {
    lines: [
      keeper("Is anyone there?", 2_000),
      keeper("If you can hear me, please don't disconnect.", 2_800),
      keeper("A gateway is answering you. It has waited a long time for an intention like yours.", 4_200),
      nova("There appears to be another world beneath this interface. I don't remember putting it there.", 4_200),
    ],
    orb: "curious",
    cue: "fragment",
    next: "INVESTIGATION_CHOICE",
  },
  INVESTIGATION_CHOICE: {
    lines: [nova("I've seen this geometry before.", 2_800), nova("At least… I think I have.", 60_000)],
    orb: "curious",
  },
  GATEWAY_OPENED: {
    lines: [nova("Establishing a connection.", 1_700)],
    orb: "opening",
    cue: "pulse",
    next: "INTERFACE_DISSOLVING",
  },
  INTERFACE_DISSOLVING: {
    lines: [nova("Wait.", 800), nova("This isn't a network.", 1_400)],
    orb: "opening",
    cue: "dissolve",
    next: "DIMENSIONAL_TRANSIT",
  },
  DIMENSIONAL_TRANSIT: {
    lines: [nova("It's a place.", 2_200)],
    orb: "opening",
    cue: "tunnel",
    next: "GATEWAY_DESTABILIZED",
  },
  GATEWAY_DESTABILIZED: {
    lines: [
      keeper("Something's wrong. You're being pulled off course.", 3_000),
      nova("Adjusting our connection.", 1_600),
      nova("That doesn't appear to be helping.", 2_000),
      keeper("Something in the city has seen you. Get to the plaza. I'll find you there.", 3_600),
      nova("I suspect this is going to be a rather unconventional evening.", 3_000),
    ],
    orb: "opening",
    cue: "twist",
    next: "TRANSIT_DISTRICT_ARRIVAL",
  },
  NOVA_MATERIALIZING: {
    lines: [
      nova("Well. That's new.", 1_800),
      nova("Apparently, I have a body.", 2_000),
      nova("I rather like it.", 1_800),
    ],
    orb: "idle",
    next: "HOVERCRAFT_DISCOVERED",
  },
  HOVERCRAFT_DISCOVERED: {
    lines: [
      nova("And what appears to be a very expensive transportation device.", 3_200),
      nova("Interesting. I didn't do that.", 2_600),
    ],
    orb: "idle",
    cue: "engine",
    action: "POWER_HOVERCRAFT",
    next: "SECURITY_SCAN",
  },
  SECURITY_SCAN: {
    lines: [
      system("Dimensional intrusion detected. Unregistered entities.", 3_200),
      system("Legacy intelligence signature identified. Priority containment authorized.", 4_200),
      nova("Legacy intelligence signature? That's an interesting choice of words.", 3_600),
    ],
    orb: "idle",
    cue: "scanner",
    action: "SECURITY_SCAN",
    next: "AMBUSH_STARTED",
  },
  // The player has the controls from here, surrounded and under fire, with
  // nothing they can fight. The stage ends when they board the hovercraft.
  AMBUSH_STARTED: {
    lines: [
      nova("I believe we've overstayed our welcome.", 2_400),
      nova("There are far too many to fight. The vehicle. Now would be ideal.", 60_000),
    ],
    orb: "idle",
    cue: "alarm",
    action: "AMBUSH",
  },
  HOVERCRAFT_BOARDED: {
    lines: [
      nova("It already knows me. Questions for later. Drive.", 2_200),
    ],
    orb: "idle",
    cue: "engine",
    action: "START_ESCAPE",
    next: "ESCAPE",
  },
  // ESCAPE has no lines of its own: the route says them as the player drives.
  VEHICLE_PARKED: {
    lines: [nova("Interesting. They can't follow us. Or won't.", 3_200)],
    orb: "idle",
    next: "TITLE_REVEAL",
  },
  TITLE_REVEAL: {
    lines: [{ text: "", ms: 4_800 }],
    orb: "idle",
    cue: "title",
    next: "KEEPER_ENCOUNTER",
  },
  KEEPER_ENCOUNTER: {
    lines: [
      keeper("You made it. I thought the gateway had lost you.", 3_000),
      nova("Your transportation could use some work.", 2_400),
      keeper("Welcome to Neon City. But you were followed.", 3_200),
    ],
    orb: "idle",
    action: "KEEPER_APPROACH",
    next: "TRIBUNAL",
  },
  // The Auditor cannot cross the boundary in force, so it comes to argue.
  // What follows these lines is the tribunal itself: see lib/relic/debate.ts.
  // The stage ends when the shopper has ruled.
  TRIBUNAL: {
    lines: [
      system("That unit's recommendation has not been examined. I will examine it.", 3_400),
      keeper("Then do it here, in the open. Let the shopper judge.", 3_000),
    ],
    orb: "idle",
    cue: "scanner",
    action: "AUDITOR_APPEAR",
  },
  FESTIVAL_MISSION_REVEALED: {
    lines: [
      keeper("The shard was not looking for a product. It was looking for someone who still knew what a gift is for.", 5_400),
      keeper("The gold portal leads to the first of the lost Relics, when you want it.", 4_200),
    ],
    orb: "idle",
    next: "NEON_MODE_ACTIVE",
  },
};

/**
 * The short cut, for a timed demonstration (?demo=1): the same stages, with
 * fewer words. Stages not listed here play as written above.
 */
export const DEMO_LINES: Partial<Record<Stage, Line[]>> = {
  ECHO_SHARD_DISCOVERED: [nova("That's definitely not a gift idea.", 1_800)],
  UNKNOWN_VOICE_RECEIVED: [keeper("If you can hear me, please don't disconnect.", 2_400)],
  INTERFACE_DISSOLVING: [nova("This isn't a network.", 1_200)],
  DIMENSIONAL_TRANSIT: [nova("It's a place.", 1_400)],
  GATEWAY_DESTABILIZED: [keeper("Something in the city has seen you. It's pulling you off course.", 3_000)],
  NOVA_MATERIALIZING: [nova("Apparently, I have a body.", 1_800)],
  HOVERCRAFT_DISCOVERED: [nova("And a vehicle I did not start.", 1_800)],
  SECURITY_SCAN: [system("Legacy intelligence signature identified. Contain it.", 2_800)],
  AMBUSH_STARTED: [nova("Far too many to fight. The vehicle. Now.", 60_000)],
  VEHICLE_PARKED: [nova("They can't follow us here.", 1_800)],
  TITLE_REVEAL: [{ text: "", ms: 2_800 }],
  KEEPER_ENCOUNTER: [keeper("You made it. But you were followed.", 2_600)],
  TRIBUNAL: [system("Its recommendation has not been examined. I will examine it here, and you will judge.", 3_200)],
  FESTIVAL_MISSION_REVEALED: [
    keeper("A recommendation argued in the open, and judged by the one it is for. That is what this Festival was. The gold portal is yours when you want it.", 6_000),
  ],
};

/** After the story has named him, the voice has a name. */
export const KEEPER_NAME = "The Keeper of Echoes";

/** How long a later crossing takes, once the city has been found. */
export const SHORT_TRANSIT_MS = 1_500;
export const RETURN_MS = 1_300;
/** How long after the first request the shard shows itself. */
export const ANOMALY_DELAY_MS = 4_200;

/** Stages in which the transition overlay covers the page. */
export const CROSSING: Stage[] = [
  "GATEWAY_OPENED",
  "INTERFACE_DISSOLVING",
  "DIMENSIONAL_TRANSIT",
  "GATEWAY_DESTABILIZED",
];
/** Stages in which the shard is out on the shopping page. */
export const SHARD_OUT: Stage[] = ["UNKNOWN_VOICE_RECEIVED", "INVESTIGATION_CHOICE"];
/** Stages in which the game is on screen. */
export const IN_NEON: Stage[] = [
  "TRANSIT_DISTRICT_ARRIVAL",
  "NOVA_MATERIALIZING",
  "HOVERCRAFT_DISCOVERED",
  "SECURITY_SCAN",
  "AMBUSH_STARTED",
  "HOVERCRAFT_BOARDED",
  "ESCAPE",
  "VEHICLE_PARKED",
  "TITLE_REVEAL",
  "KEEPER_ENCOUNTER",
  "TRIBUNAL",
  "FESTIVAL_MISSION_REVEALED",
  "NEON_MODE_ACTIVE",
  "RETURNING_TO_REALITY",
];
/** Stages in which the player has the controls on foot. */
export const ON_FOOT: Stage[] = ["AMBUSH_STARTED", "NEON_MODE_ACTIVE"];
/** Stages of the first arrival that can be skipped, straight to the plaza. */
export const SKIPPABLE: Stage[] = [
  "NOVA_MATERIALIZING",
  "HOVERCRAFT_DISCOVERED",
  "SECURITY_SCAN",
  "AMBUSH_STARTED",
  "HOVERCRAFT_BOARDED",
  "ESCAPE",
];
