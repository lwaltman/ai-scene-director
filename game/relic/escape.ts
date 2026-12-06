// The hovercraft escape: a run to the right along a street that scrolls
// past. The hovercraft holds one speed, with a short boost when asked. The
// player steers across the road and fires its two cannons, one pointing
// behind and one ahead, while the route throws barriers and marked
// strikes at them and the city sends everything it has after them: security
// drones overhead, riders on motorcycles, an armoured juggernaut, and things
// that were grown as much as built and look like nothing that ever lived:
// swarms of small motes that dart at them, the graft, a towering mass that
// lashes along its lane, and the bloom, which drifts ahead and seeds the
// road with spores.
//
// Whatever the player wrecks throws treasure. It flies to the hovercraft,
// the chase holds still, and three cards come up: the one the player picks
// tells NOVA something about how they shop (see lib/relic/taste.ts).
//
// It is one authored route, not a simulation: everything that happens is
// listed below by how far along the road it happens.
//
// The street is a painting per section, repeated by mirroring alternate
// copies so it joins without a seam. Everything is laid out on a road 768
// units tall; the camera is zoomed so that fills the window.

import * as Phaser from "phaser";

import { ESCAPE_SECTIONS, type Speaker } from "@/lib/reality/narrative";
import { emit, onCommand } from "@/lib/relic/events";
import { useRelic } from "@/lib/relic/store";
import { REWARDS } from "@/lib/relic/types";

import { fitHeight } from "./actors";

const HEIGHT = 768;
// The band of road the hovercraft can use, and its three lanes.
const ROAD = { top: 548, bottom: 732 };
const LANES = [578, 640, 704];

// The hovercraft has one speed.
const CRUISE = 430;
const STEER = 310;
// A boost: a burst of speed that goes through barriers and leaves what is behind further behind.
const BOOST = { speed: 760, ms: 1_150, cooldownMs: 4_200 };
// The cannons: a bolt straight along the road, behind or ahead.
const FIRE_COOLDOWN_MS = 420;
const FIRE_RANGE = 900;
const FIRE_WIDTH = 36;
const INTEGRITY = 4;
const GRACE_MS = 1_300;
const STRIKE_FUSE_MS = 1_150;
const STRIKE_RADIUS = { x: 96, y: 44 };
// Riders: they ride behind, where the cannon points, and cannot see barriers.
const RIDER_TOP_SPEED = 700;
const RIDER_SHADOW_MS = 1_500;
const RIDER_WARN_MS = 750;
const RIDER_LUNGE_MS = 330;
const RIDER_REACH = { x: 190, y: 34 };

// Motes, small and many: they catch the hovercraft up, follow it across the
// road, and then dart straight along their lane.
const MOTE = { back: 200, stalkMs: 1_250, warnMs: 540, leapMs: 420, track: 150, land: 240, reach: { x: 70, y: 28 } };
// The graft: a towering mass that keeps behind and lashes along its lane.
const GRAFT = { hp: 4, back: 330, stalkMs: 1_500, warnMs: 650, lashMs: 460, restMs: 900, track: 95, reach: 150, lashes: 3, width: 44 };
// The juggernaut: armoured, two lanes wide, and in no hurry. It rams.
const JUGGER = { hp: 3, close: 100, ram: 250, steer: 46, knock: 170, reelMs: 800, width: 58 };
// Blooms drift ahead and seed the road, then come down behind to regrow.
const BLOOM = { hp: 2, height: 300, ahead: 430, back: 250, dropMs: 1_350, drops: 3, lowMs: 3_400, throwAhead: 430 };
const POOL = { x: 80, y: 28 };

/** Where each section starts, and the painting behind it. */
const SECTIONS = [
  { from: 0, strip: "strip-yard", tint: 0xffffff },
  { from: 6_500, strip: "strip-avenue", tint: 0xffffff },
  // The pursuit runs down the same avenue, under the drones' red light.
  { from: 15_500, strip: "strip-avenue", tint: 0xffd0d8 },
  { from: 27_500, strip: "strip-beacon", tint: 0xffffff },
];
const BARRIER_AT = 33_000;
const FINISH = 35_000;
// The short cut, for a timed demonstration: the chase opens on the avenue,
// where the riders are, and after a stretch of it NOVA finds a way through
// to the beacon. About half a minute in all, plus the treasures.
const DEMO_CUT = { start: 6_700, from: 12_400, to: 30_600 };

type Step =
  | { at: number; say: { who: Speaker; text: string } }
  | { at: number; quiet: true }
  /** A security barrier across the lanes listed. One lane is always left open. */
  | { at: number; block: number[] }
  /** Drones fire aimed strikes from here until `until`. */
  | { at: number; volley: number; every: number }
  /** Motorcycle riders come up from behind, one in each lane listed. */
  | { at: number; riders: number[] }
  /** A swarm of motes, likewise. */
  | { at: number; motes: number[] }
  /** A graft, in this lane. */
  | { at: number; graft: number }
  /** A juggernaut, across this lane and the next one down. */
  | { at: number; juggernaut: 0 | 1 }
  | { at: number; bloom: true };

// The route, in order. Distances are along the road.
const ROUTE: Step[] = [
  { at: 250, say: { who: "nova", text: "Follow the cyan route markers." } },
  { at: 1_700, block: [1] },
  { at: 2_500, motes: [0, 2] },
  { at: 2_800, say: { who: "nova", text: "Not entirely built, those. A fires behind us, D ahead: get one in line." } },
  { at: 3_600, block: [0] },
  { at: 4_500, block: [2] },
  { at: 5_000, motes: [2, 0, 1] },
  { at: 5_800, block: [0, 1] },

  { at: 6_900, say: { who: "nova", text: "Well, at least the architecture is impressive." } },
  { at: 7_300, riders: [0] },
  { at: 7_600, say: { who: "nova", text: "Riders. Same answer: line them up and fire. Space will outrun them for a moment." } },
  { at: 8_200, block: [2] },
  { at: 8_900, quiet: true },
  { at: 9_600, block: [0] },
  { at: 9_900, riders: [2, 0] },
  { at: 10_600, block: [1, 2] },
  { at: 11_200, bloom: true },
  { at: 11_500, say: { who: "nova", text: "Above us. It is seeding the road: stay out of the green. It has to come down behind us to regrow, and then it is ours." } },
  { at: 12_600, block: [0] },
  { at: 13_300, graft: 1 },
  { at: 13_600, say: { who: "nova", text: "I have no word for that. It strikes along the lane it is in: stay out of its line, and shoot it until it stops." } },
  { at: 14_400, block: [1] },
  { at: 14_900, riders: [1] },

  { at: 15_700, say: { who: "nova", text: "Incoming." } },
  { at: 15_900, volley: 32_700, every: 1_800 },
  { at: 16_300, juggernaut: 1 },
  { at: 16_700, say: { who: "nova", text: "That one is armoured. One shot will not do it: keep it behind us and keep firing." } },
  { at: 17_600, block: [0, 1] },
  { at: 19_000, block: [1, 2] },
  { at: 19_600, riders: [0, 2] },
  { at: 20_600, block: [0] },
  { at: 21_200, motes: [0, 1, 2, 1] },
  { at: 21_700, say: { who: "nova", text: "This vehicle seems to respond to my instructions. I find that increasingly concerning." } },
  { at: 22_400, block: [2] },
  { at: 22_800, bloom: true },
  { at: 24_000, block: [1] },
  { at: 24_500, riders: [1, 2] },
  { at: 25_400, juggernaut: 0 },
  { at: 26_200, block: [0] },
  { at: 26_700, graft: 2 },

  { at: 27_900, say: { who: "keeper", text: "You made it through. The plaza is just ahead. They cannot follow you past the boundary." } },
  { at: 28_600, riders: [2, 0] },
  { at: 29_500, say: { who: "nova", text: "A friendly voice. Finally." } },
  { at: 29_900, block: [1] },
  { at: 30_400, motes: [1, 0, 2] },
  { at: 31_200, block: [2] },
];

type Barrier = { x: number; lanes: number[]; parts: Phaser.GameObjects.GameObject[]; broken: boolean };
type Strike = { x: number; y: number; born: number; mark: Phaser.GameObjects.Graphics; done: boolean };

type Rider = {
  body: Phaser.GameObjects.Container;
  bike: Phaser.GameObjects.Image;
  mark: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  /** Where it rides when it is not lunging. */
  lane: number;
  /** How far ahead of the hovercraft it tries to sit. */
  offset: number;
  phase: "approach" | "shadow" | "warn" | "lunge" | "recover" | "gone";
  since: number;
  aim: number;
  lunges: number;
};

type Mote = {
  body: Phaser.GameObjects.Container;
  beast: Phaser.GameObjects.Image;
  mark: Phaser.GameObjects.Graphics;
  /** How far along the road it is from the hovercraft; negative is behind. */
  rel: number;
  y: number;
  phase: "approach" | "stalk" | "warn" | "leap" | "spent" | "leave" | "gone";
  since: number;
  leaps: number;
  /** Where it swings out to after a leap. */
  veer: number;
};

type Graft = {
  body: Phaser.GameObjects.Container;
  mass: Phaser.GameObjects.Image;
  limb: Phaser.GameObjects.Graphics;
  rel: number;
  y: number;
  hp: number;
  phase: "approach" | "stalk" | "warn" | "lash" | "rest" | "leave" | "gone";
  since: number;
  lashes: number;
  /** This lash has already landed. */
  struck: boolean;
};

type Jugger = {
  body: Phaser.GameObjects.Container;
  truck: Phaser.GameObjects.Image;
  rel: number;
  y: number;
  hp: number;
  rams: number;
  phase: "advance" | "reel" | "leave" | "gone";
  since: number;
};

type Bloom = {
  body: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  rel: number;
  /** The lane it is over, and how high above it. */
  y: number;
  height: number;
  hp: number;
  phase: "arrive" | "seed" | "dive" | "low" | "climb" | "leave" | "gone";
  since: number;
  drops: number;
  nextDrop: number;
  rounds: number;
};

/** A patch of spores on the road. */
type Pool = { x: number; y: number; lands: number; art: Phaser.GameObjects.Graphics; done: boolean };

type Target = { x: number; y: number; width: number; shot: () => void };

type Keys = Record<"up" | "down" | "w" | "s" | "back" | "backAlt" | "fore" | "foreAlt" | "boost" | "boostAlt", Phaser.Input.Keyboard.Key>;

export class EscapeScene extends Phaser.Scene {
  private craft!: Phaser.GameObjects.Container;
  private body!: Phaser.GameObjects.Image;
  private shadow!: Phaser.GameObjects.Ellipse;
  private companion!: Phaser.GameObjects.Image;
  private strips: Phaser.GameObjects.TileSprite[] = [];
  private drones: Phaser.GameObjects.Image[] = [];
  private barriers: Barrier[] = [];
  private strikes: Strike[] = [];
  private riders: Rider[] = [];
  private motes: Mote[] = [];
  private grafts: Graft[] = [];
  private juggers: Jugger[] = [];
  private blooms: Bloom[] = [];
  private pools: Pool[] = [];
  /** A treasure is on its way to the hovercraft, and its cards with it. */
  private offering = false;
  /** The chase's own clock: it stops while a panel is open. */
  private clock = 0;
  private demo = false;
  private cut = false;
  /** Credits picked up along the way, paid out at the end. */
  private spoils = 0;
  private exhaust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private streaks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private keys!: Keys;

  private distance = 0;
  private lane = ROAD.top + (ROAD.bottom - ROAD.top) / 2;
  private speed = CRUISE;
  private integrity = INTEGRITY;
  private section = 0;
  private step = 0;
  private fireReady = { back: 0, fore: 0 };
  private boostUntil = 0;
  private boostReady = 0;
  /** The lines the two cannons fire along, drawn faintly so they can be aimed. */
  private sight!: Phaser.GameObjects.Graphics;
  /** Where on the road a click has sent the hovercraft, until it gets there. */
  private aimLane: number | null = null;
  private graceUntil = 0;
  private volley: { until: number; every: number; next: number } | null = null;
  private dronesGone = false;
  private finished = false;
  private restarting = false;
  private hover = 0;
  private lead = 0;
  private stopListening: (() => void) | null = null;
  /** Drives itself. For checking the route can be completed; not offered to players. */
  autopilot = false;

  constructor() {
    super("escape");
  }

  /** The window, in road units. */
  private get view() {
    return this.scale.width / (this.scale.height / HEIGHT);
  }

  create() {
    this.demo = useRelic.getState().demo;
    this.cut = false;
    this.distance = this.demo ? DEMO_CUT.start : 0;
    this.lane = (ROAD.top + ROAD.bottom) / 2;
    this.speed = 120;
    this.integrity = INTEGRITY;
    this.section = 0;
    this.step = this.demo ? Math.max(0, ROUTE.findIndex((step) => step.at >= DEMO_CUT.start)) : 0;
    this.fireReady = { back: 0, fore: 0 };
    this.boostUntil = 0;
    this.boostReady = 0;
    this.sight = this.add.graphics().setDepth(-2).setBlendMode(Phaser.BlendModes.ADD);
    this.aimLane = null;
    this.graceUntil = 0;
    this.volley = null;
    this.dronesGone = false;
    this.finished = false;
    this.restarting = false;
    this.strips = [];
    this.drones = [];
    this.barriers = [];
    this.strikes = [];
    this.riders = [];
    this.motes = [];
    this.grafts = [];
    this.juggers = [];
    this.blooms = [];
    this.pools = [];
    this.offering = false;
    this.clock = 0;
    this.spoils = 0;

    const camera = this.cameras.main;
    camera.setOrigin(0, 0);
    const fit = () => camera.setZoom(this.scale.height / HEIGHT);
    fit();
    this.scale.on(Phaser.Scale.Events.RESIZE, fit);

    // Each painting, with its mirror image beside it, tiles without a seam.
    for (const [index, section] of SECTIONS.entries()) {
      const doubled = `${section.strip}-doubled`;
      if (!this.textures.exists(doubled)) {
        const source = this.textures.get(`room-${section.strip}`).getSourceImage() as HTMLImageElement;
        const canvas = this.textures.createCanvas(doubled, 2_688, HEIGHT)!;
        const context = canvas.getContext();
        context.drawImage(source, 0, 0, 1_344, HEIGHT);
        context.translate(2_688, 0);
        context.scale(-1, 1);
        context.drawImage(source, 0, 0, 1_344, HEIGHT);
        canvas.refresh();
      }
      const strip = this.add
        .tileSprite(0, 0, 4_200, HEIGHT, doubled)
        .setOrigin(0)
        .setScrollFactor(0)
        .setDepth(-100 + index)
        .setTint(section.tint)
        .setAlpha(index === 0 ? 1 : 0);
      this.strips.push(strip);
    }

    // The barrier the drones cannot pass, and the light beyond it.
    const wall = this.add.rectangle(BARRIER_AT, HEIGHT / 2, 60, HEIGHT, 0xffc060, 0.22).setDepth(700).setBlendMode(Phaser.BlendModes.ADD);
    const seam = this.add.rectangle(BARRIER_AT, HEIGHT / 2, 6, HEIGHT, 0xfff0c0, 0.9).setDepth(701).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: [wall, seam], alpha: 0.45, duration: 900, yoyo: true, repeat: -1 });

    // Route markers and barriers.
    for (const step of ROUTE) if ("block" in step) this.makeBarrier(step.at, step.block);

    this.shadow = this.add.ellipse(0, 0, 150, 30, 0x000000, 0.5);
    this.body = this.add.image(0, -24, "hovercraft-ridden").setOrigin(0.5, 0.9).setFlipX(true);
    fitHeight(this.body, 150);
    // NOVA rides at its side.
    this.companion = this.add.image(-64, -122, "nova-idle").setFlipX(false);
    fitHeight(this.companion, 54);
    const glow = this.add.image(-70, -8, "light").setTint(0x5af0ff).setBlendMode(Phaser.BlendModes.ADD).setScale(1.1, 0.3).setAlpha(0.8);
    this.craft = this.add.container(200, this.lane, [this.shadow, glow, this.body, this.companion]);

    this.exhaust = this.add.particles(0, 0, "spark", {
      lifespan: 420,
      speedX: { min: -520, max: -300 },
      speedY: { min: -30, max: 30 },
      scale: { start: 1.2, end: 0 },
      alpha: { start: 0.9, end: 0 },
      tint: [0x5af0ff, 0xffffff, 0x9ff6ff],
      blendMode: Phaser.BlendModes.ADD,
      frequency: 14,
    });
    this.exhaust.startFollow(this.craft, -96, -30);
    // The air going by.
    this.streaks = this.add
      .particles(0, 0, "spark", {
        emitZone: { type: "random", source: new Phaser.Geom.Rectangle(0, 0, 60, HEIGHT), quantity: 1 } as Phaser.Types.GameObjects.Particles.ParticleEmitterConfig["emitZone"],
        lifespan: 700,
        speedX: { min: -2_600, max: -1_800 },
        scaleX: { min: 6, max: 14 },
        scaleY: 0.08,
        alpha: { min: 0.08, max: 0.3 },
        tint: 0xbfe9ff,
        frequency: 30,
      })
      .setScrollFactor(0)
      .setDepth(900);

    for (const at of [
      { x: 0.07, y: 250 },
      { x: 0.14, y: 360 },
      { x: 0.04, y: 440 },
    ]) {
      const drone = this.add.image(-200, at.y, "drone").setScrollFactor(0).setDepth(800).setTint(0xffc8c0).setFlipX(true);
      fitHeight(drone, 78);
      drone.setData("home", at);
      this.drones.push(drone);
    }

    const keyboard = this.input.keyboard!;
    this.keys = keyboard.addKeys(
      { up: "UP", down: "DOWN", w: "W", s: "S", back: "A", backAlt: "LEFT", fore: "D", foreAlt: "RIGHT", boost: "SPACE", boostAlt: "SHIFT" },
      false,
    ) as Keys;
    // A click sends the hovercraft all the way across to where it landed.
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      if (!pointer.leftButtonDown() || useRelic.getState().panel !== null) return;
      this.aimLane = Phaser.Math.Clamp(pointer.y / (this.scale.height / HEIGHT), ROAD.top, ROAD.bottom);
    });

    this.stopListening = onCommand((order) => {
      if (order.type === "GO_TO_PLAZA") this.scene.start("room", { room: "plaza", entry: "parked" });
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.stopListening?.();
      useRelic.getState().offerAttunement(false);
      this.scale.off(Phaser.Scale.Events.RESIZE, fit);
    });

    camera.fadeIn(350, 2, 4, 10);
    useRelic.getState().setEscape({ section: 0, integrity: INTEGRITY, progress: 0, boostAt: 0, boostMs: 0 });
    emit({ type: "ESCAPE_SECTION", index: 0 });
    // The treasures carry on from any taken before boarding; otherwise they
    // start here, written while the first pursuer catches up.
    const treasure = useRelic.getState();
    if (treasure.attune.picks.length && treasure.attune.status !== "done") void treasure.retryAttunement();
    else void treasure.beginAttunement();
  }

  /** A wall of light across some lanes, with markers pointing at the open one. */
  private makeBarrier(x: number, lanes: number[]) {
    const parts: Phaser.GameObjects.GameObject[] = [];
    const half = (LANES[1] - LANES[0]) / 2;
    for (const lane of lanes) {
      const y = LANES[lane];
      const wall = this.add.rectangle(x, y - 34, 22, half * 2 + 60, 0xff3fb4, 0.55).setDepth(y).setBlendMode(Phaser.BlendModes.ADD);
      const core = this.add.rectangle(x, y - 34, 5, half * 2 + 60, 0xffffff, 0.9).setDepth(y + 1);
      const foot = this.add.ellipse(x, y + half - 6, 90, 20, 0xff3fb4, 0.5).setDepth(y - 1).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: wall, alpha: 0.3, duration: 260, yoyo: true, repeat: -1 });
      parts.push(wall, core, foot);
    }
    // Cyan chevrons along the open lane, leading up to it.
    const open = [0, 1, 2].filter((lane) => !lanes.includes(lane));
    for (const lane of open) {
      const arrows = this.add.graphics().setDepth(-5).setBlendMode(Phaser.BlendModes.ADD);
      for (let back = 720; back >= 160; back -= 140) {
        const ax = x - back;
        const ay = LANES[lane];
        arrows.lineStyle(5, 0x5af0ff, 0.25 + (720 - back) / 900);
        arrows.beginPath().moveTo(ax - 22, ay - 16).lineTo(ax + 8, ay).lineTo(ax - 22, ay + 16).strokePath();
      }
      parts.push(arrows);
    }
    this.barriers.push({ x, lanes, parts, broken: false });
  }

  private breakBarrier(barrier: Barrier, y = this.lane) {
    barrier.broken = true;
    for (const part of barrier.parts) part.destroy();
    this.burst(barrier.x, y - 30, 0xff6fd0, 36);
  }

  private burst(x: number, y: number, tint: number, count: number) {
    const emitter = this.add.particles(x, y, "spark", {
      lifespan: 520,
      speed: { min: 80, max: 360 },
      scale: { start: 1, end: 0 },
      tint,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    emitter.setDepth(950);
    emitter.explode(count);
    this.time.delayedCall(700, () => emitter.destroy());
  }

  private shake(ms: number, strength: number) {
    if (!useRelic.getState().reducedMotion) this.cameras.main.shake(ms, strength);
  }

  /** A drone marks a spot on the road ahead; a moment later it is hit. */
  private launchStrike(time: number) {
    // Aimed at where the hovercraft will be if it does nothing.
    const x = this.distance + this.speed * (STRIKE_FUSE_MS / 1_000);
    const mark = this.add.graphics().setDepth(-4);
    this.strikes.push({ x, y: this.lane, born: time, mark, done: false });
    const drone = Phaser.Utils.Array.GetRandom(this.drones);
    this.tweens.add({ targets: drone, scale: drone.scale * 1.18, duration: 120, yoyo: true });
  }

  /** A rider comes up from behind, off screen, in a lane. */
  private spawnRider(lane: number, index: number) {
    const texture = this.textures.exists("rider") ? "rider" : "drone";
    const shadow = this.add.ellipse(0, 4, 150, 26, 0x000000, 0.5);
    const glow = this.add.image(-10, 0, "light").setTint(0xff3355).setBlendMode(Phaser.BlendModes.ADD).setScale(1, 0.26).setAlpha(0.7);
    const bike = this.add.image(0, 10, texture).setOrigin(0.5, 1);
    fitHeight(bike, 128);
    const y = LANES[lane];
    const x = this.cameras.main.scrollX - 160 - index * 170;
    const body = this.add.container(x, y, [shadow, glow, bike]).setDepth(y);
    const mark = this.add.graphics().setDepth(-4);
    this.riders.push({
      body,
      bike,
      mark,
      x,
      y,
      lane: y,
      // Behind the hovercraft, close enough to cut across its tail.
      offset: index % 2 ? -150 : -100,
      phase: "approach",
      since: this.clock,
      aim: y,
      lunges: 0,
    });
  }

  private wreckRider(rider: Rider, tint: number, loot = true) {
    rider.phase = "gone";
    this.burst(rider.x, rider.y - 40, tint, 40);
    this.burst(rider.x, rider.y - 40, 0xffffff, 12);
    this.shake(140, 0.007);
    rider.mark.destroy();
    rider.body.destroy();
    emit({ type: "ESCAPE_RIDER_DOWN", kind: "rider" });
    if (loot) this.loot(rider.x, rider.y);
  }

  /**
   * The riders. Each catches the hovercraft up, rides beside it, shows where
   * it is about to lunge and then lunges across the road. Change lane and it
   * misses. Shoot it from in front, or lead it into a barrier, and it is wrecked.
   */
  private runRiders(time: number, seconds: number) {
    for (const rider of this.riders) {
      if (rider.phase === "gone") continue;
      const age = time - rider.since;
      const next = (phase: Rider["phase"]) => {
        rider.phase = phase;
        rider.since = time;
      };
      // Along the road: it wants its place beside the hovercraft, and has a top speed.
      const leaving = rider.phase === "recover" && rider.lunges >= 2;
      const want = leaving ? rider.x - 400 : this.distance + rider.offset;
      // Coming up from behind it surges, then holds its place.
      const top = leaving ? 300 : rider.phase === "approach" ? Math.min(this.speed + 280, 880) : RIDER_TOP_SPEED;
      const speed = Phaser.Math.Clamp(this.speed + (want - rider.x) * 1.8, 160, top);
      rider.x += speed * seconds;

      rider.mark.clear();
      if (rider.phase === "approach") {
        if (Math.abs(rider.x - want) < 60) next("shadow");
      } else if (rider.phase === "shadow") {
        if (Math.abs(rider.x - want) > 320) next("approach");
        else if (age > RIDER_SHADOW_MS && Math.abs(rider.x - this.distance) < 240) {
          rider.aim = this.lane;
          next("warn");
          emit({ type: "ESCAPE_RIDERS" });
        }
      } else if (rider.phase === "warn") {
        // The warning: where it is about to cut across.
        const part = Math.min(1, age / RIDER_WARN_MS);
        rider.mark.lineStyle(5, 0xff3355, 0.35 + part * 0.6).lineBetween(rider.x + 30, rider.y - 6, rider.x + 30, rider.aim - 6);
        rider.mark.fillStyle(0xff3355, 0.18 + part * 0.3).fillEllipse(rider.x + 30, rider.aim, 200, 40);
        rider.bike.setTint(Math.floor(time / 90) % 2 ? 0xff8090 : 0xffffff);
        if (age >= RIDER_WARN_MS) {
          rider.bike.clearTint();
          next("lunge");
        }
      } else if (rider.phase === "lunge") {
        const part = Math.min(1, age / RIDER_LUNGE_MS);
        rider.y = rider.lane + (rider.aim - rider.lane) * Phaser.Math.Easing.Cubic.Out(part);
        if (
          Math.abs(rider.x - this.distance) < RIDER_REACH.x &&
          Math.abs(rider.y - this.lane) < RIDER_REACH.y &&
          time >= this.graceUntil
        ) {
          this.hit(time, "rider");
        }
        if (part >= 1) {
          rider.lunges += 1;
          rider.lane = rider.y;
          next("recover");
        }
      } else if (rider.phase === "recover") {
        if (leaving) {
          if (rider.x < this.cameras.main.scrollX - 260) {
            rider.phase = "gone";
            rider.mark.destroy();
            rider.body.destroy();
            continue;
          }
        } else if (age > 900) next("shadow");
      }

      // They do not look where they are going.
      const wall = this.barriers.find(
        (barrier) => !barrier.broken && Math.abs(barrier.x - rider.x) < 40 && barrier.lanes.some((lane) => Math.abs(LANES[lane] - rider.y) < 31),
      );
      if (wall) {
        this.wreckRider(rider, 0xff6fd0);
        continue;
      }
      // Nor can they cross the boundary.
      if (rider.x >= BARRIER_AT - 30) {
        this.wreckRider(rider, 0xffd27a, false);
        continue;
      }
      rider.body.setPosition(rider.x, rider.y).setDepth(rider.y);
      rider.bike.rotation = rider.phase === "lunge" ? Math.sign(rider.aim - rider.lane) * 0.12 : 0;
    }
    this.riders = this.riders.filter((rider) => rider.phase !== "gone");
  }

  /** How far behind the hovercraft the left edge of the window is. */
  private get edge() {
    return -this.view * 0.3;
  }

  private nearestLane(y: number) {
    return LANES.reduce((best, at, index) => (Math.abs(at - y) < Math.abs(LANES[best] - y) ? index : best), 0);
  }

  // -------------------------------------------------------------------------
  // Motes
  // -------------------------------------------------------------------------

  private spawnMote(y: number, rel: number) {
    const shadow = this.add.ellipse(0, 4, 62, 14, 0x000000, 0.45);
    const glow = this.add.image(0, -30, "light").setTint(0xff4fd8).setBlendMode(Phaser.BlendModes.ADD).setScale(0.5, 0.3).setAlpha(0.7);
    const beast = this.add.image(0, -8, this.textures.exists("mote") ? "mote" : "drone").setOrigin(0.5, 1).setFlipX(true);
    fitHeight(beast, 56);
    const body = this.add.container(this.distance + rel, y, [shadow, glow, beast]).setDepth(y);
    const mark = this.add.graphics().setDepth(-4);
    this.motes.push({ body, beast, mark, rel, y, phase: "approach", since: this.clock, leaps: 0, veer: y + rel });
  }

  private wreckMote(mote: Mote, loot = true) {
    const x = this.distance + mote.rel;
    mote.phase = "gone";
    this.burst(x, mote.y - 36, 0xff4fd8, 24);
    this.burst(x, mote.y - 36, 0xffffff, 8);
    mote.mark.destroy();
    mote.body.destroy();
    emit({ type: "ESCAPE_RIDER_DOWN", kind: "mote" });
    if (loot) this.loot(x, mote.y);
  }

  /**
   * The motes. Each catches the hovercraft up, follows it across the road,
   * shows the line it is about to take and darts along it. Be out of that
   * lane and it lands ahead and has to fall back to try again. While it is
   * behind, it is in front of the cannon.
   */
  private runMotes(time: number, seconds: number) {
    for (const mote of this.motes) {
      if (mote.phase === "gone") continue;
      const age = time - mote.since;
      const next = (phase: Mote["phase"]) => {
        mote.phase = phase;
        mote.since = time;
      };
      let lift = 0;
      mote.mark.clear();
      if (mote.phase === "approach") {
        mote.rel += 300 * seconds;
        if (mote.rel >= -MOTE.back) {
          mote.rel = -MOTE.back;
          next("stalk");
        }
      } else if (mote.phase === "stalk") {
        const gap = this.lane - mote.y;
        mote.y += Math.sign(gap) * Math.min(Math.abs(gap), MOTE.track * seconds);
        if (age > MOTE.stalkMs) {
          next("warn");
          emit({ type: "ESCAPE_RIDERS" });
        }
      } else if (mote.phase === "warn") {
        // The warning: the line it is about to leap along.
        const part = Math.min(1, age / MOTE.warnMs);
        const x = this.distance + mote.rel;
        mote.mark.lineStyle(3, 0xff4fd8, 0.3 + part * 0.6).lineBetween(x + 50, mote.y - 6, this.distance + MOTE.land, mote.y - 6);
        mote.mark.fillStyle(0xff4fd8, 0.16 + part * 0.3).fillEllipse(this.distance, mote.y, 150, 30);
        mote.beast.setTint(Math.floor(time / 90) % 2 ? 0xff9be8 : 0xffffff);
        if (age >= MOTE.warnMs) {
          mote.beast.clearTint();
          next("leap");
        }
      } else if (mote.phase === "leap") {
        const part = Math.min(1, age / MOTE.leapMs);
        mote.rel = -MOTE.back + (MOTE.land + MOTE.back) * Phaser.Math.Easing.Sine.InOut(part);
        lift = Math.sin(part * Math.PI) * 20;
        if (Math.abs(mote.rel) < MOTE.reach.x && Math.abs(mote.y - this.lane) < MOTE.reach.y && time >= this.graceUntil) {
          this.hit(time, "mote");
        }
        if (part >= 1) {
          mote.leaps += 1;
          // It swings out to the far side of the road to fall back.
          mote.veer = this.lane > LANES[1] ? LANES[0] : LANES[2];
          next("spent");
        }
      } else if (mote.phase === "spent") {
        const gap = mote.veer - mote.y;
        mote.y += Math.sign(gap) * Math.min(Math.abs(gap), 220 * seconds);
        mote.rel -= 330 * seconds;
        if (mote.rel <= -MOTE.back) next(mote.leaps >= 2 ? "leave" : "stalk");
      } else if (mote.phase === "leave") {
        mote.rel -= 380 * seconds;
        if (mote.rel < this.edge - 220) {
          mote.phase = "gone";
          mote.mark.destroy();
          mote.body.destroy();
          continue;
        }
      }
      const x = this.distance + mote.rel;
      // The boundary turns them back, like everything else.
      if (x >= BARRIER_AT - 30) {
        this.wreckMote(mote, false);
        continue;
      }
      mote.body.setPosition(x, mote.y).setDepth(mote.y);
      // It hovers, and never quite keeps still.
      mote.beast.y = -8 - lift + Math.sin(time * 0.011 + mote.veer) * 6;
      mote.beast.rotation = mote.phase === "leap" ? 0.25 : Math.sin(time * 0.008 + mote.veer) * 0.12;
    }
    this.motes = this.motes.filter((mote) => mote.phase !== "gone");
  }

  // -------------------------------------------------------------------------
  // The graft
  // -------------------------------------------------------------------------

  private spawnGraft(lane: number) {
    const y = LANES[lane];
    const shadow = this.add.ellipse(0, 6, 250, 40, 0x000000, 0.55);
    const glow = this.add.image(0, -20, "light").setTint(0xff4fd8).setBlendMode(Phaser.BlendModes.ADD).setScale(1.7, 0.5).setAlpha(0.55);
    const mass = this.add.image(0, 16, this.textures.exists("graft") ? "graft" : "drone").setOrigin(0.5, 1);
    fitHeight(mass, 250);
    const rel = this.edge - 240;
    const body = this.add.container(this.distance + rel, y, [shadow, glow, mass]).setDepth(y);
    const limb = this.add.graphics().setDepth(-4);
    this.grafts.push({ body, mass, limb, rel, y, hp: GRAFT.hp, phase: "approach", since: this.clock, lashes: 0, struck: false });
    emit({ type: "ESCAPE_RIDERS" });
  }

  private shootGraft(graft: Graft, loot = true) {
    const x = this.distance + graft.rel;
    graft.hp -= 1;
    if (graft.hp > 0) {
      graft.rel -= 90;
      graft.mass.setTintFill(0xffffff);
      this.time.delayedCall(90, () => graft.phase !== "gone" && graft.mass.clearTint());
      this.burst(x + 90, graft.y - 90, 0xff4fd8, 20);
      emit({ type: "ESCAPE_ARMOUR" });
      return;
    }
    graft.phase = "gone";
    for (const dy of [-170, -100, -40]) {
      this.burst(x, graft.y + dy, 0xff4fd8, 34);
      this.burst(x, graft.y + dy, 0x9dff7a, 14);
    }
    this.shake(300, 0.012);
    graft.limb.destroy();
    graft.body.destroy();
    emit({ type: "ESCAPE_RIDER_DOWN", kind: "graft" });
    if (loot) this.loot(x + 60, graft.y);
  }

  /**
   * The graft keeps behind the hovercraft, edges across the road after it,
   * shows the lane it is about to strike along and lashes down it. Each lash
   * shakes a mote loose. It takes four shots.
   */
  private runGrafts(time: number, seconds: number) {
    for (const graft of this.grafts) {
      if (graft.phase === "gone") continue;
      const age = time - graft.since;
      const next = (phase: Graft["phase"]) => {
        graft.phase = phase;
        graft.since = time;
      };
      const { limb } = graft;
      limb.clear();
      if (graft.phase === "approach") {
        graft.rel += 260 * seconds;
        if (graft.rel >= -GRAFT.back) next("stalk");
      } else if (graft.phase === "leave") {
        graft.rel -= 300 * seconds;
        if (graft.rel < this.edge - 320) {
          graft.phase = "gone";
          limb.destroy();
          graft.body.destroy();
          continue;
        }
      } else {
        // A shot knocks it back; it makes the ground up again.
        graft.rel += (-GRAFT.back - graft.rel) * (1 - Math.exp(-seconds * 1.6));
      }
      const x = this.distance + graft.rel;
      if (graft.phase === "stalk") {
        const gap = this.lane - graft.y;
        graft.y += Math.sign(gap) * Math.min(Math.abs(gap), GRAFT.track * seconds);
        if (age > GRAFT.stalkMs) {
          next("warn");
          emit({ type: "ESCAPE_RIDERS" });
        }
      } else if (graft.phase === "warn") {
        // The warning: the whole lane it is about to strike along.
        const part = Math.min(1, age / GRAFT.warnMs);
        limb.setDepth(-4);
        limb.fillStyle(0xff4fd8, 0.1 + part * 0.26).fillRect(x + 80, graft.y - 24, this.distance + GRAFT.reach - x - 80, 44);
        limb.lineStyle(3, 0xff4fd8, 0.4 + part * 0.5).strokeRect(x + 80, graft.y - 24, this.distance + GRAFT.reach - x - 80, 44);
        graft.mass.setTint(Math.floor(time / 90) % 2 ? 0xff9be8 : 0xffffff);
        if (age >= GRAFT.warnMs) {
          graft.mass.clearTint();
          graft.struck = false;
          next("lash");
        }
      } else if (graft.phase === "lash") {
        const part = Math.min(1, age / GRAFT.lashMs);
        // Out fast, back slowly.
        const out = part < 0.4 ? Phaser.Math.Easing.Cubic.Out(part / 0.4) : 1 - (part - 0.4) / 0.6;
        const from = { x: x + 90, y: graft.y - 96 };
        const tip = { x: from.x + (this.distance + GRAFT.reach - from.x) * out, y: graft.y - 18 };
        limb.setDepth(graft.y + 2);
        const sag = new Phaser.Curves.QuadraticBezier(
          new Phaser.Math.Vector2(from.x, from.y),
          new Phaser.Math.Vector2((from.x + tip.x) / 2, graft.y - 150 + out * 120),
          new Phaser.Math.Vector2(tip.x, tip.y),
        );
        limb.lineStyle(13, 0x3a1247, 1);
        sag.draw(limb, 20);
        limb.lineStyle(5, 0xff4fd8, 0.95);
        sag.draw(limb, 20);
        limb.fillStyle(0xffb0f0, 1).fillCircle(tip.x, tip.y, 10);
        if (!graft.struck && tip.x > this.distance - 70 && Math.abs(graft.y - this.lane) < 30 && time >= this.graceUntil) {
          graft.struck = true;
          this.hit(time, "mote");
        }
        if (part >= 1) {
          graft.lashes += 1;
          // Something comes loose from it.
          this.spawnMote(graft.y, graft.rel + 40);
          next("rest");
        }
      } else if (graft.phase === "rest") {
        if (age > GRAFT.restMs) next(graft.lashes >= GRAFT.lashes ? "leave" : "stalk");
      }
      if (x >= BARRIER_AT - 80) {
        graft.hp = 1;
        this.shootGraft(graft, false);
        continue;
      }
      graft.body.setPosition(x, graft.y).setDepth(graft.y);
      // It heaves as it drags itself along.
      graft.mass.setScale(graft.mass.scaleX, graft.mass.scaleX * (1 + Math.sin(time * 0.007) * 0.03));
      graft.mass.rotation = Math.sin(time * 0.0045) * 0.03;
    }
    this.grafts = this.grafts.filter((graft) => graft.phase !== "gone");
  }

  // -------------------------------------------------------------------------
  // The juggernaut
  // -------------------------------------------------------------------------

  private spawnJugger(pair: 0 | 1) {
    const y = (LANES[pair] + LANES[pair + 1]) / 2 + 20;
    const shadow = this.add.ellipse(0, 6, 340, 40, 0x000000, 0.55);
    const glow = this.add.image(0, 0, "light").setTint(0xff2a3c).setBlendMode(Phaser.BlendModes.ADD).setScale(2.2, 0.32).setAlpha(0.7);
    const truck = this.add.image(0, 14, this.textures.exists("juggernaut") ? "juggernaut" : "drone").setOrigin(0.5, 1);
    fitHeight(truck, 158);
    const rel = this.edge - 300;
    const body = this.add.container(this.distance + rel, y, [shadow, glow, truck]).setDepth(y);
    this.juggers.push({ body, truck, rel, y, hp: JUGGER.hp, rams: 0, phase: "advance", since: this.clock });
    emit({ type: "ESCAPE_RIDERS" });
  }

  /** A shot on its armour: it is knocked back, and the third one finishes it. */
  private shootJugger(jugger: Jugger) {
    const x = this.distance + jugger.rel;
    jugger.hp -= 1;
    if (jugger.hp > 0) {
      jugger.rel -= JUGGER.knock;
      jugger.truck.setTintFill(0xffffff);
      this.time.delayedCall(90, () => jugger.phase !== "gone" && jugger.truck.clearTint());
      this.burst(x + 150, jugger.y - 50, 0xffc060, 18);
      emit({ type: "ESCAPE_ARMOUR" });
      return;
    }
    jugger.phase = "gone";
    for (const dx of [-110, 0, 120]) {
      this.burst(x + dx, jugger.y - 60, 0xff7755, 40);
      this.burst(x + dx, jugger.y - 60, 0xffffff, 14);
    }
    this.shake(320, 0.014);
    jugger.body.destroy();
    emit({ type: "ESCAPE_RIDER_DOWN", kind: "juggernaut" });
    this.loot(x + 100, jugger.y);
  }

  /**
   * The juggernaut closes slowly from behind, edging across the road to stay
   * behind the hovercraft, and rams it. Only the cannon stops it, and it
   * takes three shots. It goes straight through barriers.
   */
  private runJuggers(time: number, seconds: number) {
    for (const jugger of this.juggers) {
      if (jugger.phase === "gone") continue;
      const age = time - jugger.since;
      if (jugger.phase === "advance") {
        jugger.rel = Math.min(-JUGGER.ram, jugger.rel + JUGGER.close * seconds);
        const want = Phaser.Math.Clamp(this.lane + 16, LANES[0] + 26, LANES[2]);
        const gap = want - jugger.y;
        jugger.y += Math.sign(gap) * Math.min(Math.abs(gap), JUGGER.steer * seconds);
        const close = jugger.rel > -JUGGER.ram - 110;
        jugger.truck.setTint(close && Math.floor(time / 110) % 2 ? 0xff8090 : 0xffffff);
        if (jugger.rel >= -JUGGER.ram && Math.abs(jugger.y - this.lane) < JUGGER.width && time >= this.graceUntil) {
          this.hit(time, "ram");
          jugger.rams += 1;
          jugger.truck.clearTint();
          jugger.phase = "reel";
          jugger.since = time;
        }
      } else if (jugger.phase === "reel") {
        jugger.rel -= 430 * seconds;
        if (age > JUGGER.reelMs) {
          jugger.phase = jugger.rams >= 2 ? "leave" : "advance";
          jugger.since = time;
        }
      } else {
        jugger.rel -= 300 * seconds;
        if (jugger.rel < this.edge - 420) {
          jugger.phase = "gone";
          jugger.body.destroy();
          continue;
        }
      }
      const x = this.distance + jugger.rel;
      for (const barrier of this.barriers) {
        if (!barrier.broken && Math.abs(barrier.x - (x + 150)) < 40) this.breakBarrier(barrier, jugger.y);
      }
      if (x + 150 >= BARRIER_AT - 30) {
        jugger.hp = 1;
        this.shootJugger(jugger);
        continue;
      }
      jugger.body.setPosition(x, jugger.y + Math.sin(time * 0.01) * 2).setDepth(jugger.y);
    }
    this.juggers = this.juggers.filter((jugger) => jugger.phase !== "gone");
  }

  // -------------------------------------------------------------------------
  // The bloom and its spores
  // -------------------------------------------------------------------------

  private spawnBloom() {
    const y = LANES[1];
    const shadow = this.add.ellipse(0, 0, 240, 34, 0x000000, 0.3).setDepth(-3);
    const body = this.add.image(0, 0, this.textures.exists("bloom") ? "bloom" : "drone").setOrigin(0.5, 0.6);
    fitHeight(body, 220);
    this.blooms.push({
      body,
      shadow,
      rel: this.edge - 260,
      y,
      height: BLOOM.height,
      hp: BLOOM.hp,
      phase: "arrive",
      since: this.clock,
      drops: 0,
      nextDrop: 0,
      rounds: 0,
    });
  }

  private wreckBloom(bloom: Bloom, loot = true) {
    const x = this.distance + bloom.rel;
    bloom.hp -= 1;
    if (bloom.hp > 0 && loot) {
      bloom.body.setTintFill(0xffffff);
      this.time.delayedCall(90, () => bloom.phase !== "gone" && bloom.body.clearTint());
      this.burst(x, bloom.y - bloom.height - 40, 0x7dff8a, 20);
      emit({ type: "ESCAPE_ARMOUR" });
      return;
    }
    bloom.phase = "gone";
    this.burst(x, bloom.y - bloom.height - 30, 0x7dff8a, 44);
    this.burst(x, bloom.y - bloom.height - 30, 0xb48cff, 18);
    this.shake(260, 0.011);
    bloom.body.destroy();
    bloom.shadow.destroy();
    emit({ type: "ESCAPE_RIDER_DOWN", kind: "bloom" });
    if (loot) this.loot(x, bloom.y);
  }

  /** Spores fall onto the lane the hovercraft is in and one other. One lane is always left clear. */
  private seed(bloom: Bloom, time: number) {
    const x = this.distance + bloom.rel + BLOOM.throwAhead;
    // Never where a barrier already leaves only one way through.
    if (this.barriers.some((barrier) => !barrier.broken && Math.abs(barrier.x - x) < 420)) return false;
    const mine = this.nearestLane(this.lane);
    const other = Phaser.Utils.Array.GetRandom([0, 1, 2].filter((lane) => lane !== mine));
    for (const lane of [mine, other]) {
      const y = LANES[lane];
      const lands = time + 520;
      const art = this.add.graphics().setDepth(-4);
      this.pools.push({ x, y, lands, art, done: false });
      const pod = this.add.circle(this.distance + bloom.rel, bloom.y - bloom.height + 30, 11, 0x7dff8a, 0.95).setDepth(930);
      pod.setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: pod, x, y: y - 6, duration: 520, ease: "Quad.easeIn", onComplete: () => pod.destroy() });
    }
    this.tweens.add({ targets: bloom.body, scaleY: bloom.body.scaleY * 0.86, duration: 110, yoyo: true });
    emit({ type: "ESCAPE_SPORES" });
    return true;
  }

  /**
   * The bloom drifts over the hovercraft to the road ahead, seeds it
   * three times, and then has to come down behind to regrow. That is when the
   * cannon can reach it. Left alone, it goes up and does it once more.
   */
  private runBlooms(time: number, seconds: number) {
    for (const bloom of this.blooms) {
      if (bloom.phase === "gone") continue;
      const age = time - bloom.since;
      const next = (phase: Bloom["phase"]) => {
        bloom.phase = phase;
        bloom.since = time;
      };
      if (bloom.phase === "arrive") {
        bloom.rel += 440 * seconds;
        if (bloom.rel >= BLOOM.ahead) {
          bloom.rel = BLOOM.ahead;
          bloom.nextDrop = time + 500;
          next("seed");
        }
      } else if (bloom.phase === "seed") {
        // It keeps over the lane the hovercraft is in.
        bloom.y += (this.lane - bloom.y) * (1 - Math.exp(-seconds * 2));
        if (bloom.drops >= BLOOM.drops) {
          if (time >= bloom.nextDrop) {
            bloom.y = LANES[this.nearestLane(this.lane)];
            next("dive");
          }
        } else if (time >= bloom.nextDrop) {
          if (this.seed(bloom, time)) bloom.drops += 1;
          bloom.nextDrop = time + (bloom.drops >= BLOOM.drops ? 700 : BLOOM.dropMs);
        }
      } else if (bloom.phase === "dive" || bloom.phase === "climb") {
        const part = Math.min(1, age / 1_300);
        const down = Phaser.Math.Easing.Sine.InOut(bloom.phase === "dive" ? part : 1 - part);
        bloom.rel = BLOOM.ahead + (-BLOOM.back - BLOOM.ahead) * down;
        bloom.height = BLOOM.height + (30 - BLOOM.height) * down;
        if (part >= 1) {
          if (bloom.phase === "climb") {
            bloom.drops = 0;
            bloom.nextDrop = time + 500;
          }
          next(bloom.phase === "dive" ? "low" : "seed");
        }
      } else if (bloom.phase === "low") {
        if (age > BLOOM.lowMs) {
          bloom.rounds += 1;
          next(bloom.rounds >= 2 ? "leave" : "climb");
        }
      } else {
        bloom.rel -= 420 * seconds;
        bloom.height = Math.min(BLOOM.height, bloom.height + 240 * seconds);
        if (bloom.rel < this.edge - 260) {
          bloom.phase = "gone";
          bloom.body.destroy();
          bloom.shadow.destroy();
          continue;
        }
      }
      const x = this.distance + bloom.rel;
      if (x >= BARRIER_AT - 30) {
        this.wreckBloom(bloom, false);
        continue;
      }
      const low = bloom.height < 70;
      const sway = Math.sin(time * 0.004 + bloom.since) * (low ? 5 : 14);
      bloom.body.setPosition(x, bloom.y - bloom.height - 50 + sway).setDepth(low ? bloom.y : 850);
      bloom.body.rotation = Math.sin(time * 0.003 + bloom.since) * 0.05;
      bloom.shadow.setPosition(x, bloom.y).setScale(1.2 - bloom.height / 500).setAlpha(0.5 - bloom.height / 800);
    }
    this.blooms = this.blooms.filter((bloom) => bloom.phase !== "gone");
  }

  private runPools(time: number) {
    const behind = this.cameras.main.scrollX - 200;
    for (const pool of this.pools) {
      if (pool.done) continue;
      const { art } = pool;
      art.clear();
      if (pool.x < behind) {
        pool.done = true;
        art.destroy();
        continue;
      }
      if (time < pool.lands) {
        // Where it is about to land.
        art.lineStyle(4, 0x7dff8a, 0.9).strokeEllipse(pool.x, pool.y, POOL.x * 2, POOL.y * 2);
        continue;
      }
      const pulse = 0.5 + Math.sin(time * 0.012 + pool.x) * 0.5;
      art.fillStyle(0x1f7a3a, 0.5).fillEllipse(pool.x, pool.y, POOL.x * 2, POOL.y * 2);
      art.fillStyle(0x7dff8a, 0.3 + pulse * 0.25).fillEllipse(pool.x, pool.y, POOL.x * 1.5, POOL.y * 1.4);
      art.lineStyle(3, 0xc8ffb0, 0.9).strokeEllipse(pool.x, pool.y, POOL.x * 2, POOL.y * 2);
      for (const dx of [-36, 4, 40]) {
        art.fillStyle(0xd8ffc4, 0.85).fillCircle(pool.x + dx, pool.y - 4 - ((time * 0.03 + dx * 3) % 22), 3.2);
      }
      const inside = ((this.distance - pool.x) / POOL.x) ** 2 + ((this.lane - pool.y) / POOL.y) ** 2 <= 1;
      if (inside && time >= this.graceUntil) {
        pool.done = true;
        art.destroy();
        this.burst(pool.x, pool.y - 10, 0x7dff8a, 30);
        this.hit(time, "spores");
      }
    }
    this.pools = this.pools.filter((pool) => !pool.done);
  }

  /** Everything that was chasing, and everything it left on the road, is cleared away. */
  private clearPursuers() {
    for (const mote of this.motes) {
      mote.mark.destroy();
      mote.body.destroy();
    }
    for (const graft of this.grafts) {
      graft.limb.destroy();
      graft.body.destroy();
    }
    for (const jugger of this.juggers) jugger.body.destroy();
    for (const bloom of this.blooms) {
      bloom.body.destroy();
      bloom.shadow.destroy();
    }
    for (const pool of this.pools) pool.art.destroy();
    this.motes = [];
    this.grafts = [];
    this.juggers = [];
    this.blooms = [];
    this.pools = [];
  }

  // -------------------------------------------------------------------------
  // Treasure
  // -------------------------------------------------------------------------

  /**
   * A wreck throws treasure. When NOVA has three ready to be told apart they
   * are thrown onto the road ahead, one to a lane; otherwise it is loose
   * gold, which flies to the hovercraft by itself.
   */
  private loot(x: number, y: number) {
    const state = useRelic.getState();
    const { attune } = state;
    // A round that could not be fetched is asked for again.
    if (attune.status === "failed") void state.retryAttunement();
    if (!this.offering && !state.panel && attune.status === "ready" && attune.round && this.distance < BARRIER_AT - 600) {
      this.offerCards(x, y);
      return;
    }
    this.spoils += REWARDS.wreckCredits;
    for (let index = 0; index < 5; index += 1) {
      const coin = this.add.image(x, y - 40, "spark").setTint(0xffd27a).setScale(1.6).setDepth(946).setBlendMode(Phaser.BlendModes.ADD);
      const from = { x: x - this.distance, y: y - 40 - Phaser.Math.Between(20, 110), t: 0 };
      this.tweens.add({
        targets: from,
        t: 1,
        duration: 480 + index * 70,
        ease: "Quad.easeIn",
        // It chases the hovercraft, which is moving.
        onUpdate: () => coin.setPosition(this.distance + from.x * (1 - from.t), from.y + (this.lane - 40 - from.y) * from.t),
        onComplete: () => coin.destroy(),
      });
    }
    this.time.delayedCall(520, () => emit({ type: "ESCAPE_LOOT" }));
  }

  /** The treasure flies to the hovercraft; when it arrives the chase holds still and its three cards come up. */
  private offerCards(x: number, y: number) {
    this.offering = true;
    const glow = this.add.image(0, 0, "light").setTint(0xffc060).setBlendMode(Phaser.BlendModes.ADD).setScale(0.7).setAlpha(0.9);
    const gem = this.add.image(0, 0, this.textures.exists("treasure") ? "treasure" : "spark");
    fitHeight(gem, 62);
    const body = this.add.container(x, y - 40, [glow, gem]).setDepth(946);
    const from = { x: x - this.distance, y: y - 40, t: 0 };
    this.tweens.add({
      targets: from,
      t: 1,
      duration: 620,
      ease: "Sine.easeIn",
      // It chases the hovercraft, which is moving.
      onUpdate: () =>
        body.setPosition(
          this.distance + from.x * (1 - from.t),
          from.y + (this.lane - 60 - from.y) * from.t - Math.sin(from.t * Math.PI) * 150,
        ),
      onComplete: () => {
        this.burst(body.x, body.y, 0xffd27a, 30);
        body.destroy();
        this.offering = false;
        const state = useRelic.getState();
        const { attune } = state;
        if (this.finished || this.restarting || state.panel || attune.status !== "ready" || !attune.round) return;
        this.spoils += REWARDS.treasureCredits;
        state.offerAttunement(true);
        state.say("scanning", attune.round.line);
        emit({ type: "ATTUNE_ROUND", index: attune.round.index });
        state.setPanel("trove");
      },
    });
  }

  private hit(time: number, reason: "barrier" | "strike" | "rider" | "mote" | "ram" | "spores") {
    if (time < this.graceUntil || this.finished) return;
    this.integrity -= 1;
    this.graceUntil = time + GRACE_MS;
    this.speed = Math.min(this.speed, 200);
    this.shake(260, 0.014);
    this.cameras.main.flash(160, 255, 90, 110);
    this.burst(this.craft.x, this.craft.y - 40, reason === "barrier" ? 0xff6fd0 : reason === "spores" ? 0x7dff8a : 0xff7755, 30);
    useRelic.getState().setEscape({ integrity: this.integrity });
    emit({ type: "ESCAPE_HIT", integrity: this.integrity });
    if (this.integrity <= 0) this.restart();
  }

  /** Out of integrity: back to the start of this section, and nothing earlier. */
  private restart() {
    this.restarting = true;
    const index = this.section;
    const camera = this.cameras.main;
    camera.fadeOut(350, 2, 4, 10);
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.distance = SECTIONS[index].from + 40;
      this.lane = (ROAD.top + ROAD.bottom) / 2;
      this.aimLane = null;
      this.speed = CRUISE;
      this.integrity = INTEGRITY;
      this.graceUntil = this.clock + 1_800;
      for (const strike of this.strikes) strike.mark.destroy();
      this.strikes = [];
      for (const rider of this.riders) {
        rider.mark.destroy();
        rider.body.destroy();
      }
      this.riders = [];
      this.clearPursuers();
      // What was passed stays passed; what lies ahead is put back.
      for (const barrier of this.barriers) {
        if (barrier.broken && barrier.x > this.distance) {
          barrier.broken = false;
          this.makeBarrierParts(barrier);
        }
      }
      this.step = ROUTE.findIndex((step) => step.at >= this.distance);
      if (this.step < 0) this.step = ROUTE.length;
      useRelic.getState().setEscape({ integrity: this.integrity });
      emit({ type: "ESCAPE_RESTARTED", index });
      this.restarting = false;
      camera.fadeIn(350, 2, 4, 10);
    });
  }

  /** The demonstration's cut: from the avenue straight to the approach to the beacon. */
  private cutAhead() {
    this.cut = true;
    this.restarting = true;
    const camera = this.cameras.main;
    useRelic.getState().say("celebrating", "I know a shorter way. Hold on.");
    camera.fadeOut(300, 255, 236, 190);
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.distance = DEMO_CUT.to;
      this.graceUntil = this.clock + 1_500;
      for (const strike of this.strikes) strike.mark.destroy();
      this.strikes = [];
      for (const rider of this.riders) {
        rider.mark.destroy();
        rider.body.destroy();
      }
      this.riders = [];
      this.clearPursuers();
      this.step = ROUTE.findIndex((step) => step.at >= this.distance);
      if (this.step < 0) this.step = ROUTE.length;
      this.restarting = false;
      camera.fadeIn(350, 255, 236, 190);
    });
  }

  private makeBarrierParts(barrier: Barrier) {
    const index = this.barriers.indexOf(barrier);
    this.makeBarrier(barrier.x, barrier.lanes);
    // makeBarrier appends a fresh one; keep it in the old one's place.
    const fresh = this.barriers.pop()!;
    this.barriers[index] = fresh;
  }

  update(_now: number, delta: number) {
    const state = useRelic.getState();
    const calm = state.reducedMotion;
    const seconds = Math.min(50, delta) / 1_000;
    const paused = state.panel !== null || this.restarting;
    if (!paused) this.clock += Math.min(50, delta);
    const time = this.clock;
    const view = this.view;

    if (!paused && !this.finished) {
      const { keys } = this;
      let steer = Number(keys.down.isDown || keys.s.isDown) - Number(keys.up.isDown || keys.w.isDown);
      const pointer = this.input.activePointer;
      // The keys take over from wherever a click was heading.
      if (steer) this.aimLane = null;
      // Holding the button down keeps steering toward the pointer.
      else if (pointer.leftButtonDown() && this.aimLane !== null) {
        this.aimLane = Phaser.Math.Clamp(pointer.y / (this.scale.height / HEIGHT), ROAD.top, ROAD.bottom);
      }
      const { JustDown } = Phaser.Input.Keyboard;
      let fireBack = JustDown(keys.back) || JustDown(keys.backAlt);
      let fireFore = JustDown(keys.fore) || JustDown(keys.foreAlt);
      const wantBoost = JustDown(keys.boost) || JustDown(keys.boostAlt);
      if (this.autopilot) {
        this.aimLane = null;
        ({ steer, fireBack, fireFore } = this.drive());
      }
      if (fireBack && time >= this.fireReady.back) this.fire(time, "back");
      if (fireFore && time >= this.fireReady.fore) this.fire(time, "fore");
      if (wantBoost && time >= this.boostReady) {
        this.boostUntil = time + BOOST.ms;
        this.boostReady = time + BOOST.cooldownMs;
        state.setEscape({ boostAt: Date.now(), boostMs: BOOST.cooldownMs });
        this.burst(this.distance - 90, this.lane - 30, 0x9ff6ff, 26);
        emit({ type: "ESCAPE_BOOSTED" });
      }
      const boosting = time < this.boostUntil;

      // The one speed it has, but for a boost. It is only below it just after a hit.
      this.speed += ((boosting ? BOOST.speed : CRUISE) - this.speed) * (1 - Math.exp(-seconds * (boosting ? 6 : 3.2)));
      // Whatever is chasing is left further behind for as long as it lasts.
      const gain = Math.max(0, this.speed - CRUISE) * seconds;
      if (gain) {
        for (const mote of this.motes) if (mote.rel < 0 && mote.phase !== "leap") mote.rel -= gain;
        for (const graft of this.grafts) if (graft.phase !== "lash") graft.rel -= gain * 0.8;
        for (const jugger of this.juggers) jugger.rel -= gain * 0.8;
      }
      const stride = STEER * seconds;
      if (this.aimLane !== null) {
        // All the way across to where the click landed, then hold there.
        const gap = this.aimLane - this.lane;
        if (Math.abs(gap) <= stride) {
          this.lane = this.aimLane;
          this.aimLane = null;
        } else {
          steer = Math.sign(gap);
        }
      }
      this.lane = Phaser.Math.Clamp(this.lane + steer * stride, ROAD.top, ROAD.bottom);
      this.distance += this.speed * seconds;

      this.body.rotation += (steer * 0.09 - this.body.rotation) * (1 - Math.exp(-seconds * 9));

      this.runRoute(time);
      this.runHazards(time);
      this.runRiders(time, seconds);
      this.runMotes(time, seconds);
      this.runGrafts(time, seconds);
      this.runJuggers(time, seconds);
      this.runBlooms(time, seconds);
      this.runPools(time);
      if (this.demo && !this.cut && this.distance >= DEMO_CUT.from && !state.panel) this.cutAhead();
      if (this.distance >= FINISH) this.finish();
    } else if (this.finished) {
      // Coast to a stop inside the boundary.
      this.speed += (0 - this.speed) * (1 - Math.exp(-seconds * 1.6));
      this.distance += this.speed * seconds;
    }

    this.drawSight(time);

    // Hovering.
    this.hover += delta * 0.006;
    const bob = calm ? 0 : Math.sin(this.hover) * 4;
    this.body.y = -24 + bob;
    this.companion.y = -122 + bob * 1.4;
    this.shadow.setScale(1 - bob * 0.01);
    this.craft.setPosition(this.distance, this.lane).setDepth(this.lane);
    this.craft.setAlpha(time < this.graceUntil && Math.floor(time / 80) % 2 ? 0.45 : 1);

    // The camera leads the hovercraft, and leads more the faster it goes.
    const wantLead = (this.speed - CRUISE) * 0.16;
    this.lead += (wantLead - this.lead) * (1 - Math.exp(-seconds * 2.5));
    const scroll = this.distance - view * 0.3 - this.lead;
    this.cameras.main.setScroll(scroll, 0);
    for (const strip of this.strips) strip.tilePositionX = scroll;
    this.streaks.setPosition(view + 20, 0);

    // Sections cross-fade as the hovercraft passes from one to the next.
    for (const [index, section] of SECTIONS.entries()) {
      const next = SECTIONS[index + 1]?.from ?? Number.POSITIVE_INFINITY;
      const fadeIn = Phaser.Math.Clamp((this.distance - section.from + 260) / 520, 0, 1);
      const fadeOut = Phaser.Math.Clamp((next + 260 - this.distance) / 520, 0, 1);
      this.strips[index].setAlpha(index === 0 ? fadeOut : Math.min(fadeIn, 1));
      if (this.distance >= section.from && this.distance < next && this.section !== index) {
        this.section = index;
        // Each section reached mends the hovercraft a little.
        this.integrity = Math.min(INTEGRITY, this.integrity + 1);
        state.setEscape({ section: index, integrity: this.integrity });
        emit({ type: "ESCAPE_SECTION", index });
      }
    }
    const progress = Math.round(Phaser.Math.Clamp(this.distance / FINISH, 0, 1) * 100) / 100;
    if (progress !== state.escape.progress) state.setEscape({ progress });

    // The drones keep station behind, until the boundary turns them back.
    const chasing = this.section >= 2 && !this.dronesGone;
    for (const [index, drone] of this.drones.entries()) {
      const home = drone.getData("home") as { x: number; y: number };
      const wantX = chasing ? view * home.x + 60 : -220;
      drone.x += (wantX - drone.x) * (1 - Math.exp(-seconds * (chasing ? 1.4 : 2.4)));
      drone.y = home.y + (calm ? 0 : Math.sin(this.hover * 0.8 + index * 2) * 12);
    }
    if (!this.dronesGone && this.distance >= BARRIER_AT) {
      this.dronesGone = true;
      this.volley = null;
      this.cameras.main.flash(260, 255, 210, 130);
      emit({ type: "ESCAPE_BARRIER" });
    }
  }

  /** Whatever the route says happens at this point on the road. */
  private runRoute(time: number) {
    while (this.step < ROUTE.length && ROUTE[this.step].at <= this.distance) {
      const step = ROUTE[this.step];
      this.step += 1;
      if ("say" in step) emit({ type: "ESCAPE_LINE", who: step.say.who, text: step.say.text });
      else if ("quiet" in step) emit({ type: "ESCAPE_QUIET" });
      else if ("volley" in step) this.volley = { until: step.volley, every: step.every, next: time + 600 };
      else if ("riders" in step) step.riders.forEach((lane, index) => this.spawnRider(lane, index));
      else if ("motes" in step) step.motes.forEach((lane, index) => this.spawnMote(LANES[lane], this.edge - 90 - index * 130));
      else if ("graft" in step) this.spawnGraft(step.graft);
      else if ("juggernaut" in step) this.spawnJugger(step.juggernaut);
      else if ("bloom" in step) this.spawnBloom();
    }
    if (this.volley) {
      if (this.distance >= this.volley.until) this.volley = null;
      else if (time >= this.volley.next) {
        this.volley.next = time + this.volley.every;
        this.launchStrike(time);
      }
    }
  }

  private runHazards(time: number) {
    for (const barrier of this.barriers) {
      if (barrier.broken || Math.abs(barrier.x - this.distance) > 46) continue;
      const lane = LANES.reduce((best, y, index) => (Math.abs(y - this.lane) < Math.abs(LANES[best] - this.lane) ? index : best), 0);
      if (!barrier.lanes.includes(lane)) continue;
      this.breakBarrier(barrier);
      // A boost goes straight through.
      if (time < this.boostUntil) this.shake(160, 0.008);
      else this.hit(time, "barrier");
    }
    for (const strike of this.strikes) {
      if (strike.done) continue;
      const age = (time - strike.born) / STRIKE_FUSE_MS;
      const { mark } = strike;
      mark.clear();
      if (age < 1) {
        // The warning: a red ring that fills as the shot comes.
        mark.fillStyle(0xff3355, 0.14 + age * 0.22).fillEllipse(strike.x, strike.y, STRIKE_RADIUS.x * 2, STRIKE_RADIUS.y * 2);
        mark.lineStyle(4, 0xff3355, 0.95).strokeEllipse(strike.x, strike.y, STRIKE_RADIUS.x * 2, STRIKE_RADIUS.y * 2);
        mark.fillStyle(0xff7788, 0.35).fillEllipse(strike.x, strike.y, STRIKE_RADIUS.x * 2 * age, STRIKE_RADIUS.y * 2 * age);
        continue;
      }
      strike.done = true;
      mark.destroy();
      const view = this.view;
      const from = Phaser.Utils.Array.GetRandom(this.drones);
      const bolt = this.add.graphics().setDepth(940).setBlendMode(Phaser.BlendModes.ADD);
      const fromX = this.cameras.main.scrollX + Math.min(from.x, view * 0.2);
      bolt.lineStyle(6, 0xff4466, 0.95).lineBetween(fromX, from.y + 20, strike.x, strike.y);
      bolt.lineStyle(2, 0xffffff, 1).lineBetween(fromX, from.y + 20, strike.x, strike.y);
      this.tweens.add({ targets: bolt, alpha: 0, duration: 220, onComplete: () => bolt.destroy() });
      this.burst(strike.x, strike.y - 10, 0xff8866, 26);
      this.shake(120, 0.006);
      emit({ type: "SECURITY_SHOT" });
      const inside =
        ((this.distance - strike.x) / STRIKE_RADIUS.x) ** 2 + ((this.lane - strike.y) / STRIKE_RADIUS.y) ** 2 <= 1;
      if (inside) this.hit(time, "strike");
    }
    this.strikes = this.strikes.filter((strike) => !strike.done);
  }

  private finish() {
    if (this.finished) return;
    this.finished = true;
    this.volley = null;
    if (this.spoils) useRelic.getState().grant(0, this.spoils, "Treasure taken in the escape");
    emit({ type: "ESCAPE_FINISHED" });
    const camera = this.cameras.main;
    this.time.delayedCall(1_500, () => {
      camera.fadeOut(600, 255, 236, 190);
      camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        this.scene.start("room", { room: "plaza", entry: "parked" });
      });
    });
  }

  /** Everything a cannon could hit right now: in the hovercraft's line, behind it or ahead of it. */
  private targets(way: "back" | "fore") {
    const all: Target[] = [];
    for (const rider of this.riders) {
      if (rider.phase !== "gone") all.push({ x: rider.x, y: rider.y, width: FIRE_WIDTH, shot: () => this.wreckRider(rider, 0x5af0ff) });
    }
    for (const mote of this.motes) {
      if (mote.phase !== "gone") all.push({ x: this.distance + mote.rel, y: mote.y, width: 32, shot: () => this.wreckMote(mote) });
    }
    for (const graft of this.grafts) {
      if (graft.phase !== "gone") all.push({ x: this.distance + graft.rel + 80, y: graft.y, width: GRAFT.width, shot: () => this.shootGraft(graft) });
    }
    for (const jugger of this.juggers) {
      if (jugger.phase !== "gone") all.push({ x: this.distance + jugger.rel + 120, y: jugger.y, width: JUGGER.width, shot: () => this.shootJugger(jugger) });
    }
    for (const bloom of this.blooms) {
      // Only when it has come down to the road.
      if (bloom.phase !== "gone" && bloom.height < 70) all.push({ x: this.distance + bloom.rel, y: bloom.y, width: 46, shot: () => this.wreckBloom(bloom) });
    }
    if (way === "fore") {
      // The forward cannon also clears the road: a barrier across this lane, or spores on it.
      const mine = this.nearestLane(this.lane);
      for (const barrier of this.barriers) {
        if (!barrier.broken && barrier.lanes.includes(mine)) all.push({ x: barrier.x, y: this.lane, width: 1, shot: () => this.breakBarrier(barrier) });
      }
      for (const pool of this.pools) {
        if (pool.done) continue;
        all.push({
          x: pool.x,
          y: pool.y,
          width: POOL.y + 8,
          shot: () => {
            pool.done = true;
            pool.art.destroy();
            this.burst(pool.x, pool.y - 10, 0x7dff8a, 26);
          },
        });
      }
    }
    const sign = way === "back" ? -1 : 1;
    return all
      .filter((target) => {
        const gap = (target.x - this.distance) * sign;
        return gap > 40 && gap < FIRE_RANGE && Math.abs(target.y - this.lane) < target.width;
      })
      .sort((a, b) => (a.x - b.x) * sign);
  }

  /**
   * A cannon: one bolt straight along the road, behind or ahead. It stops at
   * the nearest thing in the hovercraft's line.
   */
  private fire(time: number, way: "back" | "fore") {
    this.fireReady[way] = time + FIRE_COOLDOWN_MS;
    const sign = way === "back" ? -1 : 1;
    const from = { x: this.distance + sign * 110, y: this.lane - 34 };
    const target = this.targets(way)[0];
    const end = target ? target.x - sign * 30 : this.distance + sign * FIRE_RANGE;
    const colour = way === "back" ? 0x5af0ff : 0xffc060;
    const bolt = this.add.graphics().setDepth(940).setBlendMode(Phaser.BlendModes.ADD);
    bolt.lineStyle(16, colour, 0.35).lineBetween(from.x, from.y, end, from.y);
    bolt.lineStyle(8, colour, 0.95).lineBetween(from.x, from.y, end, from.y);
    bolt.lineStyle(3, 0xffffff, 1).lineBetween(from.x, from.y, end, from.y);
    this.tweens.add({ targets: bolt, alpha: 0, duration: 260, onComplete: () => bolt.destroy() });
    // The muzzle, and where it lands.
    const flash = this.add.image(from.x, from.y, "light").setTint(colour).setBlendMode(Phaser.BlendModes.ADD).setScale(0.75).setDepth(941);
    this.tweens.add({ targets: flash, alpha: 0, scale: 0.2, duration: 180, onComplete: () => flash.destroy() });
    this.burst(from.x, from.y, colour, 10);
    if (target) this.burst(end, from.y, 0xffffff, 12);
    // The kick of it, away from the shot.
    this.tweens.add({ targets: this.body, x: -sign * 12, duration: 60, yoyo: true });
    emit({ type: "ESCAPE_FIRED" });
    target?.shot();
  }

  /** The faint lines the two cannons fire along, so that lining something up can be seen. */
  private drawSight(time: number) {
    const { sight } = this;
    sight.clear();
    if (this.finished) return;
    const y = this.lane - 34;
    for (const [sign, colour, ready] of [
      [-1, 0x5af0ff, time >= this.fireReady.back],
      [1, 0xffc060, time >= this.fireReady.fore],
    ] as const) {
      const lit = this.targets(sign < 0 ? "back" : "fore").length > 0;
      for (let step = 0; step < 9; step += 1) {
        const x = this.distance + sign * (130 + step * 46);
        sight.fillStyle(colour, (lit ? 0.85 : 0.36) * (ready ? 1 : 0.4) * (1 - step / 10));
        sight.fillRect(Math.min(x, x + sign * 22), y - (lit ? 2.5 : 1.5), 22, lit ? 5 : 3);
      }
    }
  }

  /** A simple driver: makes for the open lane, sidesteps strikes, shoots what is in its line. */
  private drive() {
    const ahead = this.barriers.find((barrier) => !barrier.broken && barrier.x > this.distance - 20 && barrier.x - this.distance < 900);
    const laneOf = (y: number) => LANES.reduce((best, at, index) => (Math.abs(at - y) < Math.abs(LANES[best] - y) ? index : best), 0);
    let want = this.lane;
    if (ahead) {
      const open = [0, 1, 2].filter((lane) => !ahead.lanes.includes(lane));
      const mine = laneOf(this.lane);
      want = LANES[open.includes(mine) ? mine : open.sort((a, b) => Math.abs(a - mine) - Math.abs(b - mine))[0]];
    }
    const threat = this.strikes.find((strike) => Math.abs(strike.y - want) < STRIKE_RADIUS.y + 16 && strike.x > this.distance - 60);
    if (threat) {
      // Step to whichever side has more room and is not barred.
      const options = LANES.filter((at, index) => Math.abs(at - threat.y) > STRIKE_RADIUS.y + 10 && !(ahead?.lanes.includes(index)));
      if (options.length) want = options.sort((a, b) => Math.abs(a - this.lane) - Math.abs(b - this.lane))[0];
    }
    // A rider about to cut across: be somewhere else.
    const lunging = this.riders.find(
      (rider) => (rider.phase === "warn" || rider.phase === "lunge") && Math.abs(rider.x - this.distance) < 300 && Math.abs(rider.aim - want) < 50,
    );
    if (lunging) {
      const options = LANES.filter(
        (at, index) => Math.abs(at - lunging.aim) > 50 && Math.abs(at - lunging.lane) > 30 && !(ahead?.lanes.includes(index) && ahead.x - this.distance < 500),
      );
      if (options.length) want = options.sort((a, b) => Math.abs(a - this.lane) - Math.abs(b - this.lane))[0];
    }
    // Spores on the road, and a mote about to leap: the same answer.
    const barred = (at: number, index: number) => Boolean(ahead?.lanes.includes(index) && ahead.x - this.distance < 500) && Math.abs(at - this.lane) > 6;
    const pool = this.pools.find((item) => !item.done && item.x > this.distance - POOL.x && item.x - this.distance < 420 && Math.abs(item.y - want) < POOL.y + 8);
    if (pool) {
      const options = LANES.filter((at, index) => !this.pools.some((item) => !item.done && Math.abs(item.x - pool.x) < 200 && Math.abs(item.y - at) < POOL.y + 8) && !barred(at, index));
      if (options.length) want = options.sort((a, b) => Math.abs(a - this.lane) - Math.abs(b - this.lane))[0];
    }
    const leaping =
      this.motes.find((mote) => (mote.phase === "warn" || mote.phase === "leap") && Math.abs(mote.y - want) < 40) ??
      this.grafts.find((graft) => (graft.phase === "warn" || graft.phase === "lash") && Math.abs(graft.y - want) < 40);
    if (leaping) {
      const options = LANES.filter((at, index) => Math.abs(at - leaping.y) > 40 && !barred(at, index));
      if (options.length) want = options.sort((a, b) => Math.abs(a - this.lane) - Math.abs(b - this.lane))[0];
    }
    const steer = Math.abs(want - this.lane) > 6 ? Math.sign(want - this.lane) : 0;
    // Ahead it only shoots what is alive: it drives round barriers and spores.
    const fore = this.motes.some((mote) => mote.rel > 40 && mote.rel < FIRE_RANGE && Math.abs(mote.y - this.lane) < 32);
    return { steer, fireBack: this.targets("back").length > 0, fireFore: fore };
  }

  /** For checking the escape from outside the game. */
  probe() {
    return {
      distance: Math.round(this.distance),
      lane: Math.round(this.lane),
      speed: Math.round(this.speed),
      integrity: this.integrity,
      section: ESCAPE_SECTIONS[this.section]?.id,
      finished: this.finished,
      riders: this.riders.map((rider) => rider.phase),
      motes: this.motes.map((mote) => mote.phase),
      grafts: this.grafts.map((graft) => `${graft.phase}:${graft.hp}`),
      juggernauts: this.juggers.map((jugger) => `${jugger.phase}:${jugger.hp}`),
      blooms: this.blooms.map((bloom) => bloom.phase),
      pools: this.pools.length,
      spoils: this.spoils,
    };
  }
}
