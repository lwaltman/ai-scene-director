// The rooms, as data. Each room is one painting (public/relic/rooms) plus
// everything the game needs to know about it: where the floor is, what
// stands on it, and what can be used. Coordinates are pixels of the
// painting. They were placed by eye with ?debug=rooms, which draws all of
// this over the painting and prints the point under each click; a
// regenerated painting needs them placed again.

import type { RoomId } from "@/lib/relic/types";

import { type Point, type Polygon, type Rect, ellipsePolygon } from "./geometry";

/** A free-standing sprite the player can walk in front of and behind. */
export type PropDef = {
  sprite: string;
  x: number;
  /** Where it touches the floor. */
  y: number;
  /** Drawn height, in room pixels. */
  h: number;
  /** Half-width and half-depth of the floor it blocks. Leave out for none. */
  block?: { rx: number; ry: number };
};

export type ObjectKind =
  | "portal"
  | "door"
  | "node"
  | "board"
  | "vault"
  | "npc"
  | "pedestal"
  | "shard"
  | "hovercraft";

export type ObjectDef = {
  id: string;
  kind: ObjectKind;
  x: number;
  y: number;
  /** How near the player must be to use it. */
  radius?: number;
  label: string;
  to?: { room: RoomId; entry: string };
  sprite?: string;
  h?: number;
  block?: { rx: number; ry: number };
  /** A node the player cannot reach: NOVA activates it. */
  remote?: boolean;
  /** Shown only after Relic Vision has passed over it. */
  hidden?: boolean;
  /** A door that stays shut until the power is restored. */
  needsPower?: boolean;
  /** What an NPC says, one line per interaction. */
  lines?: string[];
  /** Where its light is drawn when that is not where the player stands. */
  glowAt?: Point;
  glowScale?: number;
  /** The colour of a portal's light. Cyan when left out. */
  glowColour?: number;
  /** A door that is part of the painting and needs no light bar drawn. */
  painted?: boolean;
};

export type EnemyDef =
  | { kind: "drone"; x: number; y: number; patrol: Point[] }
  | { kind: "sentinel"; x: number; y: number };

/** A strip of steam vents that fires on a cycle. */
export type HazardDef = { x: number; y: number; w: number; h: number; onMs: number; offMs: number };

export type RoomDef = {
  id: RoomId;
  name: string;
  image: string;
  /** The outline of the floor the player can stand on. */
  walk: Polygon;
  /** Invisible blocked areas, such as the ground behind a fence. */
  blocks: Rect[];
  /** Energy fences, drawn as glowing lines between posts. */
  fences: [Point, Point][];
  /** How dark the room is, 0 to 1, before and after the power is restored. */
  dark: number;
  darkPowered?: number;
  entries: Record<string, Point>;
  props: PropDef[];
  objects: ObjectDef[];
  enemies: EnemyDef[];
  hazards: HazardDef[];
  /** Snow falls here. */
  snow?: boolean;
  /** Rain falls here. */
  rain?: boolean;
};

export const ROOMS: Record<RoomId, RoomDef> = {
  // Where the gateway drops the player by mistake: a deserted transport
  // platform, a parked hovercraft, and security machines on their way.
  transit: {
    id: "transit",
    name: "The Forgotten Transit District",
    image: "/relic/rooms/transit.jpg",
    walk: [150, 394, 470, 346, 900, 396, 1310, 466, 1310, 746, 790, 746],
    blocks: [],
    fences: [],
    dark: 0.3,
    rain: true,
    entries: { start: { x: 690, y: 600 } },
    props: [],
    objects: [
      {
        id: "hovercraft",
        kind: "hovercraft",
        x: 900,
        y: 566,
        radius: 150,
        label: "Board the hovercraft",
        sprite: "hovercraft",
        h: 150,
        block: { rx: 96, ry: 24 },
      },
    ],
    enemies: [],
    hazards: [],
  },
  // The protected plaza of the Forgotten Festival, where the escape ends and
  // later visits begin. The painting is seen corner-on, so its floor is a diamond.
  plaza: {
    id: "plaza",
    name: "The Forgotten Festival",
    image: "/relic/rooms/plaza.jpg",
    walk: [
      205, 500, 392, 432, 470, 404, 640, 352, 742, 398, 760, 446, 890, 486, 975, 452, 1170, 522,
      650, 748,
    ],
    blocks: [],
    fences: [],
    dark: 0.08,
    snow: true,
    entries: {
      start: { x: 620, y: 560 },
      portal: { x: 840, y: 520 },
      door: { x: 470, y: 450 },
      // Beside the hovercraft, after the escape.
      parked: { x: 860, y: 640 },
    },
    // The festival beacon, dormant, where the two walls meet.
    props: [{ sprite: "beacon", x: 640, y: 356, h: 310 }],
    objects: [
      {
        id: "rift",
        kind: "portal",
        x: 866,
        y: 486,
        radius: 90,
        label: "Enter the rift",
        to: { room: "lab-a", entry: "south" },
        glowAt: { x: 890, y: 292 },
        glowScale: 0.8,
        // The gold of relics: this is the portal that answers the player.
        glowColour: 0xffc060,
      },
      {
        id: "guild-door",
        kind: "door",
        x: 430,
        y: 420,
        radius: 76,
        label: "Enter the Guild hall",
        to: { room: "guild", entry: "start" },
        painted: true,
      },
      {
        id: "hovercraft",
        kind: "hovercraft",
        x: 1000,
        y: 590,
        radius: 130,
        label: "Look at the hovercraft",
        sprite: "hovercraft",
        h: 150,
        block: { rx: 96, ry: 24 },
      },
      {
        id: "keeper",
        kind: "npc",
        x: 560,
        y: 480,
        radius: 100,
        label: "Talk to the Keeper",
        sprite: "keeper",
        h: 150,
        block: { rx: 26, ry: 14 },
        lines: [
          "The beacon has been dark since the Fracture. Every Relic you bring home wakes a little more of it.",
          "The gold portal leads to the first of them. The old laboratories are not safe, but your companion seems resourceful.",
          "That intelligence unit of yours. I knew something very like it, once. Another time, perhaps.",
        ],
      },
    ],
    enemies: [],
    hazards: [],
  },
  guild: {
    id: "guild",
    name: "Relic Hunters Guild",
    image: "/relic/rooms/guild.jpg",
    walk: [
      450, 388, 650, 388, 680, 402, 950, 402, 1050, 402, 1066, 486, 1190, 506, 1240, 620, 1326,
      762, 24, 762, 150, 600, 270, 484, 440, 472,
    ],
    blocks: [],
    fences: [],
    dark: 0.16,
    entries: { start: { x: 700, y: 660 }, portal: { x: 810, y: 450 } },
    props: [],
    objects: [
      {
        id: "rift",
        kind: "portal",
        x: 810,
        y: 404,
        radius: 96,
        label: "Enter the rift",
        to: { room: "lab-a", entry: "south" },
        glowAt: { x: 810, y: 204 },
        glowScale: 0.86,
      },
      {
        id: "guild-exit",
        kind: "door",
        x: 700,
        y: 716,
        radius: 74,
        label: "Leave for the plaza",
        to: { room: "plaza", entry: "door" },
      },
      {
        id: "board",
        kind: "board",
        x: 380,
        y: 590,
        radius: 120,
        label: "Expedition board",
        sprite: "board",
        h: 190,
        block: { rx: 70, ry: 22 },
      },
      { id: "vault", kind: "vault", x: 1010, y: 412, radius: 84, label: "Open the Relic Vault" },
      {
        id: "guildmaster",
        kind: "npc",
        x: 1040,
        y: 590,
        radius: 100,
        label: "Talk to the Guildmaster",
        sprite: "guildmaster",
        h: 128,
        block: { rx: 26, ry: 14 },
        lines: [
          "New blood. Good. The rifts have been opening faster than we can map them.",
          "Use the board if you want a say in where you go. Or walk into the gate; NOVA will sort it out.",
          "Whatever you bring back goes in the Vault. The relics are the Guild's. What NOVA finds for your wallet is yours.",
        ],
      },
    ],
    enemies: [],
    hazards: [],
  },
  "lab-a": {
    id: "lab-a",
    name: "The Forgotten Laboratory",
    image: "/relic/rooms/lab-a.jpg",
    walk: [
      350, 366, 500, 314, 800, 314, 830, 322, 935, 322, 960, 346, 1140, 416, 1190, 482, 1150, 600,
      1040, 700, 1000, 762, 500, 762, 400, 700, 280, 600, 262, 440,
    ],
    blocks: [],
    fences: [],
    dark: 0.5,
    darkPowered: 0.24,
    entries: { south: { x: 720, y: 670 }, north: { x: 882, y: 384 } },
    props: [{ sprite: "pillar", x: 600, y: 560, h: 220, block: { rx: 32, ry: 15 } }],
    objects: [
      {
        id: "rift-back",
        kind: "portal",
        x: 720,
        y: 750,
        radius: 56,
        label: "Return to the plaza",
        to: { room: "plaza", entry: "portal" },
        glowAt: { x: 720, y: 742 },
        glowScale: 0.4,
      },
      {
        id: "door-north",
        kind: "door",
        x: 882,
        y: 326,
        radius: 84,
        label: "Go deeper",
        to: { room: "lab-b", entry: "south" },
      },
      {
        id: "node-1",
        kind: "node",
        x: 1096,
        y: 500,
        radius: 84,
        label: "Activate the energy node",
        sprite: "node",
        h: 112,
        block: { rx: 26, ry: 14 },
      },
      {
        id: "shard-1",
        kind: "shard",
        x: 334,
        y: 430,
        radius: 64,
        label: "Take the data shard",
        sprite: "shard",
        h: 40,
        hidden: true,
      },
    ],
    enemies: [
      {
        kind: "drone",
        x: 420,
        y: 400,
        patrol: [
          { x: 410, y: 400 },
          { x: 700, y: 390 },
        ],
      },
    ],
    // A wall of steam between the door side of the room and the node.
    hazards: [{ x: 968, y: 346, w: 58, h: 416, onMs: 1_500, offMs: 1_100 }],
  },
  "lab-b": {
    id: "lab-b",
    name: "The Power Room",
    image: "/relic/rooms/lab-b.jpg",
    walk: [
      245, 258, 520, 264, 700, 294, 835, 294, 850, 332, 1045, 470, 1000, 600, 880, 762, 500, 762,
      330, 560, 175, 336,
    ],
    blocks: [],
    // The second node stands past the cable trunks, where the floor gives out.
    fences: [
      [
        { x: 866, y: 340 },
        { x: 1052, y: 474 },
      ],
    ],
    dark: 0.6,
    darkPowered: 0.18,
    entries: { south: { x: 690, y: 672 }, north: { x: 770, y: 356 } },
    props: [{ sprite: "pillar", x: 420, y: 610, h: 220, block: { rx: 32, ry: 15 } }],
    objects: [
      {
        id: "door-south",
        kind: "door",
        x: 690,
        y: 754,
        radius: 58,
        label: "Go back",
        to: { room: "lab-a", entry: "north" },
      },
      {
        id: "door-sealed",
        kind: "door",
        x: 770,
        y: 300,
        radius: 84,
        label: "Enter the chamber",
        to: { room: "arena", entry: "south" },
        needsPower: true,
      },
      {
        id: "node-2",
        kind: "node",
        x: 1130,
        y: 410,
        radius: 0,
        label: "Energy node",
        sprite: "node",
        h: 112,
        remote: true,
      },
    ],
    enemies: [
      {
        kind: "drone",
        x: 420,
        y: 400,
        patrol: [
          { x: 400, y: 380 },
          { x: 660, y: 560 },
        ],
      },
    ],
    hazards: [],
  },
  // The hall of judgement, where NOVA and the Auditor are taken to argue.
  // Nothing here is used or fought: the two stand on their daises, left and
  // right, and the shopper looks on from the front.
  tribunal: {
    id: "tribunal",
    name: "The Hall of Judgement",
    image: "/relic/rooms/tribunal.jpg",
    walk: ellipsePolygon(672, 490, 495, 195),
    blocks: [],
    fences: [],
    dark: 0.1,
    // In front of the scales, looking up the hall at the two of them.
    entries: { start: { x: 690, y: 630 } },
    props: [],
    objects: [],
    enemies: [],
    hazards: [],
  },
  arena: {
    id: "arena",
    name: "The Relic Chamber",
    image: "/relic/rooms/arena.jpg",
    walk: ellipsePolygon(672, 500, 485, 200),
    blocks: [],
    fences: [],
    dark: 0.3,
    entries: { south: { x: 672, y: 672 } },
    props: [],
    objects: [
      {
        id: "pedestal",
        kind: "pedestal",
        x: 672,
        y: 322,
        radius: 104,
        label: "Recover the relic",
        // The top of the painted pedestal, where the relic floats.
        glowAt: { x: 672, y: 176 },
      },
    ],
    enemies: [{ kind: "sentinel", x: 672, y: 440 }],
    hazards: [],
  },
};

/** Every sprite the game loads, by name (public/relic/sprites/<name>.png). */
export const SPRITES = [
  "hunter-down",
  "hunter-up",
  "hunter-side",
  "hunter-raise",
  "nova-idle",
  "nova-scanning",
  "nova-beam",
  "nova-alarmed",
  "nova-celebrating",
  "nova-skeptical",
  "drone",
  "rider",
  "auditor",
  "auditor-strike",
  "auditor-yield",
  "mote",
  "graft",
  "bloom",
  "juggernaut",
  "treasure",
  "sentinel",
  "guildmaster",
  "node",
  "board",
  "shard",
  "pillar",
  "hovercraft",
  "hovercraft-ridden",
  "keeper",
  "beacon",
  "relic-sonic-core",
  "relic-quantum-compass",
] as const;
