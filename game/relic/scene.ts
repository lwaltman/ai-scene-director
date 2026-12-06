// One scene plays every room. It is started with a room and the entry to
// stand at, builds that room from its definition, and runs the player, NOVA,
// enemies, abilities, hazards and interactions until the player leaves.
// Lasting facts (health, which nodes are live, what has been recovered) are
// kept in the shared store, so a room can be rebuilt at any time.

import * as Phaser from "phaser";

import { IN_NEON, ON_FOOT } from "@/lib/reality/narrative";
import { emit, onCommand } from "@/lib/relic/events";
import { MAX_HEALTH, NODES_NEEDED, useRelic } from "@/lib/relic/store";
import { RELICS, REWARDS, type RoomId } from "@/lib/relic/types";

import {
  Drone,
  type Enemy,
  Hunter,
  Nova,
  SENTINEL_SLAM_RADIUS,
  Sentinel,
  WALK,
  fitHeight,
  walkSheet,
} from "./actors";
import { type Point, distance, inEllipse, inRect, pointInPolygon } from "./geometry";
import { type ObjectDef, ROOMS, type RoomDef, SPRITES } from "./rooms";

const SPEED = 255;
const BODY = 16;
const DASH_SPEED = 980;
const DASH_MS = 150;
const DASH_COOLDOWN_MS = 850;
const BLADE_COOLDOWN_MS = 330;
const BLADE_REACH = 104;
const BLADE_ARC = 1.25;
const VISION_COOLDOWN_MS = 4_500;
const VISION_RADIUS = 520;
const NOVA_COOLDOWN_MS = 2_500;
const NOVA_REACH = 620;
const HURT_GRACE_MS = 900;
// The camera shows about this many room pixels top to bottom.
const VIEW_HEIGHT = 560;
// The Auditor is the height of a tall person, and where the two of them stand in the tribunal.
const AUDITOR_HEIGHT = 200;
// The cyan and the red dais in the painting of the hall.
const COURT = { nova: { x: 438, y: 348 }, auditor: { x: 1005, y: 492 } };
// How often the gunships mark a shot during the ambush.
const AMBUSH_SHOT_MS = 1_900;

type Thing = {
  def: ObjectDef;
  sprite?: Phaser.GameObjects.Image;
  extras: Phaser.GameObjects.GameObject[];
  /** A hidden thing that Relic Vision has shown. */
  found: boolean;
  gone: boolean;
};

type Keys = Record<
  "up" | "down" | "left" | "right" | "w" | "a" | "s" | "d" | "dash" | "board" | "blade" | "vision" | "nova",
  Phaser.Input.Keyboard.Key
>;

/**
 * Where a click is sending the hunter: to a spot on the floor, to a thing to
 * use on arrival, or to an enemy to strike when in reach.
 */
type Goal = { x: number; y: number; thing?: Thing; enemy?: Enemy; stalled: number };

export class RoomScene extends Phaser.Scene {
  private room!: RoomDef;
  private entry = "start";
  private hunter!: Hunter;
  private nova!: Nova;
  private enemies: Enemy[] = [];
  private things: Thing[] = [];
  private props: { x: number; y: number; rx: number; ry: number }[] = [];
  private hazards: { rect: Phaser.Geom.Rectangle; on: boolean; clock: number; def: RoomDef["hazards"][number]; emitter: Phaser.GameObjects.Particles.ParticleEmitter }[] = [];
  private pickups: { orb: Phaser.GameObjects.Arc; taken: boolean }[] = [];
  private keys!: Keys;
  private darkness!: Phaser.GameObjects.RenderTexture;
  private darkLevel = 0;
  private glows: { x: number; y: number; scale: number }[] = [];
  private marks!: Phaser.GameObjects.Graphics;
  private hintBadge!: Phaser.GameObjects.Container;
  private bossBar!: Phaser.GameObjects.Graphics;

  private dashLeft = 0;
  private dashDir: Point = { x: 0, y: 1 };
  private dashReady = 0;
  private bladeReady = 0;
  private visionReady = 0;
  private novaReady = 0;
  private graceUntil = 0;
  private ghostClock = 0;
  private cutscene = false;
  private leaving = false;
  private relicFloat: Phaser.GameObjects.Image | null = null;
  private npcLine = 0;
  private enteredAt = 0;
  private goal: Goal | null = null;
  private stopListening: (() => void) | null = null;
  private said = new Set<string>();

  constructor() {
    super("room");
  }

  init(data: { room?: RoomId; entry?: string }) {
    // A first visit begins where the gateway goes wrong; later ones in the plaza.
    this.room = ROOMS[data.room ?? (useRelic.getState().discovered ? "plaza" : "transit")];
    this.entry = data.entry ?? Object.keys(this.room.entries)[0];
    this.enemies = [];
    this.things = [];
    this.props = [];
    this.hazards = [];
    this.pickups = [];
    this.glows = [];
    this.dashLeft = 0;
    this.goal = null;
    this.cutscene = false;
    this.leaving = false;
    this.relicFloat = null;
    this.npcLine = 0;
  }

  preload() {
    // A missing picture must never stop the game: note it and draw a stand-in.
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
      console.warn(`Relic Hunters: missing art "${file.key}"`);
    });
    for (const room of Object.values(ROOMS)) {
      if (!this.textures.exists(`room-${room.id}`)) this.load.image(`room-${room.id}`, room.image);
    }
    // The escape's street paintings, so that scene can start at once.
    for (const strip of ["strip-yard", "strip-avenue", "strip-beacon"]) {
      if (!this.textures.exists(`room-${strip}`)) this.load.image(`room-${strip}`, `/relic/rooms/${strip}.jpg`);
    }
    for (const name of SPRITES) {
      if (!this.textures.exists(name)) this.load.image(name, `/relic/sprites/${name}.png`);
    }
    // The hunter's walk cycles. A missing sheet leaves that direction on its still pose.
    for (const heading of WALK.directions) {
      const key = walkSheet(heading);
      if (this.textures.exists(key)) continue;
      this.load.spritesheet(key, `/relic/sprites/${key}.png`, {
        frameWidth: WALK.frameWidth,
        frameHeight: WALK.frameHeight,
      });
    }
  }

  create() {
    this.makeTextures();
    const { room } = this;
    const state = useRelic.getState();

    const key = `room-${room.id}`;
    const painting = this.add.image(0, 0, key).setOrigin(0).setDepth(-10_000);
    // Rooms are laid out on a 1344 x 768 painting whatever the file's size.
    painting.setDisplaySize(1344, 768);
    this.cameras.main.setBounds(0, 0, 1344, 768);

    for (const prop of room.props) {
      const image = this.add.image(prop.x, prop.y, prop.sprite).setOrigin(0.5, 0.95).setDepth(prop.y);
      fitHeight(image, prop.h);
      if (prop.block) this.props.push({ x: prop.x, y: prop.y, ...prop.block });
    }
    for (const def of room.objects) this.things.push(this.makeThing(def));
    for (const fence of room.fences) this.drawFence(fence[0], fence[1]);
    for (const def of room.hazards) this.makeHazard(def);

    const at = room.entries[this.entry] ?? Object.values(room.entries)[0];
    this.hunter = new Hunter(this, at.x, at.y);
    this.hunter.face(0, this.entry === "south" || this.entry === "start" ? -1 : 1);
    this.nova = new Nova(this, at.x - 60, at.y - 10);

    // Enemies that were dealt with stay dealt with while the expedition lasts.
    for (const def of room.enemies) {
      if (def.kind === "sentinel") {
        if (state.progress.guardianDown) continue;
        this.enemies.push(new Sentinel(this, def.x, def.y));
      } else {
        this.enemies.push(new Drone(this, def.x, def.y, def.patrol));
      }
    }

    this.marks = this.add.graphics().setDepth(-5);
    this.bossBar = this.add.graphics().setDepth(9_500);
    this.hintBadge = this.makeHintBadge();

    if (room.snow) this.makeSnow(false);
    if (room.rain) this.makeSnow(true);
    this.darkLevel = state.progress.powered ? (room.darkPowered ?? room.dark) : room.dark;
    this.darkness = this.add.renderTexture(0, 0, 1344, 768).setOrigin(0).setDepth(9_000);
    this.makeMotes();

    const camera = this.cameras.main;
    camera.startFollow(this.hunter, true, 0.12, 0.12, 0, 40);
    this.fitCamera();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    camera.fadeIn(420, 2, 4, 10);

    const keyboard = this.input.keyboard!;
    this.keys = keyboard.addKeys(
      {
        up: "UP",
        down: "DOWN",
        left: "LEFT",
        right: "RIGHT",
        w: "W",
        a: "A",
        s: "S",
        d: "D",
        dash: "SPACE",
        board: "E",
        blade: "J",
        vision: "Q",
        nova: "F",
      },
      // Leave the keys alone when a text box has them.
      false,
    ) as Keys;
    // The mouse does everything: click the floor to walk there, a portal,
    // door, person or object to go and use it, an enemy to go and strike it.
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      if (!pointer.leftButtonDown() || this.locked()) return;
      const point = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
      this.clickAt(point.x, point.y);
    });
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (pointer: Phaser.Input.Pointer) => {
      if (this.locked()) return this.input.setDefaultCursor("default");
      const point = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
      const over = this.enemyAt(point.x, point.y) ? "crosshair" : this.thingAt(point.x, point.y) ? "pointer" : "default";
      this.input.setDefaultCursor(over);
    });

    this.stopListening = onCommand((order) => {
      if (order.type === "RESTART_ROOM") {
        useRelic.getState().setHealth(MAX_HEALTH);
        this.scene.restart({ room: this.room.id, entry: this.entry });
      } else if (order.type === "RETURN_TO_GUILD") {
        useRelic.getState().setHealth(MAX_HEALTH);
        this.travel("plaza", "portal", true);
      } else if (order.type === "ARRIVE") {
        this.playArrival(order.full);
      } else if (order.type === "POWER_HOVERCRAFT") {
        this.powerHovercraft();
      } else if (order.type === "SECURITY_SCAN") {
        this.securityScan();
      } else if (order.type === "AMBUSH") {
        this.ambush();
      } else if (order.type === "START_ESCAPE") {
        this.leaving = true;
        this.cameras.main.fadeOut(260, 2, 4, 10);
        this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start("escape"));
      } else if (order.type === "KEEPER_APPROACH") {
        this.keeperApproach();
      } else if (order.type === "AUDITOR_APPEAR") {
        this.auditorAppear();
      } else if (order.type === "AUDITOR_LEAVE") {
        this.auditorLeave(order.conceded);
      } else if (order.type === "COURT_SPEAK") {
        this.courtSpeak(order.side, order.weight);
      } else if (order.type === "GO_TO_COURT") {
        this.transport("tribunal", "start");
      } else if (order.type === "GO_TO_PLAZA") {
        this.scene.restart({ room: "plaza", entry: order.parked ? "parked" : "portal" });
      } else if (order.type === "DEBUG_GOTO") {
        this.scene.restart({ room: order.room });
      } else if (order.type === "DEBUG_DEFEAT_ENEMIES") {
        for (const enemy of this.enemies) {
          if (!enemy.dead && enemy.hurt(99, this.hunter, 0)) this.destroyEnemy(enemy);
        }
      }
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.ambushTimer?.remove();
      this.ambushTimer = null;
      this.ambushDrones = [];
      this.ambushPhase = "none";
      this.auditor = null;
      this.courtSent = "";
      this.courtVolley = null;
      this.stopListening?.();
      this.scale.off(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    });

    if (new URLSearchParams(window.location.search).get("debug") === "rooms") this.drawDebug();

    // Until the player has crossed over, nobody is standing here yet.
    if (!IN_NEON.includes(state.stage)) {
      this.hunter.setAlpha(0);
      this.nova.setVisible(false);
    }
    if (!state.ready) state.setReady();
    this.enteredAt = this.time.now;
    state.setRoom(room.id);
    state.setHint("");
    emit({ type: "ROOM_ENTERED", room: room.id });
    this.arrive();
    // In the hall of judgement the two take their places at once.
    if (room.id === "tribunal") this.time.delayedCall(350, () => this.auditorAppear());
    if (room.id === "transit" && state.stage === "AMBUSH_STARTED") {
      this.time.delayedCall(500, () => {
        this.powerHovercraft();
        this.ambush();
      });
    }
  }

  // -------------------------------------------------------------------------
  // Building the room
  // -------------------------------------------------------------------------

  /** Textures drawn in code: a soft light, a spark, and stand-ins for missing art. */
  private makeTextures() {
    if (!this.textures.exists("light")) {
      const size = 256;
      const canvas = this.textures.createCanvas("light", size, size)!;
      const context = canvas.getContext();
      const glow = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      glow.addColorStop(0, "rgba(255,255,255,1)");
      glow.addColorStop(0.45, "rgba(255,255,255,0.55)");
      glow.addColorStop(1, "rgba(255,255,255,0)");
      context.fillStyle = glow;
      context.fillRect(0, 0, size, size);
      canvas.refresh();
    }
    if (!this.textures.exists("spark")) {
      const canvas = this.textures.createCanvas("spark", 16, 16)!;
      const context = canvas.getContext();
      const glow = context.createRadialGradient(8, 8, 0, 8, 8, 8);
      glow.addColorStop(0, "rgba(255,255,255,1)");
      glow.addColorStop(1, "rgba(255,255,255,0)");
      context.fillStyle = glow;
      context.fillRect(0, 0, 16, 16);
      canvas.refresh();
    }
    const standIn = (key: string, width: number, height: number, colour: number) => {
      if (this.textures.exists(key) && this.textures.get(key).key !== "__MISSING") return;
      if (this.textures.exists(key)) this.textures.remove(key);
      const shape = this.make.graphics({}, false);
      shape.fillStyle(colour, 1).fillRoundedRect(0, 0, width, height, Math.min(width, height) / 3);
      shape.lineStyle(3, 0x5af0ff, 1).strokeRoundedRect(1, 1, width - 2, height - 2, Math.min(width, height) / 3);
      shape.generateTexture(key, width, height);
      shape.destroy();
    };
    for (const name of SPRITES) {
      // NOVA's poses fall back to another pose, not to a box.
      if (name.startsWith("nova-") && name !== "nova-idle") {
        if (this.textures.exists(name) && this.textures.get(name).key === "__MISSING") this.textures.remove(name);
        continue;
      }
      const tall = name.startsWith("hunter") || name === "guildmaster" || name === "pillar" || name === "sentinel";
      standIn(name, tall ? 60 : 70, tall ? 120 : 70, name.startsWith("nova") ? 0xd8e6ff : 0x263247);
    }
    for (const room of Object.values(ROOMS)) {
      const key = `room-${room.id}`;
      if (this.textures.exists(key) && this.textures.get(key).key !== "__MISSING") continue;
      if (this.textures.exists(key)) this.textures.remove(key);
      const shape = this.make.graphics({}, false);
      shape.fillStyle(0x0a1220, 1).fillRect(0, 0, 1344, 768);
      shape.fillStyle(0x16233a, 1).fillPoints(
        room.walk.reduce<Phaser.Math.Vector2[]>((points, value, index) => {
          if (index % 2 === 0) points.push(new Phaser.Math.Vector2(value, room.walk[index + 1]));
          return points;
        }, []),
        true,
      );
      shape.generateTexture(key, 1344, 768);
      shape.destroy();
    }
  }

  private makeThing(def: ObjectDef): Thing {
    const progress = useRelic.getState().progress;
    const thing: Thing = { def, extras: [], found: !def.hidden, gone: false };
    if (def.kind === "shard" && progress.secrets.includes(def.id)) thing.gone = true;
    if (def.sprite && !thing.gone) {
      thing.sprite = this.add.image(def.x, def.y, def.sprite).setOrigin(0.5, 0.95).setDepth(def.y);
      fitHeight(thing.sprite, def.h ?? 100);
      if (def.hidden) thing.sprite.setVisible(false);
    }
    if (def.block) this.props.push({ x: def.x, y: def.y, ...def.block });

    if (def.id === "keeper" && ["VEHICLE_PARKED", "TITLE_REVEAL"].includes(useRelic.getState().stage)) {
      thing.found = false;
      thing.sprite?.setVisible(false);
    }
    if (def.kind === "portal") this.makePortal(thing);
    if (def.kind === "door") this.makeDoor(thing);
    if (def.kind === "node") {
      const lit = this.add
        .image(def.x, def.y - (def.h ?? 100) * 0.86, "light")
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.5)
        .setTint(0x5af0ff)
        .setDepth(def.y + 1)
        .setVisible(false);
      thing.extras.push(lit);
      if (progress.nodes.includes(def.id)) this.lightNode(thing, false);
    }
    if (def.kind === "shard" && thing.sprite) {
      this.tweens.add({ targets: thing.sprite, y: def.y - 10, duration: 1_300, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    }
    if (def.kind === "pedestal" && progress.guardianDown && !progress.relic) this.raiseRelic(false);
    return thing;
  }

  private makePortal(thing: Thing) {
    const { def } = thing;
    const size = def.glowScale ?? 1;
    const at = def.glowAt ?? { x: def.x, y: def.y - 70 * size };
    const colour = def.glowColour ?? (size < 0.6 ? 0x5af0ff : 0x7fd8ff);
    const disc = this.add
      .image(at.x, at.y, "light")
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(colour)
      .setScale(1.25 * size, 1.5 * size)
      .setAlpha(0.75)
      .setDepth(def.y - 2);
    this.tweens.add({ targets: disc, alpha: 0.45, scaleX: 1.1 * size, duration: 1_400, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    const swirl = this.add.particles(at.x, at.y, "spark", {
      emitZone: {
        type: "edge",
        source: new Phaser.Geom.Ellipse(0, 0, 150 * size, 190 * size),
        quantity: 28,
      },
      lifespan: 900,
      speed: { min: 6, max: 26 },
      scale: { start: 0.8 * size, end: 0 },
      alpha: { start: 0.9, end: 0 },
      tint: [colour, def.glowColour ? 0xffe296 : 0xff4fd8, 0xffffff],
      blendMode: Phaser.BlendModes.ADD,
      frequency: 36,
    });
    swirl.setDepth(def.y - 1);
    thing.extras.push(disc, swirl);
    this.glows.push({ x: at.x, y: at.y, scale: 1.6 * size });
  }

  private makeDoor(thing: Thing) {
    const { def } = thing;
    if (def.painted) return;
    const bar = this.add.rectangle(def.x, def.y, 170, 12, 0xff4466, 0.85).setDepth(def.y + 2);
    bar.setBlendMode(Phaser.BlendModes.ADD);
    const glow = this.add
      .image(def.x, def.y, "light")
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(1.5, 0.35)
      .setDepth(def.y + 1);
    // Where it leads, written over it: a way out should not have to be found.
    const sign = this.add
      .text(def.x, def.y - 22, def.label.toUpperCase(), {
        fontFamily: '"SF Mono", ui-monospace, Menlo, monospace',
        fontSize: "12px",
        color: "#e6f6ff",
        stroke: "#02040a",
        strokeThickness: 4,
      })
      .setOrigin(0.5, 1)
      .setResolution(2)
      .setAlpha(0.9)
      .setDepth(def.y + 3);
    thing.extras.push(bar, glow, sign);
    this.tweens.add({ targets: bar, alpha: 0.5, duration: 700, yoyo: true, repeat: -1 });
    this.paintDoor(thing);
  }

  private doorOpen(def: ObjectDef) {
    return !def.needsPower || useRelic.getState().progress.powered;
  }

  private paintDoor(thing: Thing) {
    if (thing.def.painted) return;
    const open = this.doorOpen(thing.def);
    const [bar, glow] = thing.extras as [Phaser.GameObjects.Rectangle, Phaser.GameObjects.Image];
    bar.setFillStyle(open ? 0x5af0ff : 0xff4466, open ? 0.5 : 0.9);
    glow.setTint(open ? 0x5af0ff : 0xff4466).setAlpha(open ? 0.35 : 0.6);
  }

  private lightNode(thing: Thing, burst: boolean) {
    const lit = thing.extras[0] as Phaser.GameObjects.Image;
    lit.setVisible(true);
    thing.sprite?.setTint(0xc8f6ff);
    this.glows.push({ x: thing.def.x, y: thing.def.y - 60, scale: 1.5 });
    this.tweens.add({ targets: lit, scale: 0.72, alpha: 0.7, duration: 900, yoyo: true, repeat: -1 });
    if (burst) this.burst(thing.def.x, thing.def.y - 90, 0x5af0ff, 26);
  }

  private drawFence(from: Point, to: Point) {
    const line = this.add.graphics().setDepth(Math.max(from.y, to.y));
    line.setBlendMode(Phaser.BlendModes.ADD);
    for (const [rise, alpha] of [[-16, 0.9], [-34, 0.7], [-52, 0.5]] as const) {
      line.lineStyle(3, 0xff4fd8, alpha).lineBetween(from.x, from.y + rise, to.x, to.y + rise);
    }
    for (const post of [from, to]) {
      this.add.rectangle(post.x, post.y - 32, 8, 68, 0x1a2233).setStrokeStyle(1, 0xff4fd8).setDepth(post.y);
    }
    this.tweens.add({ targets: line, alpha: 0.55, duration: 500, yoyo: true, repeat: -1 });
  }

  private makeHazard(def: RoomDef["hazards"][number]) {
    const rect = new Phaser.Geom.Rectangle(def.x, def.y, def.w, def.h);
    const emitter = this.add.particles(0, 0, "light", {
      emitZone: { type: "random", source: rect, quantity: 1 } as Phaser.Types.GameObjects.Particles.ParticleEmitterConfig["emitZone"],
      lifespan: 700,
      speedY: { min: -150, max: -70 },
      speedX: { min: -16, max: 16 },
      scale: { start: 0.16, end: 0.6 },
      alpha: { start: 0.5, end: 0 },
      tint: 0xd8f4ff,
      frequency: 14,
    });
    emitter.setDepth(def.y + def.h);
    // Vent grilles along the strip, so the danger is visible when it is off.
    const grilles = this.add.graphics().setDepth(-4);
    for (let y = def.y + 26; y < def.y + def.h; y += 62) {
      grilles.fillStyle(0x05080f, 0.9).fillEllipse(def.x + def.w / 2, y, def.w * 0.8, 20);
      grilles.lineStyle(2, 0x5af0ff, 0.5).strokeEllipse(def.x + def.w / 2, y, def.w * 0.8, 20);
    }
    this.hazards.push({ rect, on: true, clock: 0, def, emitter });
  }

  private makeMotes() {
    this.add
      .particles(0, 0, "spark", {
        emitZone: { type: "random", source: new Phaser.Geom.Rectangle(0, 0, 1344, 768), quantity: 1 } as Phaser.Types.GameObjects.Particles.ParticleEmitterConfig["emitZone"],
        lifespan: 5_000,
        speedY: { min: -12, max: -3 },
        speedX: { min: -6, max: 6 },
        scale: { min: 0.15, max: 0.45 },
        alpha: { start: 0, end: 0.55, ease: "Sine.easeInOut" },
        tint: [0x5af0ff, 0xffffff, 0xff4fd8],
        blendMode: Phaser.BlendModes.ADD,
        frequency: 90,
      })
      .setDepth(8_000);
  }

  /** Weather over the room: slow snow, or rain, which is the same thing in a hurry. */
  private makeSnow(rain: boolean) {
    this.add
      .particles(0, 0, "spark", {
        emitZone: { type: "random", source: new Phaser.Geom.Rectangle(-80, -40, 1600, 20), quantity: 1 } as Phaser.Types.GameObjects.Particles.ParticleEmitterConfig["emitZone"],
        lifespan: rain ? 1_500 : 9_000,
        speedY: rain ? { min: 620, max: 820 } : { min: 46, max: 96 },
        speedX: rain ? { min: -120, max: -80 } : { min: -22, max: 8 },
        scaleX: rain ? 0.08 : { min: 0.2, max: 0.55 },
        scaleY: rain ? { min: 0.9, max: 1.5 } : { min: 0.2, max: 0.55 },
        alpha: rain ? { min: 0.2, max: 0.5 } : { min: 0.45, max: 0.9 },
        tint: rain ? 0xaadcff : 0xffffff,
        frequency: rain ? 9 : 45,
      })
      .setDepth(8_500);
  }

  // -------------------------------------------------------------------------
  // The first arrival: the hovercraft, the scan, the ambush
  // -------------------------------------------------------------------------

  private hovercraft() {
    return this.things.find((thing) => thing.def.kind === "hovercraft") ?? null;
  }

  /** The hovercraft wakes by itself as NOVA comes near. */
  private powerHovercraft() {
    const craft = this.hovercraft();
    if (!craft?.sprite) return;
    const { def } = craft;
    const glow = this.add
      .image(def.x - 20, def.y - 6, "light")
      .setTint(0x5af0ff)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.2, 0.08)
      .setDepth(def.y - 1);
    this.tweens.add({ targets: glow, scaleX: 1.5, scaleY: 0.4, duration: 900, ease: "Cubic.easeOut" });
    this.tweens.add({ targets: glow, alpha: 0.6, duration: 600, delay: 900, yoyo: true, repeat: -1 });
    // It lifts off its rests and hangs there.
    this.tweens.add({ targets: craft.sprite, y: def.y - 12, duration: 1_100, ease: "Sine.easeOut" });
    this.tweens.add({ targets: craft.sprite, y: def.y - 17, duration: 1_300, delay: 1_100, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    this.burst(def.x - 60, def.y - 14, 0x5af0ff, 22);
    this.glows.push({ x: def.x, y: def.y - 40, scale: 2 });
    craft.extras.push(glow);
    this.nova.send({ x: def.x - 150, y: def.y + 10 });
    this.nova.feel("scanning", 2_600);
    this.time.delayedCall(2_400, () => this.nova.recall());
  }

  /** A red line passes over them: they have been noticed. */
  private securityScan() {
    const beam = this.add.rectangle(-40, 384, 26, 900, 0xff3355, 0.5).setDepth(9_200).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: beam, x: 1_400, duration: 1_700, ease: "Sine.easeInOut", onComplete: () => beam.destroy() });
    const wash = this.add.rectangle(672, 384, 1344, 768, 0xff2244, 0).setDepth(9_150).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: wash, alpha: 0.16, duration: 500, yoyo: true, repeat: 3, onComplete: () => wash.destroy() });
    this.nova.feel("alarmed", 3_000);
    // The intelligence behind the scan shows itself, across the platform.
    this.time.delayedCall(500, () => this.auditorAppear());
    this.time.delayedCall(7_500, () => {
      if (this.auditor && !this.auditor.court) this.auditorLeave(false);
    });
    // It lingers on NOVA.
    this.time.delayedCall(2_200, () => {
      const ring = this.add.circle(this.nova.x, this.nova.core.y, 20).setStrokeStyle(3, 0xff3355, 1).setDepth(9_200);
      this.tweens.add({ targets: ring, radius: 70, alpha: 0, duration: 700, repeat: 2, onComplete: () => ring.destroy() });
    });
  }

  private auditor: {
    figure: Phaser.GameObjects.Image;
    parts: Phaser.GameObjects.GameObject[];
    at: Point;
    /** True in the plaza, where it has come to argue. */
    court: boolean;
  } | null = null;
  private courtSent = "";

  /**
   * The Auditor shows itself: a figure of red light, the height of a person,
   * standing on the ground. In the transit yard it appears behind the scan,
   * and in the plaza, whose boundary it cannot cross in force, it projects
   * itself in to make its challenge. In the hall of judgement it takes the
   * red dais, and NOVA the cyan one facing it.
   */
  private auditorAppear() {
    if (this.auditor || !this.textures.exists("auditor")) return;
    const court = this.room.id === "tribunal";
    const at = court ? COURT.auditor : this.room.id === "plaza" ? { x: 700, y: 520 } : { x: 470, y: 540 };
    const column = this.add.rectangle(at.x, at.y - 400, 70, 800, 0xff3355, 0.5).setDepth(at.y - 1).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: column, scaleX: 0.08, alpha: 0.18, duration: 900, ease: "Cubic.easeOut" });
    const ring = this.add.ellipse(at.x, at.y, 150, 46).setStrokeStyle(3, 0xff3355, 0.9).setDepth(-2).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: ring, scaleX: 1.12, scaleY: 1.12, alpha: 0.45, duration: 800, yoyo: true, repeat: -1 });
    const pool = this.add.image(at.x, at.y, "light").setTint(0xff2244).setBlendMode(Phaser.BlendModes.ADD).setScale(1.5, 0.5).setAlpha(0.55).setDepth(-3);
    // Fully there, and lit, so it reads against the dark.
    const figure = this.add.image(at.x, at.y, "auditor").setOrigin(0.5, 1).setDepth(at.y).setAlpha(0);
    fitHeight(figure, AUDITOR_HEIGHT);
    figure.setFlipX(this.hunter.x > at.x && !court);
    this.tweens.add({ targets: figure, alpha: 1, duration: 500, delay: 200 });
    this.burst(at.x, at.y - 90, 0xff5577, 40);
    if (!useRelic.getState().reducedMotion) this.cameras.main.shake(200, 0.006);
    this.nova.feel("alarmed", 2_400);
    this.hunter.face(at.x - this.hunter.x, at.y - this.hunter.y);
    this.auditor = { figure, parts: [column, ring, pool], at, court };
    if (!court) return;
    // The two of them on their daises, facing each other, with the shopper looking on.
    this.nova.setPosition(COURT.nova.x, COURT.nova.y);
    this.nova.send(COURT.nova);
    const mine = this.add.ellipse(COURT.nova.x, COURT.nova.y, 150, 46).setStrokeStyle(3, 0x5af0ff, 0.9).setDepth(-2).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: mine, scaleX: 1.12, scaleY: 1.12, alpha: 0.45, duration: 800, yoyo: true, repeat: -1 });
    this.auditor.parts.push(mine);
    this.hunter.face(0, -1);
    const camera = this.cameras.main;
    camera.stopFollow();
    camera.pan(700, 410, 700, "Sine.easeInOut");
  }

  private auditorLeave(conceded: boolean) {
    const { auditor } = this;
    if (!auditor) return;
    this.auditor = null;
    this.courtSent = "";
    this.courtVolley?.remove();
    this.courtVolley = null;
    this.tweens.killTweensOf(auditor.figure);
    if (auditor.court) {
      if (conceded && this.textures.exists("auditor-yield")) {
        auditor.figure.setTexture("auditor-yield");
        fitHeight(auditor.figure, AUDITOR_HEIGHT);
      }
      this.nova.feel(conceded ? "celebrating" : "skeptical", 2_600);
    }
    this.tweens.add({
      targets: [auditor.figure, ...auditor.parts],
      alpha: 0,
      duration: 800,
      delay: auditor.court && conceded ? 900 : 100,
      onComplete: () => {
        auditor.figure.destroy();
        for (const part of auditor.parts) part.destroy();
        // The hearing is over: back to the plaza, where it was called.
        if (auditor.court) this.transport("plaza", "parked");
      },
    });
  }

  /** A flash of gold, and everyone is somewhere else. */
  private transport(room: RoomId, entry: string) {
    if (this.leaving) return;
    this.leaving = true;
    const camera = this.cameras.main;
    this.burst(this.hunter.x, this.hunter.y - 50, 0xffd27a, 50);
    this.burst(this.nova.x, this.nova.core.y, 0xffd27a, 30);
    if (!useRelic.getState().reducedMotion) camera.shake(300, 0.006);
    camera.fadeOut(450, 255, 236, 190);
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.restart({ room, entry }));
  }

  private courtVolley: Phaser.Time.TimerEvent | null = null;

  /**
   * Whoever is speaking in the hall attacks while they speak, in their own
   * manner, and the attack lands as hard as the evidence behind the
   * statement is solid. NOVA throws arcs of cyan light; the Auditor, forked
   * red lightning.
   */
  private courtSpeak(side: "nova" | "auditor" | null, weight = 2) {
    const { auditor } = this;
    if (!auditor?.court) return;
    // Whoever is listening is told again where the two are standing.
    this.courtSent = "";
    this.courtVolley?.remove();
    this.courtVolley = null;
    const pose = side === "auditor" && this.textures.exists("auditor-strike") ? "auditor-strike" : "auditor";
    if (auditor.figure.texture.key !== pose) {
      auditor.figure.setTexture(pose);
      fitHeight(auditor.figure, AUDITOR_HEIGHT);
    }
    this.nova.feel(side === "nova" ? "beam" : "idle", side === "nova" ? 0 : 1);
    this.nova.glance(false, 600_000);
    if (!side) return;
    const strength = Phaser.Math.Clamp(Math.round(weight), 1, 3);
    const fire = () => {
      if (!this.auditor?.court) return;
      if (side === "nova") this.novaArc(strength);
      else this.auditorLightning(strength);
    };
    this.time.delayedCall(350, fire);
    this.courtVolley = this.time.addEvent({ delay: 1_700, loop: true, startAt: -350, callback: fire });
  }

  /** NOVA's: a bright arc of cyan light thrown high across the floor, with motes riding it. */
  private novaArc(strength: number) {
    const { auditor } = this;
    if (!auditor) return;
    const from = { x: this.nova.x + 34, y: this.nova.core.y + 4 };
    const to = { x: auditor.at.x - 8, y: auditor.at.y - AUDITOR_HEIGHT * 0.6 };
    const curve = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(from.x, from.y),
      new Phaser.Math.Vector2((from.x + to.x) / 2, Math.min(from.y, to.y) - 150 - strength * 20),
      new Phaser.Math.Vector2(to.x, to.y),
    );
    const points = curve.getPoints(40);
    const arc = this.add.graphics().setDepth(9_150).setBlendMode(Phaser.BlendModes.ADD);
    const head = this.add.image(from.x, from.y, "light").setTint(0x9ff6ff).setBlendMode(Phaser.BlendModes.ADD).setScale(0.3 + strength * 0.08).setDepth(9_151);
    this.burst(from.x, from.y, 0x9ff6ff, 8);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 430,
      ease: "Sine.easeIn",
      onUpdate: (tween) => {
        const reached = Math.max(2, Math.round((tween.getValue() ?? 0) * points.length));
        // The tail fades behind the head.
        const tail = Math.max(0, reached - 22);
        arc.clear();
        arc.lineStyle(5 + strength * 3, 0x5af0ff, 0.5).strokePoints(points.slice(tail, reached));
        arc.lineStyle(2, 0xffffff, 1).strokePoints(points.slice(tail, reached));
        const tip = points[reached - 1];
        head.setPosition(tip.x, tip.y);
      },
      onComplete: () => {
        head.destroy();
        this.tweens.add({ targets: arc, alpha: 0, duration: 200, onComplete: () => arc.destroy() });
        this.burst(to.x, to.y, 0x5af0ff, 14 + strength * 10);
        this.burst(to.x, to.y, 0xffffff, 6);
        const ring = this.add.circle(to.x, to.y, 14).setStrokeStyle(3, 0x9ff6ff, 1).setDepth(9_150).setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({ targets: ring, radius: 60 + strength * 18, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
        if (!this.auditor) return;
        // It lands: the Auditor is rocked back and lit.
        const figure = this.auditor.figure;
        figure.setTintFill(0xc8f8ff);
        this.time.delayedCall(90, () => figure.clearTint());
        this.tweens.add({ targets: figure, x: this.auditor.at.x + 6 + strength * 4, duration: 70, yoyo: true, ease: "Quad.easeOut" });
        if (!useRelic.getState().reducedMotion) this.cameras.main.shake(90 + strength * 40, 0.002 + strength * 0.0015);
      },
    });
  }

  /** The Auditor's: forked red lightning from its open palm, exact and sudden. */
  private auditorLightning(strength: number) {
    const { auditor } = this;
    if (!auditor) return;
    const from = { x: auditor.at.x - 78, y: auditor.at.y - AUDITOR_HEIGHT * 0.66 };
    const to = { x: this.nova.x + 6, y: this.nova.core.y };
    const bolt = this.add.graphics().setDepth(9_150).setBlendMode(Phaser.BlendModes.ADD);
    const jagged = (a: Point, b: Point, steps: number, wander: number) => {
      const path: Phaser.Math.Vector2[] = [];
      for (let step = 0; step <= steps; step += 1) {
        const along = step / steps;
        const ends = step === 0 || step === steps ? 0 : 1;
        path.push(
          new Phaser.Math.Vector2(
            a.x + (b.x - a.x) * along + (Math.random() - 0.5) * wander * 0.5 * ends,
            a.y + (b.y - a.y) * along + (Math.random() - 0.5) * wander * ends,
          ),
        );
      }
      return path;
    };
    const strike = () => {
      bolt.clear();
      const main = jagged(from, to, 13, 46);
      bolt.lineStyle(5 + strength * 3, 0xff2244, 0.55).strokePoints(main);
      bolt.lineStyle(2.5, 0xffd0d8, 1).strokePoints(main);
      // Forks, which find nothing.
      for (let fork = 0; fork < 1 + strength; fork += 1) {
        const root = main[3 + Math.floor(Math.random() * 8)];
        const reach = 50 + Math.random() * 70;
        const angle = Math.PI * (0.55 + Math.random() * 0.9);
        const end = { x: root.x + Math.cos(angle) * reach, y: root.y + Math.sin(angle) * reach * 0.8 };
        bolt.lineStyle(2, 0xff5577, 0.8).strokePoints(jagged(root, end, 5, 22));
      }
    };
    strike();
    this.burst(from.x, from.y, 0xff5577, 10);
    this.time.addEvent({ delay: 55, repeat: 5, callback: strike });
    this.tweens.add({ targets: bolt, alpha: 0, delay: 330, duration: 180, onComplete: () => bolt.destroy() });
    emit({ type: "SECURITY_SHOT" });
    this.time.delayedCall(60, () => {
      this.burst(to.x, to.y, 0xff3355, 14 + strength * 10);
      const ring = this.add.circle(to.x, to.y, 14).setStrokeStyle(3, 0xff5577, 1).setDepth(9_150).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: ring, radius: 60 + strength * 18, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
      // It lands: NOVA is knocked back along the dais, and drifts to her place again.
      this.nova.x -= 10 + strength * 8;
      this.nova.flash(110);
      if (!useRelic.getState().reducedMotion) this.cameras.main.shake(90 + strength * 40, 0.002 + strength * 0.0015);
    });
  }

  /** Tells the page where the two of them are standing, so their words can be put over their heads. */
  private reportCourt() {
    const { auditor } = this;
    if (!auditor?.court) return;
    // The camera says which point of the world is under two points of the
    // canvas; everything between follows, whatever the zoom or resolution.
    const camera = this.cameras.main;
    const canvas = this.game.canvas;
    const rect = canvas.getBoundingClientRect();
    const span = 1_000;
    const near = camera.getWorldPoint(0, 0);
    const far = camera.getWorldPoint(span, span);
    if (far.x === near.x || far.y === near.y) return;
    const x = (worldX: number) => Math.round((((worldX - near.x) / (far.x - near.x)) * span * rect.width) / canvas.width);
    const y = (worldY: number) => Math.round((((worldY - near.y) / (far.y - near.y)) * span * rect.height) / canvas.height);
    const layout = {
      nova: { x: x(this.nova.x), top: y(this.nova.core.y - 62), feet: y(this.nova.y + 16) },
      auditor: { x: x(auditor.at.x), top: y(auditor.at.y - AUDITOR_HEIGHT - 16), feet: y(auditor.at.y + 16) },
    };
    const key = JSON.stringify(layout);
    if (key === this.courtSent) return;
    this.courtSent = key;
    emit({ type: "COURT_LAYOUT", ...layout });
  }

  private ambushDrones: Phaser.GameObjects.Image[] = [];
  private ambushTimer: Phaser.Time.TimerEvent | null = null;
  private ambushPhase: "none" | "surrounded" = "none";
  private ambushStrikes: { x: number; y: number; born: number }[] = [];
  private ambushShotAt = 0;
  private ambushRing: { foe: Phaser.GameObjects.Image; shade: Phaser.GameObjects.Ellipse }[] = [];

  /** True once NOVA has taken her shot (or had nothing to take it at): the hovercraft can be boarded. */
  private zapDone = false;

  /**
   * NOVA cannot fight her way out either, but she can bring down one, and
   * she makes a moment of it. Everything holds: the firing stops, the camera
   * closes in on her and the drone she has picked, a ring of light gathers
   * round her, and she lets go one long bolt. The drone breaks apart and
   * throws a treasure, which hangs in the air and then flies to the hunter.
   * What the player picks from it is the first thing NOVA learns about the
   * request.
   */
  private novaZap() {
    if (this.ambushPhase === "none" || this.room.id !== "transit") return;
    // Something else has the stage: she waits her turn, so the way out is never left shut.
    if (this.cutscene) {
      this.time.delayedCall(400, () => this.novaZap());
      return;
    }
    const landed = this.ambushRing.filter((item) => item.foe.active);
    if (!landed.length) {
      this.zapDone = true;
      return;
    }
    const target = landed.sort((a, b) => distance(a.foe, this.nova) - distance(b.foe, this.nova))[0];
    const { foe, shade } = target;
    const at = { x: foe.x, y: foe.y - foe.displayHeight * 0.5 };
    const still = useRelic.getState().reducedMotion;
    const camera = this.cameras.main;
    const zoom = camera.zoom;

    // Everything holds for her.
    this.cutscene = true;
    this.goal = null;
    this.tweens.killTweensOf([foe, shade]);
    this.hunter.face(at.x - this.hunter.x, at.y - this.hunter.y);
    useRelic.getState().say("alarmed", "Too many to fight. But I can take one. Watch this, Commander.");
    camera.stopFollow();
    camera.pan((this.nova.x + at.x) / 2, (this.nova.core.y + at.y) / 2, 450, "Sine.easeInOut");
    camera.zoomTo(zoom * 1.22, 500, "Sine.easeInOut");

    // She marks it: rings closing on the drone.
    const mark = this.add.circle(at.x, at.y, 90).setStrokeStyle(4, 0x5af0ff, 1).setDepth(9_160).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: mark, radius: 26, duration: 700, ease: "Cubic.easeIn" });
    const cross = this.add.graphics().setDepth(9_160).setBlendMode(Phaser.BlendModes.ADD);
    cross.lineStyle(2, 0x5af0ff, 0.9);
    cross.lineBetween(at.x - 60, at.y, at.x - 22, at.y).lineBetween(at.x + 22, at.y, at.x + 60, at.y);
    cross.lineBetween(at.x, at.y - 60, at.x, at.y - 22).lineBetween(at.x, at.y + 22, at.x, at.y + 60);

    // And gathers herself: light drawn in round her.
    this.nova.feel("beam", 2_600);
    this.nova.glance(at.x < this.nova.x, 2_600);
    const core = this.nova.core;
    const charge = this.add.image(core.x, core.y, "light").setTint(0x9ff6ff).setBlendMode(Phaser.BlendModes.ADD).setScale(0.2).setDepth(9_150);
    this.tweens.add({ targets: charge, scale: 1.5, duration: 760, ease: "Quad.easeIn" });
    const halo = this.add.circle(core.x, core.y, 130).setStrokeStyle(3, 0x9ff6ff, 0.9).setDepth(9_150).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: halo, radius: 18, duration: 760, ease: "Cubic.easeIn" });
    const draw = this.add.particles(core.x, core.y, "spark", {
      lifespan: 500,
      speed: { min: -260, max: -140 },
      emitZone: { type: "edge", source: new Phaser.Geom.Circle(0, 0, 120), quantity: 28 } as Phaser.Types.GameObjects.Particles.ParticleEmitterConfig["emitZone"],
      scale: { start: 0.9, end: 0 },
      tint: [0x5af0ff, 0xffffff],
      blendMode: Phaser.BlendModes.ADD,
      frequency: 22,
    });
    draw.setDepth(9_150);

    // The bolt: long, bright and unmistakable.
    this.time.delayedCall(800, () => {
      draw.destroy();
      halo.destroy();
      const from = this.nova.core;
      const beam = this.add.graphics().setDepth(9_170).setBlendMode(Phaser.BlendModes.ADD);
      const fire = () => {
        const wobble = () => (Math.random() - 0.5) * 8;
        beam.clear();
        beam.lineStyle(26, 0x5af0ff, 0.28).lineBetween(from.x, from.y, at.x, at.y);
        beam.lineStyle(12, 0x9ff6ff, 0.7).lineBetween(from.x, from.y + wobble(), at.x, at.y + wobble());
        beam.lineStyle(4, 0xffffff, 1).lineBetween(from.x, from.y, at.x, at.y);
        this.burst(at.x, at.y, 0x9ff6ff, 6);
      };
      fire();
      this.time.addEvent({ delay: 45, repeat: 10, callback: fire });
      camera.flash(220, 150, 235, 255);
      if (!still) camera.shake(520, 0.01);
      foe.setTintFill(0xffffff);
      this.tweens.add({ targets: foe, x: foe.x + 6, duration: 40, yoyo: true, repeat: 5 });
      emit({ type: "SECURITY_SHOT" });

      // It comes apart.
      this.time.delayedCall(520, () => {
        beam.destroy();
        charge.destroy();
        mark.destroy();
        cross.destroy();
        this.burst(at.x, at.y, 0x5af0ff, 80);
        this.burst(at.x, at.y, 0xffbe5c, 60);
        this.burst(at.x, at.y, 0xffffff, 30);
        for (const [index, reach] of [150, 240].entries()) {
          const wave = this.add.circle(at.x, at.y, 20).setStrokeStyle(5 - index * 2, index ? 0xffbe5c : 0x9ff6ff, 1).setDepth(9_160).setBlendMode(Phaser.BlendModes.ADD);
          this.tweens.add({ targets: wave, radius: reach, alpha: 0, duration: 520 + index * 160, onComplete: () => wave.destroy() });
        }
        camera.flash(160, 255, 220, 150);
        if (!still) camera.shake(380, 0.018);
        emit({ type: "ENEMY_DESTROYED", kind: "drone" });
        this.ambushRing = this.ambushRing.filter((item) => item !== target);
        this.ambushDrones = this.ambushDrones.filter((item) => item !== foe);
        foe.destroy();
        shade.destroy();
        this.nova.feel("celebrating", 2_400);
        useRelic.getState().say("celebrating", "One fewer. And it dropped something. Take a look, quickly.");

        // What it threw hangs in the air for a moment, then comes to the hunter.
        const gem = this.add.image(at.x, at.y, this.textures.exists("treasure") ? "treasure" : "spark").setDepth(9_200).setScale(0.01);
        const glow = this.add.image(at.x, at.y, "light").setTint(0xffbe5c).setBlendMode(Phaser.BlendModes.ADD).setScale(0.9).setDepth(9_199);
        const size = 84 / Math.max(1, gem.height);
        this.tweens.add({ targets: gem, scale: size, y: at.y - 46, duration: 420, ease: "Back.easeOut" });
        this.tweens.add({ targets: glow, y: at.y - 46, duration: 420 });
        this.time.delayedCall(900, () => {
          this.tweens.add({ targets: glow, alpha: 0, duration: 500, onComplete: () => glow.destroy() });
          this.tweens.add({
            targets: gem,
            x: this.hunter.x,
            y: this.hunter.y - 70,
            scale: size * 0.6,
            duration: 600,
            ease: "Cubic.easeIn",
            onComplete: () => {
              gem.destroy();
              this.burst(this.hunter.x, this.hunter.y - 70, 0xffbe5c, 30);
              camera.zoomTo(zoom, 500, "Sine.easeInOut");
              camera.startFollow(this.hunter, true, 0.08, 0.08, 0, 40);
              // The player has the controls again, and the way out is open.
              this.cutscene = false;
              this.zapDone = true;
              this.offerTreasure(0);
            },
          });
        });
      });
    });
  }

  /** Put the treasure's three cards up, once they have been written. */
  private offerTreasure(tries: number) {
    if (this.ambushPhase === "none" || this.cutscene || this.room.id !== "transit") return;
    const state = useRelic.getState();
    const { attune } = state;
    if (attune.status === "failed") void state.retryAttunement();
    if (attune.status === "ready" && attune.round && !state.panel) {
      state.offerAttunement(true);
      state.say("scanning", attune.round.line);
      emit({ type: "ATTUNE_ROUND", index: attune.round.index });
      state.setPanel("trove");
      return;
    }
    // Not written yet: a little longer, then it is left for the chase.
    if (tries < 30) this.time.delayedCall(250, () => this.offerTreasure(tries + 1));
  }

  /**
   * The ambush cannot be fought. Gunships fill the air, containment units and
   * drones land on every side and close in, and all of them fire: a hail of
   * shots around the hunter, and marked shots where they stand. Nothing here
   * can be struck. The one thing to do is reach the hovercraft.
   */
  private ambush() {
    if (this.ambushTimer) return;
    this.ambushPhase = "surrounded";
    this.ambushStrikes = [];
    this.ambushRing = [];
    this.zapDone = false;
    this.ambushShotAt = 0;
    useRelic.setState({ health: 6 });
    useRelic.getState().setWayOut(true);
    const still = useRelic.getState().reducedMotion;

    // Gunships overhead.
    for (const [index, at] of [
      { x: 210, y: 300 },
      { x: 430, y: 210 },
      { x: 690, y: 170 },
      { x: 950, y: 220 },
      { x: 1180, y: 300 },
    ].entries()) {
      const drone = this.add.image(at.x, -80, "drone").setDepth(8_900).setTint(0xffc8c0);
      fitHeight(drone, 84);
      this.tweens.add({ targets: drone, y: at.y, duration: 800, delay: index * 160, ease: "Back.easeOut" });
      this.tweens.add({ targets: drone, y: at.y - 12, duration: 900, delay: 1_200 + index * 200, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      this.ambushDrones.push(drone);
    }
    // Searchlights, sweeping the platform.
    for (const [index, sweep] of [
      { from: { x: 260, y: 520 }, to: { x: 980, y: 650 } },
      { from: { x: 1180, y: 520 }, to: { x: 520, y: 440 } },
      { from: { x: 700, y: 400 }, to: { x: 760, y: 700 } },
    ].entries()) {
      const pool = this.add
        .image(sweep.from.x, sweep.from.y, "light")
        .setTint(0xff2244)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(1.7, 0.6)
        .setAlpha(0)
        .setDepth(-3);
      this.tweens.add({ targets: pool, alpha: 0.5, duration: 600, delay: 400 });
      this.tweens.add({ targets: pool, x: sweep.to.x, y: sweep.to.y, duration: 3_000 + index * 700, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    }
    this.cameras.main.flash(260, 255, 60, 80);

    // The ring on the ground. Each lands at the edge of the platform and
    // walks in. The side toward the hovercraft is the only gap.
    const centre = { x: this.hunter.x, y: this.hunter.y };
    const ring: { x: number; y: number; unit: boolean }[] = [
      { x: 300, y: 470, unit: true },
      { x: 520, y: 400, unit: false },
      { x: 760, y: 410, unit: false },
      { x: 420, y: 600, unit: false },
      { x: 600, y: 735, unit: true },
      { x: 930, y: 735, unit: false },
      { x: 1150, y: 700, unit: false },
      { x: 1260, y: 560, unit: false },
    ];
    for (const [index, at] of ring.entries()) {
      this.time.delayedCall(500 + index * 230, () => {
        if (this.room.id !== "transit") return;
        const foe = this.add.image(at.x, at.y - 600, at.unit ? "sentinel" : "drone").setOrigin(0.5, 1).setDepth(at.y);
        fitHeight(foe, at.unit ? 230 : 66);
        if (!at.unit) foe.setTint(0xffb0a8);
        foe.setFlipX(at.x > centre.x);
        const shade = this.add.ellipse(at.x, at.y, at.unit ? 170 : 60, at.unit ? 44 : 18, 0x000000, 0.45).setDepth(-1);
        this.tweens.add({
          targets: foe,
          y: at.y,
          duration: at.unit ? 480 : 360,
          ease: "Cubic.easeIn",
          onComplete: () => {
            if (at.unit) {
              if (!still) this.cameras.main.shake(360, 0.014);
              emit({ type: "GUARDIAN_SLAM" });
            }
            this.burst(at.x, at.y, 0xff5577, at.unit ? 50 : 14);
            const flare = this.add.ellipse(at.x, at.y, 40, 16).setStrokeStyle(4, 0xff4466, 1).setDepth(-2);
            this.tweens.add({ targets: flare, scaleX: at.unit ? 8 : 4, scaleY: at.unit ? 8 : 4, alpha: 0, duration: 600, onComplete: () => flare.destroy() });
            // Closing in, slowly, and stopping short: there is still time to run.
            const gap = Math.hypot(at.x - centre.x, at.y - centre.y);
            const stop = at.unit ? 250 : 170;
            const along = Math.max(0, (gap - stop) / gap);
            const to = { x: at.x + (centre.x - at.x) * along, y: at.y + (centre.y - at.y) * along };
            this.tweens.add({ targets: [foe, shade], x: to.x, duration: 9_000, ease: "Sine.easeOut" });
            this.tweens.add({ targets: foe, y: to.y, duration: 9_000, ease: "Sine.easeOut", onUpdate: () => foe.setDepth(foe.y) });
            this.tweens.add({ targets: shade, y: to.y, duration: 9_000, ease: "Sine.easeOut" });
          },
        });
        this.ambushDrones.push(foe);
        if (!at.unit) this.ambushRing.push({ foe, shade });
      });
    }
    // The first treasure is written while they close in, and NOVA brings one
    // of them down for it before the hunter boards.
    void useRelic.getState().beginAttunement();
    // As soon as they have all landed, before the hunter has had time to run.
    this.time.delayedCall(2_700, () => this.novaZap());

    // The way out, made plain.
    const craft = this.hovercraft();
    if (craft) {
      const mark = this.add.ellipse(craft.def.x, craft.def.y, 250, 70).setStrokeStyle(3, 0x5af0ff, 0.95).setDepth(craft.def.y - 2);
      mark.setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: mark, scaleX: 1.14, scaleY: 1.14, alpha: 0.4, duration: 620, yoyo: true, repeat: -1 });
      craft.extras.push(mark);
    }

    // Marked shots, where the hunter is standing. Keep moving.
    this.ambushTimer = this.time.addEvent({
      delay: AMBUSH_SHOT_MS,
      startAt: -1_600,
      loop: true,
      callback: () => {
        if (this.cutscene || useRelic.getState().panel) return;
        this.ambushStrikes.push({ x: this.hunter.x, y: this.hunter.y, born: this.time.now });
      },
    });
  }

  /** One of them fires: a bolt from wherever it is to a point on the ground. */
  private ambushBolt(to: Point, heavy: boolean) {
    const from = Phaser.Utils.Array.GetRandom(this.ambushDrones);
    if (from) {
      const height = from.displayHeight * (from.originY === 1 ? 0.6 : -0.2);
      const bolt = this.add.graphics().setDepth(9_100).setBlendMode(Phaser.BlendModes.ADD);
      bolt.lineStyle(heavy ? 6 : 4, 0xff4466, 0.95).lineBetween(from.x, from.y - height, to.x, to.y);
      bolt.lineStyle(2, 0xffffff, 1).lineBetween(from.x, from.y - height, to.x, to.y);
      this.tweens.add({ targets: bolt, alpha: 0, duration: 180, onComplete: () => bolt.destroy() });
    }
    this.burst(to.x, to.y, 0xff8866, heavy ? 18 : 9);
    const scorch = this.add.ellipse(to.x, to.y, heavy ? 70 : 40, heavy ? 26 : 15, 0xff5533, 0.5).setDepth(-3).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: scorch, alpha: 0, duration: 1_000, onComplete: () => scorch.destroy() });
    emit({ type: "SECURITY_SHOT" });
  }

  /** The hail of fire and the marked shots. Runs every frame of the ambush. */
  private runAmbush(time: number) {
    // The firing holds while the player is looking at a treasure.
    if (this.ambushPhase === "none" || this.cutscene || useRelic.getState().panel) return;
    // The hail: all around the hunter, never on them.
    if (time >= this.ambushShotAt && this.ambushDrones.length > 4) {
      this.ambushShotAt = time + 170 + Math.random() * 160;
      const angle = Math.random() * Math.PI * 2;
      const reach = 70 + Math.random() * 170;
      this.ambushBolt({ x: this.hunter.x + Math.cos(angle) * reach, y: this.hunter.y + Math.sin(angle) * reach * 0.55 }, false);
    }
    const radius = { x: 74, y: 38 };
    const fuse = 950;
    this.ambushStrikes = this.ambushStrikes.filter((strike) => {
      const age = (time - strike.born) / fuse;
      if (age < 1) {
        // The warning: a red ring that fills as the shot comes.
        this.marks.fillStyle(0xff3355, 0.14 + age * 0.22).fillEllipse(strike.x, strike.y, radius.x * 2, radius.y * 2);
        this.marks.lineStyle(3, 0xff3355, 0.95).strokeEllipse(strike.x, strike.y, radius.x * 2, radius.y * 2);
        this.marks.fillStyle(0xff7788, 0.35).fillEllipse(strike.x, strike.y, radius.x * 2 * age, radius.y * 2 * age);
        return true;
      }
      this.ambushBolt(strike, true);
      if (!useRelic.getState().reducedMotion) this.cameras.main.shake(110, 0.006);
      // It hurts, and throws the hunter aside, but this is a chase and not a
      // place to be beaten: the last of their health is left alone.
      if (inEllipse(this.hunter.x, this.hunter.y, strike.x, strike.y, radius.x, radius.y) && useRelic.getState().health > 1) {
        this.harm(1, strike, time);
      }
      return false;
    });
  }

  /** The hunter gets on. The stage's lines play, then the escape begins. */
  private board(craft: Thing) {
    if (this.cutscene) return;
    this.cutscene = true;
    this.goal = null;
    useRelic.getState().setHint("");
    const { def } = craft;
    this.tweens.add({ targets: this.hunter, alpha: 0, x: def.x - 10, y: def.y - 4, duration: 320 });
    this.time.delayedCall(300, () => {
      craft.sprite?.setTexture("hovercraft-ridden");
      if (craft.sprite) fitHeight(craft.sprite, (def.h ?? 150) * 1.12);
      this.tweens.killTweensOf(craft.sprite!);
      this.tweens.add({ targets: craft.sprite, y: def.y - 30, duration: 700, ease: "Back.easeOut" });
      this.burst(def.x - 60, def.y - 10, 0x5af0ff, 30);
      this.cameras.main.zoomTo(this.cameras.main.zoom * 1.12, 900, "Sine.easeInOut");
    });
    // NOVA takes her place at its side.
    this.nova.send({ x: def.x + 110, y: def.y + 6 });
    this.nova.feel("beam", 0);
    emit({ type: "HOVERCRAFT_BOARDED" });
  }

  /** The Keeper comes out to meet them. */
  private keeperApproach() {
    const keeper = this.things.find((thing) => thing.def.id === "keeper");
    if (!keeper?.sprite) return emit({ type: "KEEPER_ARRIVED" });
    const { def } = keeper;
    keeper.found = true;
    keeper.sprite.setVisible(true).setAlpha(0).setPosition(450, 440);
    this.tweens.add({ targets: keeper.sprite, alpha: 1, duration: 500 });
    this.tweens.add({
      targets: keeper.sprite,
      x: def.x,
      y: def.y,
      duration: 2_400,
      ease: "Sine.easeInOut",
      onUpdate: () => keeper.sprite!.setDepth(keeper.sprite!.y),
      onComplete: () => emit({ type: "KEEPER_ARRIVED" }),
    });
    this.hunter.face(def.x - this.hunter.x, def.y - this.hunter.y);
    this.cameras.main.pan((def.x + this.hunter.x) / 2, (def.y + this.hunter.y) / 2 - 20, 2_000, "Sine.easeInOut");
    this.cameras.main.stopFollow();
    this.time.delayedCall(2_400, () => this.cameras.main.startFollow(this.hunter, true, 0.04, 0.04, 0, 40));
  }

  /**
   * Bring the hunter and NOVA into the room. In full this is the first
   * arrival: the hunter appears on a pulse of light, a cyan sphere forms
   * beside them, and NOVA's body assembles around it.
   */
  private playArrival(full: boolean) {
    const { hunter, nova } = this;
    const camera = this.cameras.main;
    const pulse = this.add.ellipse(hunter.x, hunter.y, 60, 24).setStrokeStyle(4, 0x5af0ff, 1).setDepth(-2);
    pulse.setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: pulse, scaleX: 9, scaleY: 9, alpha: 0, duration: 900, ease: "Cubic.easeOut", onComplete: () => pulse.destroy() });
    this.tweens.add({ targets: hunter, alpha: 1, duration: full ? 700 : 300 });
    emit({ type: "HUNTER_ARRIVED" });
    if (!full) {
      nova.setVisible(true).setAlpha(1);
      return;
    }

    this.cutscene = true;
    hunter.face(0, 1);
    const settled = camera.zoom;
    camera.setZoom(settled * 1.3);
    this.tweens.add({ targets: camera, zoom: settled, duration: 2_200, ease: "Sine.easeOut" });

    this.time.delayedCall(1_000, () => {
      emit({ type: "NOVA_ASSEMBLING" });
      const at = nova.core;
      // The light is the orb from the other side: the same cyan.
      const sphere = this.add.image(at.x, at.y, "light").setTint(0x5af0ff).setBlendMode(Phaser.BlendModes.ADD).setScale(0).setDepth(9_100);
      this.tweens.add({ targets: sphere, scale: 0.85, duration: 600, ease: "Back.easeOut" });
      const ring = this.add.circle(at.x, at.y, 30).setStrokeStyle(2, 0x9ff6ff, 0.9).setDepth(9_100);
      this.tweens.add({ targets: ring, angle: 360, scale: 1.4, duration: 1_300, onComplete: () => ring.destroy() });
      // Pieces of her shell fly in from all sides.
      for (let piece = 0; piece < 18; piece += 1) {
        const angle = (piece / 18) * Math.PI * 2 + Math.random() * 0.4;
        const far = 150 + Math.random() * 90;
        const shard = this.add
          .rectangle(at.x + Math.cos(angle) * far, at.y + Math.sin(angle) * far * 0.8, 10 + Math.random() * 12, 5 + Math.random() * 6, 0xe8ecff)
          .setStrokeStyle(1, 0x5af0ff)
          .setRotation(Math.random() * 6)
          .setAlpha(0)
          .setDepth(9_110);
        this.tweens.add({
          targets: shard,
          x: at.x,
          y: at.y,
          alpha: { from: 0, to: 1 },
          rotation: shard.rotation + 4,
          scale: 0.4,
          duration: 620,
          delay: 250 + piece * 34,
          ease: "Cubic.easeIn",
          onComplete: () => shard.destroy(),
        });
      }
      this.time.delayedCall(1_350, () => {
        nova.setVisible(true).setAlpha(0).setScale(0.35);
        this.tweens.add({ targets: nova, alpha: 1, scale: 1, duration: 520, ease: "Back.easeOut" });
        this.tweens.add({ targets: sphere, scale: 0.2, alpha: 0, duration: 700, onComplete: () => sphere.destroy() });
        this.burst(at.x, at.y, 0x5af0ff, 34);
        camera.flash(220, 120, 230, 255);
        // She looks about, then at the hunter.
        nova.feel("alarmed", 1_500);
        nova.glance(true, 800);
        this.time.delayedCall(800, () => nova.glance(false, 800));
        this.time.delayedCall(1_700, () => {
          this.cutscene = false;
          emit({ type: "NOVA_MATERIALIZED" });
        });
      });
    });
  }

  private makeHintBadge() {
    const mark = this.add.triangle(0, 0, -11, -9, 11, -9, 0, 10, 0x5af0ff, 0.95).setStrokeStyle(2, 0xe6f6ff);
    const badge = this.add.container(0, 0, [mark]).setDepth(9_600).setVisible(false);
    this.tweens.add({ targets: mark, y: 6, duration: 520, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    return badge;
  }

  private fitCamera() {
    const zoom = Phaser.Math.Clamp(this.scale.height / VIEW_HEIGHT, 0.9, 2.4);
    // Never show past the edge of the painting on a very wide window.
    this.cameras.main.setZoom(Math.max(zoom, this.scale.width / 1344));
  }

  /** NOVA's first words in a room, once per expedition. */
  private arrive() {
    const state = useRelic.getState();
    const once = (key: string, mood: Parameters<Nova["feel"]>[0], line: string) => {
      const id = `${state.expedition?.id ?? "none"}:${key}`;
      if (RoomScene.spoken.has(id)) return;
      RoomScene.spoken.add(id);
      this.time.delayedCall(700, () => {
        this.nova.feel(mood, 3_000);
        useRelic.getState().say(mood, line);
      });
    };
    // During the opening NOVA's lines come from its script, not from the room.
    if (state.stage !== "NEON_MODE_ACTIVE") return;
    if (this.room.id === "plaza" && !state.expedition && state.expeditionsCompleted) {
      once(`home-${state.expeditionsCompleted}`, "idle", "Back at the festival. The gold portal will take us out again whenever you're ready.");
    } else if (this.room.id === "guild" && !state.expedition) {
      once("guild", "idle", "The Guild hall. The board lets you choose an expedition, and the Vault keeps what we bring back.");
    } else if (this.room.id === "lab-a") {
      state.mark({ entered: true });
      once("lab-a", "idle", "This place hasn't drawn power in about 170 years. Naturally, I want to know what woke it. There's an energy node past that steam.");
    } else if (this.room.id === "lab-b") {
      once(
        "lab-b",
        "skeptical",
        state.progress.powered
          ? "Power's up. The chamber door is open."
          : "The second node is behind that fence. Press F and I'll reach it for you.",
      );
    } else if (this.room.id === "arena" && !state.progress.guardianDown) {
      once("arena", "alarmed", "That is a Sentinel Guardian. When the red circle appears, dash clear, then strike while it recovers.");
    }
  }

  private static spoken = new Set<string>();

  // -------------------------------------------------------------------------
  // The frame
  // -------------------------------------------------------------------------

  private locked() {
    const state = useRelic.getState();
    return this.cutscene || this.leaving || state.panel !== null || !ON_FOOT.includes(state.stage);
  }

  update(time: number, delta: number) {
    const state = useRelic.getState();
    const calm = state.reducedMotion;
    const locked = this.locked();
    const typing = document.activeElement instanceof HTMLInputElement;

    let moving = false;
    if (!locked && !typing) {
      const { keys } = this;
      let dx = Number(keys.right.isDown || keys.d.isDown) - Number(keys.left.isDown || keys.a.isDown);
      let dy = Number(keys.down.isDown || keys.s.isDown) - Number(keys.up.isDown || keys.w.isDown);
      const length = Math.hypot(dx, dy);
      if (length) {
        dx /= length;
        dy /= length;
      }

      if (Phaser.Input.Keyboard.JustDown(keys.dash) && time >= this.dashReady) {
        this.dashDir = length ? { x: dx, y: dy } : { ...this.hunter.facing };
        this.dashLeft = DASH_MS;
        this.dashReady = time + DASH_COOLDOWN_MS;
        state.useAbility("dash", DASH_COOLDOWN_MS);
        emit({ type: "PLAYER_DASHED" });
      }
      if (this.dashLeft > 0) {
        this.dashLeft -= delta;
        this.step(this.hunter, (this.dashDir.x * DASH_SPEED * delta) / 1_000, (this.dashDir.y * DASH_SPEED * delta) / 1_000, BODY);
        this.hunter.face(this.dashDir.x, this.dashDir.y);
        this.ghostClock -= delta;
        if (this.ghostClock <= 0 && !calm) {
          this.ghostClock = 26;
          this.afterimage();
        }
        moving = true;
      } else if (length) {
        // The keyboard takes over from wherever a click was heading.
        this.goal = null;
        this.step(this.hunter, (dx * SPEED * delta) / 1_000, (dy * SPEED * delta) / 1_000, BODY);
        this.hunter.face(dx, dy);
        moving = true;
      } else if (this.goal) {
        moving = this.pursue(delta);
      }

      if (Phaser.Input.Keyboard.JustDown(keys.board)) {
        const craft = this.hovercraft();
        if (craft && this.usable(craft)) this.goal = { x: craft.def.x, y: craft.def.y, thing: craft, stalled: 0 };
      }
      if (Phaser.Input.Keyboard.JustDown(keys.blade)) this.swing(this.hunter.facing.x, this.hunter.facing.y);
      if (Phaser.Input.Keyboard.JustDown(keys.vision)) this.vision();
      if (Phaser.Input.Keyboard.JustDown(keys.nova)) this.novaAbility();
    } else if (locked) {
      this.goal = null;
    }

    this.hunter.animate(delta, moving, calm);
    this.hunter.setDepth(this.hunter.y);
    this.hunter.sprite.setAlpha(time < this.graceUntil && Math.floor(time / 70) % 2 ? 0.35 : 1);
    this.nova.follow(delta, this.hunter, calm);
    this.reportCourt();

    if (!this.cutscene) {
      this.runEnemies(time, delta, calm);
      this.runAmbush(time);
      this.runHazards(time, delta);
      this.runPickups();
    }
    this.showHint(locked);
    this.drawDarkness();
  }

  /** Whether a body of this size can stand at a point. */
  private canStand(x: number, y: number, body: number) {
    const { walk, blocks } = this.room;
    // The floor outline is tested at the feet and a little to each side.
    if (!pointInPolygon(x, y, walk) || !pointInPolygon(x - body, y, walk) || !pointInPolygon(x + body, y, walk)) {
      return false;
    }
    for (const block of blocks) if (inRect(x, y, block, body * 0.6)) return false;
    for (const prop of this.props) {
      if (inEllipse(x, y, prop.x, prop.y, prop.rx + body, prop.ry + body * 0.6)) return false;
    }
    for (const thing of this.things) {
      // A shut door is a wall.
      if (thing.def.kind === "door" && !this.doorOpen(thing.def) && Math.abs(x - thing.def.x) < 90 && Math.abs(y - thing.def.y) < 18) {
        return false;
      }
    }
    return true;
  }

  /** Move a body, sliding along whatever it meets. */
  private step(body: { x: number; y: number }, dx: number, dy: number, size: number) {
    // Long steps (a dash) are taken in short ones, so nothing is skipped over.
    const parts = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 8));
    for (let part = 0; part < parts; part += 1) {
      const nx = body.x + dx / parts;
      const ny = body.y + dy / parts;
      if (this.canStand(nx, ny, size)) {
        body.x = nx;
        body.y = ny;
      } else if (this.canStand(nx, body.y, size)) {
        body.x = nx;
      } else if (this.canStand(body.x, ny, size)) {
        body.y = ny;
      } else {
        break;
      }
    }
  }

  // -------------------------------------------------------------------------
  // The mouse
  // -------------------------------------------------------------------------

  private enemyAt(x: number, y: number) {
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const tall = enemy.sprite.displayHeight;
      // Anywhere on its picture, or on the floor just around its feet.
      if (Math.abs(x - enemy.x) < enemy.radius + 24 && y < enemy.y + 26 && y > enemy.y - tall - 10) return enemy;
    }
    return null;
  }

  private thingAt(x: number, y: number) {
    for (const thing of this.things) {
      const { def } = thing;
      if (thing.gone || !thing.found) continue;
      const remoteNode = def.kind === "node" && def.remote && !useRelic.getState().progress.nodes.includes(def.id);
      if (!remoteNode && !this.usable(thing)) continue;
      if (thing.sprite?.visible && thing.sprite.getBounds().contains(x, y)) return thing;
      if (Math.hypot(x - def.x, y - def.y) < 54) return thing;
      // A portal can be clicked on its light as well as at its foot.
      if (def.glowAt && Math.hypot(x - def.glowAt.x, y - def.glowAt.y) < 120 * (def.glowScale ?? 1)) return thing;
    }
    return null;
  }

  private clickAt(x: number, y: number) {
    const enemy = this.enemyAt(x, y);
    if (enemy) {
      this.goal = { x: enemy.x, y: enemy.y, enemy, stalled: 0 };
      return;
    }
    const thing = this.thingAt(x, y);
    if (thing) {
      // The node behind the fence cannot be walked to: NOVA goes.
      if (thing.def.kind === "node" && thing.def.remote) {
        this.goal = null;
        this.novaAbility();
        return;
      }
      this.goal = { x: thing.def.x, y: thing.def.y, thing, stalled: 0 };
      this.ping(thing.def.x, thing.def.y, 0xffe296);
      return;
    }
    this.goal = { x, y, stalled: 0 };
    this.ping(x, y, 0x5af0ff);
  }

  /** A small ring on the floor where a click landed. */
  private ping(x: number, y: number, colour: number) {
    const ring = this.add.ellipse(x, y, 34, 14).setStrokeStyle(2, colour, 0.9).setDepth(-3);
    this.tweens.add({ targets: ring, scaleX: 1.9, scaleY: 1.9, alpha: 0, duration: 420, onComplete: () => ring.destroy() });
  }

  /** Walk toward whatever was clicked, and act on reaching it. Returns whether the hunter moved. */
  private pursue(delta: number) {
    const goal = this.goal;
    if (!goal) return false;
    const pointer = this.input.activePointer;

    if (goal.enemy) {
      if (goal.enemy.dead) {
        this.goal = null;
        return false;
      }
      goal.x = goal.enemy.x;
      goal.y = goal.enemy.y;
      const reach = BLADE_REACH + goal.enemy.radius - 22;
      if (distance(goal, this.hunter) <= reach) {
        this.swing(goal.x - this.hunter.x, goal.y - 30 - (this.hunter.y - 46));
        // One click, one blow. Holding the button keeps striking.
        if (!pointer.leftButtonDown()) this.goal = null;
        return false;
      }
    } else if (goal.thing) {
      const radius = goal.thing.def.radius ?? 60;
      if (!this.usable(goal.thing)) {
        this.goal = null;
        return false;
      }
      if (distance(goal, this.hunter) <= radius * 0.85) {
        const thing = goal.thing;
        this.goal = null;
        this.hunter.face(thing.def.x - this.hunter.x, thing.def.y - this.hunter.y);
        this.use(thing);
        return false;
      }
    } else {
      // Holding the button down keeps walking toward the pointer.
      if (pointer.leftButtonDown()) {
        const point = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
        goal.x = point.x;
        goal.y = point.y;
      }
      if (distance(goal, this.hunter) < 7) {
        this.goal = null;
        return false;
      }
    }

    const gap = distance(goal, this.hunter);
    const stride = Math.min(gap, (SPEED * delta) / 1_000);
    const dx = (goal.x - this.hunter.x) / gap;
    const dy = (goal.y - this.hunter.y) / gap;
    const before = { x: this.hunter.x, y: this.hunter.y };
    this.step(this.hunter, dx * stride, dy * stride, BODY);
    this.hunter.face(dx, dy);
    // Up against something with no way round: stop pushing at it.
    const moved = distance(before, this.hunter);
    goal.stalled = moved < stride * 0.25 ? goal.stalled + delta : 0;
    if (goal.stalled > 320) this.goal = null;
    return moved > 0.05;
  }

  // -------------------------------------------------------------------------
  // Abilities
  // -------------------------------------------------------------------------

  private afterimage() {
    const { sprite } = this.hunter;
    const ghost = this.add
      .image(this.hunter.x, this.hunter.y + sprite.y, sprite.texture.key, sprite.frame.name)
      .setOrigin(sprite.originX, sprite.originY)
      .setScale(sprite.scaleX, sprite.scaleY)
      .setFlipX(sprite.flipX)
      .setTintFill(0x5af0ff)
      .setAlpha(0.55)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(this.hunter.y - 1);
    this.tweens.add({ targets: ghost, alpha: 0, duration: 260, onComplete: () => ghost.destroy() });
  }

  /** Swing the energy blade in a direction. */
  private swing(dx: number, dy: number) {
    const time = this.time.now;
    // There is nothing in the ambush a blade would help with.
    if (time < this.bladeReady || this.locked() || this.ambushPhase !== "none") return;
    this.bladeReady = time + BLADE_COOLDOWN_MS;
    this.hunter.face(dx, dy);
    const { facing } = this.hunter;
    const angle = Math.atan2(facing.y, facing.x);
    const origin = { x: this.hunter.x, y: this.hunter.y - 46 };

    const arc = this.add.graphics({ x: origin.x, y: origin.y }).setDepth(this.hunter.y + 40);
    arc.setBlendMode(Phaser.BlendModes.ADD);
    arc.lineStyle(16, 0x5af0ff, 0.9).beginPath().arc(0, 0, BLADE_REACH * 0.78, angle - BLADE_ARC, angle + BLADE_ARC).strokePath();
    arc.lineStyle(5, 0xffffff, 1).beginPath().arc(0, 0, BLADE_REACH * 0.82, angle - BLADE_ARC * 0.85, angle + BLADE_ARC * 0.85).strokePath();
    arc.setScale(0.55);
    this.tweens.add({ targets: arc, scale: 1.08, alpha: 0, duration: 190, ease: "Cubic.easeOut", onComplete: () => arc.destroy() });
    // A short lunge, so the swing has weight.
    this.step(this.hunter, facing.x * 12, facing.y * 12, BODY);

    let hit = false;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const centre = { x: enemy.x, y: enemy.y - 30 };
      const gap = distance(centre, origin);
      if (gap > BLADE_REACH + enemy.radius) continue;
      const bearing = Math.atan2(centre.y - origin.y, centre.x - origin.x);
      if (gap > enemy.radius && Math.abs(Phaser.Math.Angle.Wrap(bearing - angle)) > BLADE_ARC + 0.25) continue;
      enemy.hurt(1, this.hunter, enemy.kind === "sentinel" ? 260 : 520);
      this.burst(centre.x, centre.y - 10, 0x9ff6ff, 10);
      hit = true;
      if (enemy.dead) this.destroyEnemy(enemy);
    }
    if (hit) this.cameras.main.shake(70, 0.004);
    emit({ type: "PLAYER_ATTACKED", hit });
  }

  /** Relic Vision: a pulse that shows what is hidden and marks what can be used. */
  private vision() {
    const time = this.time.now;
    if (time < this.visionReady) return;
    this.visionReady = time + VISION_COOLDOWN_MS;
    const state = useRelic.getState();
    state.useAbility("vision", VISION_COOLDOWN_MS);
    this.nova.feel("scanning", 1_600);

    const ring = this.add.circle(this.hunter.x, this.hunter.y - 20, 20).setStrokeStyle(5, 0x5af0ff, 1).setDepth(9_100);
    ring.setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: ring, radius: VISION_RADIUS, alpha: 0, duration: 800, ease: "Cubic.easeOut", onComplete: () => ring.destroy() });
    const wash = this.add.rectangle(672, 384, 1344, 768, 0x28dcff, 0.2).setDepth(9_050).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: wash, alpha: 0, duration: 1_500, onComplete: () => wash.destroy() });

    let found = 0;
    for (const thing of this.things) {
      if (thing.gone || distance(thing.def, this.hunter) > VISION_RADIUS) continue;
      if (!thing.found) {
        thing.found = true;
        found += 1;
        thing.sprite?.setVisible(true).setAlpha(0);
        if (thing.sprite) this.tweens.add({ targets: thing.sprite, alpha: 1, duration: 600 });
        this.burst(thing.def.x, thing.def.y - 20, 0xffbe5c, 18);
      }
      // Mark everything usable for a few seconds.
      const mark = this.add.circle(thing.def.x, thing.def.y - 30, 34).setStrokeStyle(2, thing.def.hidden ? 0xffbe5c : 0x5af0ff, 0.9).setDepth(9_100);
      this.tweens.add({ targets: mark, scale: 1.35, alpha: 0, duration: 1_100, repeat: 2, onComplete: () => mark.destroy() });
    }
    emit({ type: "RELIC_VISION_USED", found });
    if (found) state.say("scanning", "There. Someone hid that deliberately, which makes it worth having.");
  }

  /** NOVA's ability: fly to a node the player cannot reach and switch it on. */
  private novaAbility() {
    const time = this.time.now;
    if (time < this.novaReady || this.nova.busy) return;
    const state = useRelic.getState();
    const target = this.things.find(
      (thing) =>
        thing.def.kind === "node" &&
        thing.def.remote &&
        !state.progress.nodes.includes(thing.def.id) &&
        distance(thing.def, this.hunter) < NOVA_REACH,
    );
    this.novaReady = time + NOVA_COOLDOWN_MS;
    state.useAbility("nova", NOVA_COOLDOWN_MS);
    emit({ type: "NOVA_ABILITY_USED", target: target?.def.id ?? null });
    if (!target) {
      this.nova.feel("skeptical", 1_800);
      state.say("skeptical", "Nothing here that needs me, Commander. I'm flattered you asked.");
      return;
    }
    this.nova.feel("beam", 0);
    const { def } = target;
    this.nova.send({ x: def.x - 74, y: def.y + 30 }, () => {
      const from = this.nova.core;
      const beam = this.add.graphics().setDepth(9_100).setBlendMode(Phaser.BlendModes.ADD);
      beam.lineStyle(7, 0x5af0ff, 0.9).lineBetween(from.x, from.y, def.x, def.y - 92);
      beam.lineStyle(2, 0xffffff, 1).lineBetween(from.x, from.y, def.x, def.y - 92);
      this.tweens.add({ targets: beam, alpha: 0, duration: 520, delay: 260, onComplete: () => beam.destroy() });
      this.time.delayedCall(360, () => {
        this.activateNode(target, true);
        this.time.delayedCall(500, () => {
          this.nova.recall();
          this.nova.feel("celebrating", 2_200);
        });
      });
    });
  }

  // -------------------------------------------------------------------------
  // Using things
  // -------------------------------------------------------------------------

  private usable(thing: Thing) {
    const { def } = thing;
    const progress = useRelic.getState().progress;
    if (thing.gone || !thing.found || !def.radius) return false;
    if (def.kind === "node") return !def.remote && !progress.nodes.includes(def.id);
    if (def.kind === "pedestal") return progress.guardianDown && !progress.relic;
    // In the transit district the hovercraft is the way out, once the shooting starts.
    if (def.kind === "hovercraft" && this.room.id === "transit") {
      // NOVA takes her shot first: the hovercraft is boarded after it.
      return useRelic.getState().stage === "AMBUSH_STARTED" && this.zapDone;
    }
    return true;
  }

  private nearestThing() {
    let best: Thing | null = null;
    let bestGap = Number.POSITIVE_INFINITY;
    for (const thing of this.things) {
      if (!this.usable(thing)) continue;
      const gap = distance(thing.def, this.hunter);
      if (gap <= (thing.def.radius ?? 0) && gap < bestGap) {
        best = thing;
        bestGap = gap;
      }
    }
    return best;
  }

  private showHint(locked: boolean) {
    const near = locked ? null : this.nearestThing();
    const state = useRelic.getState();
    if (!near) {
      this.hintBadge.setVisible(false);
      state.setHint("");
      return;
    }
    const shut = near.def.kind === "door" && !this.doorOpen(near.def);
    state.setHint(shut ? "Sealed: the power is out" : near.def.label);
    const top = near.sprite ? near.def.y - near.sprite.displayHeight - 22 : near.def.y - 86;
    this.hintBadge.setPosition(near.def.x, top).setVisible(true);
  }

  private use(thing: Thing) {
    const { def } = thing;
    const state = useRelic.getState();
    emit({ type: "PLAYER_INTERACTED", object: def.id, kind: def.kind });
    switch (def.kind) {
      case "portal":
        if (def.to) void this.enterPortal(def.to.room, def.to.entry);
        break;
      case "door":
        if (!this.doorOpen(def)) {
          emit({ type: "DOOR_LOCKED", door: def.id });
          this.nova.feel("skeptical", 2_000);
          state.say(
            "skeptical",
            `Sealed, and no amount of staring will change that. We need both energy nodes live: ${state.progress.nodes.length} of ${NODES_NEEDED} so far.`,
          );
        } else if (def.to) {
          this.travel(def.to.room, def.to.entry, false);
        }
        break;
      case "node":
        this.activateNode(thing, false);
        break;
      case "board":
        state.setPanel("board");
        break;
      case "vault":
        state.setPanel("vault");
        break;
      case "npc": {
        const lines = def.lines ?? [];
        if (lines.length) {
          emit({ type: "PLAYER_INTERACTED", object: `${def.id}:line`, kind: lines[this.npcLine % lines.length] });
          this.npcLine += 1;
        }
        break;
      }
      case "hovercraft":
        if (this.room.id === "transit") this.board(thing);
        else {
          this.nova.feel("skeptical", 2_400);
          state.say("skeptical", "It is still humming. I think it is waiting for us, and I would like to know why.");
        }
        break;
      case "shard":
        thing.gone = true;
        thing.sprite?.destroy();
        this.burst(def.x, def.y - 20, 0xffbe5c, 30);
        state.mark({ secrets: [...state.progress.secrets, def.id] });
        state.grant(REWARDS.shardXp, REWARDS.shardCredits, "Found a hidden data shard");
        emit({ type: "SECRET_FOUND", id: def.id });
        this.nova.feel("celebrating", 2_000);
        break;
      case "pedestal":
        this.recoverRelic();
        break;
    }
  }

  private activateNode(thing: Thing, byNova: boolean) {
    const state = useRelic.getState();
    if (state.progress.nodes.includes(thing.def.id)) return;
    const nodes = [...state.progress.nodes, thing.def.id];
    state.mark({ nodes });
    this.lightNode(thing, true);
    this.cameras.main.shake(120, 0.003);
    emit({ type: "ENERGY_NODE_ACTIVATED", node: thing.def.id, byNova });

    if (nodes.length < NODES_NEEDED) {
      state.say("idle", "One node live. The second is in the power room, through the far door.");
      return;
    }
    // Both nodes: the power comes back, here and in every room.
    state.mark({ powered: true });
    state.grant(REWARDS.puzzleXp, 0, "Restored the power");
    emit({ type: "PUZZLE_COMPLETED" });
    this.cameras.main.flash(380, 90, 240, 255);
    this.tweens.addCounter({
      from: this.darkLevel,
      to: this.room.darkPowered ?? this.room.dark,
      duration: 1_600,
      onUpdate: (tween) => {
        this.darkLevel = tween.getValue() ?? this.darkLevel;
      },
    });
    for (const other of this.things) {
      if (other.def.kind !== "door") continue;
      this.paintDoor(other);
      if (other.def.needsPower) emit({ type: "DOOR_UNLOCKED", door: other.def.id });
    }
    state.say(
      "celebrating",
      byNova
        ? "Power restored. I do enjoy a plan that depends entirely on me. The chamber door is open."
        : "Power restored. The chamber door is open.",
    );
  }

  /** Step into a rift. With no expedition chosen, the opening one begins. */
  private async enterPortal(room: RoomId, entry: string) {
    const state = useRelic.getState();
    // Only a rift that leads out on an expedition needs one.
    if (room !== "guild" && room !== "plaza" && !state.expedition) {
      this.leaving = true;
      const started = await state.planExpedition("");
      this.leaving = false;
      if (!started) {
        state.say("alarmed", "The rift won't hold. Something is wrong with the Guild's link; try again.");
        return;
      }
    }
    // Every trip through a rift starts at full health.
    state.setHealth(MAX_HEALTH);
    emit({ type: "PORTAL_ENTERED", to: room });
    this.travel(room, entry, true);
  }

  private travel(room: RoomId, entry: string, rift: boolean) {
    if (this.leaving) return;
    this.leaving = true;
    useRelic.getState().setHint("");
    const camera = this.cameras.main;
    if (rift) {
      camera.flash(300, 120, 230, 255);
      camera.shake(420, 0.006);
      this.tweens.add({ targets: camera, zoom: camera.zoom * 1.5, duration: 520, ease: "Cubic.easeIn" });
    }
    camera.fadeOut(rift ? 520 : 300, 2, 4, 10);
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.restart({ room, entry });
    });
  }

  // -------------------------------------------------------------------------
  // Enemies, hazards, harm
  // -------------------------------------------------------------------------

  private runEnemies(time: number, delta: number, calm: boolean) {
    this.marks.clear();
    this.bossBar.clear();
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      if (enemy instanceof Drone) {
        const before = enemy.chasing;
        const step = enemy.think(delta, this.hunter, calm);
        this.step(enemy, step.x, step.y, 18);
        if (!before && enemy.chasing && !this.said.has("drone")) {
          this.said.add("drone");
          this.nova.feel("alarmed", 2_000);
          useRelic.getState().say("alarmed", "Patrol drone, and it has seen us. Blade it or outrun it.");
        }
        if (distance(enemy, this.hunter) < enemy.radius + BODY + 4 && this.harm(1, enemy, time)) {
          enemy.rebound(this.hunter, 420, 650);
        }
      } else if (enemy instanceof Sentinel) {
        // It lets the hunter take a few steps in before it stirs.
        if (enemy.phase === "dormant" && time - this.enteredAt > 1_800 && distance(enemy, this.hunter) < 430) {
          enemy.wake();
          emit({ type: "GUARDIAN_ENGAGED" });
        }
        const was = enemy.phase;
        const step = enemy.think(delta, this.hunter, calm);
        this.step(enemy, step.x, step.y, 40);
        if (was !== "telegraph" && enemy.phase === "telegraph") emit({ type: "GUARDIAN_TELEGRAPH" });
        if (enemy.phase === "telegraph") {
          // The warning: a red circle that fills as the blow comes.
          this.marks.fillStyle(0xff3355, 0.14 + enemy.windup * 0.2).fillEllipse(enemy.mark.x, enemy.mark.y, SENTINEL_SLAM_RADIUS * 2, SENTINEL_SLAM_RADIUS * 1.1);
          this.marks.lineStyle(4, 0xff3355, 0.9).strokeEllipse(enemy.mark.x, enemy.mark.y, SENTINEL_SLAM_RADIUS * 2, SENTINEL_SLAM_RADIUS * 1.1);
          this.marks.fillStyle(0xff6677, 0.3).fillEllipse(enemy.mark.x, enemy.mark.y, SENTINEL_SLAM_RADIUS * 2 * enemy.windup, SENTINEL_SLAM_RADIUS * 1.1 * enemy.windup);
        }
        if (enemy.slammed) {
          emit({ type: "GUARDIAN_SLAM" });
          this.cameras.main.shake(260, 0.012);
          this.burst(enemy.mark.x, enemy.mark.y, 0xff5577, 36);
          const inside = inEllipse(this.hunter.x, this.hunter.y, enemy.mark.x, enemy.mark.y, SENTINEL_SLAM_RADIUS, SENTINEL_SLAM_RADIUS * 0.55);
          if (inside) this.harm(2, enemy.mark, time);
        }
        // Its health, above its head.
        const width = 150;
        this.bossBar.fillStyle(0x04101c, 0.85).fillRect(enemy.x - width / 2 - 2, enemy.y - 262, width + 4, 12);
        this.bossBar.fillStyle(0xff4466, 1).fillRect(enemy.x - width / 2, enemy.y - 260, width * Math.max(0, enemy.hp / enemy.maxHp), 8);
      }
      enemy.setDepth(enemy.y);
    }
  }

  private destroyEnemy(enemy: Enemy) {
    const state = useRelic.getState();
    this.burst(enemy.x, enemy.y - 40, 0xffbe5c, enemy.kind === "sentinel" ? 90 : 30);
    this.burst(enemy.x, enemy.y - 40, 0x5af0ff, enemy.kind === "sentinel" ? 60 : 16);
    this.cameras.main.shake(enemy.kind === "sentinel" ? 600 : 160, enemy.kind === "sentinel" ? 0.014 : 0.006);
    this.tweens.add({
      targets: enemy,
      alpha: 0,
      scale: 0.6,
      duration: enemy.kind === "sentinel" ? 700 : 240,
      onComplete: () => enemy.destroy(),
    });
    emit({ type: "ENEMY_DESTROYED", kind: enemy.kind });
    if (enemy.kind === "drone") {
      state.grant(REWARDS.droneXp, 0, "Destroyed a patrol drone");
      // Drones leave a little energy behind.
      const orb = this.add.circle(enemy.x, enemy.y - 14, 9, 0x7dffb0, 0.95).setDepth(enemy.y).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: orb, scale: 1.4, duration: 600, yoyo: true, repeat: -1 });
      this.pickups.push({ orb, taken: false });
      return;
    }
    // The containment unit of the ambush is not the guardian of a relic.
    if (this.room.id !== "arena") {
      state.grant(REWARDS.guardianXp, 0, "Destroyed a containment unit");
      this.nova.feel("celebrating", 2_600);
      state.say("celebrating", "Containment unit down. I am impressed, and slightly alarmed. The vehicle, Commander.");
      return;
    }
    state.mark({ guardianDown: true });
    state.grant(REWARDS.guardianXp, 0, "Defeated the Sentinel Guardian");
    emit({ type: "GUARDIAN_DEFEATED" });
    this.nova.feel("celebrating", 3_000);
    state.say("celebrating", "Nicely done. I was only slightly concerned we wouldn't survive that. The pedestal is waking up.");
    this.time.delayedCall(900, () => this.raiseRelic(true));
  }

  private runPickups() {
    for (const pickup of this.pickups) {
      if (pickup.taken || distance(pickup.orb, this.hunter) > 34) continue;
      pickup.taken = true;
      pickup.orb.destroy();
      const state = useRelic.getState();
      const health = Math.min(MAX_HEALTH, state.health + 2);
      state.setHealth(health);
      emit({ type: "PLAYER_HEALED", health });
      this.burst(this.hunter.x, this.hunter.y - 40, 0x7dffb0, 14);
    }
  }

  private runHazards(time: number, delta: number) {
    for (const hazard of this.hazards) {
      hazard.clock += delta;
      const limit = hazard.on ? hazard.def.onMs : hazard.def.offMs;
      if (hazard.clock >= limit) {
        hazard.clock = 0;
        hazard.on = !hazard.on;
        hazard.emitter.emitting = hazard.on;
      }
      // A dash carries the hunter through unharmed.
      if (hazard.on && this.dashLeft <= 0 && hazard.rect.contains(this.hunter.x, this.hunter.y)) {
        const hit = this.harm(1, { x: hazard.rect.centerX, y: this.hunter.y }, time);
        if (hit) {
          emit({ type: "HAZARD_HIT" });
          if (!this.said.has("steam")) {
            this.said.add("steam");
            this.nova.feel("alarmed", 2_200);
            useRelic.getState().say("alarmed", "Commander, I strongly recommend not walking through scalding steam. Dash through it, or wait for it to stop.");
          }
        }
      }
    }
  }

  /** Hurt the hunter, unless dashing or just hurt. Returns whether it landed. */
  private harm(amount: number, from: Point, time: number) {
    if (time < this.graceUntil || this.dashLeft > 0 || this.cutscene) return false;
    const state = useRelic.getState();
    const health = Math.max(0, state.health - amount);
    state.setHealth(health);
    this.graceUntil = time + HURT_GRACE_MS;
    this.hunter.flash(110);
    this.cameras.main.shake(140, 0.008);
    const angle = Math.atan2(this.hunter.y - from.y, this.hunter.x - from.x);
    this.step(this.hunter, Math.cos(angle) * 46, Math.sin(angle) * 46, BODY);
    emit({ type: "PLAYER_DAMAGED", health });
    if (health <= 0) {
      this.cutscene = true;
      this.hunter.sprite.setTint(0x6688aa);
      this.tweens.add({ targets: this.hunter, alpha: 0.3, duration: 500 });
      emit({ type: "PLAYER_DEFEATED" });
      this.time.delayedCall(700, () => useRelic.getState().setPanel("defeat"));
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // The relic
  // -------------------------------------------------------------------------

  /** The top of the pedestal, where the relic floats. */
  private pedestal() {
    const def = this.things.find((thing) => thing.def.kind === "pedestal")?.def;
    return def?.glowAt ?? def ?? { x: 672, y: 200 };
  }

  /** The guardian is down: the relic appears over the pedestal. */
  private raiseRelic(announce: boolean) {
    if (this.relicFloat) return;
    const at = this.pedestal();
    const relic = RELICS[useRelic.getState().expedition?.relic ?? "sonic-core"];
    const float = this.add.image(at.x, at.y - 30, relic.sprite).setDepth(9_010);
    fitHeight(float, 64);
    const glow = this.add.image(at.x, at.y - 30, "light").setBlendMode(Phaser.BlendModes.ADD).setTint(0xffbe5c).setScale(0.9).setDepth(9_005);
    this.tweens.add({ targets: [float, glow], y: at.y - 42, duration: 1_500, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    this.add
      .particles(at.x, at.y - 20, "spark", {
        lifespan: 1_400,
        speedY: { min: -70, max: -20 },
        speedX: { min: -26, max: 26 },
        scale: { start: 0.7, end: 0 },
        tint: [0xffbe5c, 0xffe296, 0xffffff],
        blendMode: Phaser.BlendModes.ADD,
        frequency: 60,
      })
      .setDepth(9_012);
    this.relicFloat = float;
    this.glows.push({ x: at.x, y: at.y - 20, scale: 2 });
    if (announce) {
      emit({ type: "RELIC_DISCOVERED" });
      this.cameras.main.flash(300, 255, 200, 110);
    }
  }

  /** The recovery: the room dims, the relic rises, then the reveal opens. */
  private recoverRelic() {
    const state = useRelic.getState();
    const float = this.relicFloat;
    if (!float || this.cutscene) return;
    this.cutscene = true;
    state.setHint("");
    const at = this.pedestal();
    const camera = this.cameras.main;
    camera.stopFollow();
    camera.pan(at.x, at.y + 60, 900, "Sine.easeInOut");
    this.tweens.add({ targets: camera, zoom: camera.zoom * 1.28, duration: 1_400, ease: "Sine.easeInOut" });
    this.tweens.addCounter({
      from: this.darkLevel,
      to: 0.82,
      duration: 900,
      onUpdate: (tween) => {
        this.darkLevel = tween.getValue() ?? this.darkLevel;
      },
    });
    this.hunter.hold("hunter-raise");
    this.nova.feel("celebrating", 0);
    this.tweens.killTweensOf(float);
    this.tweens.add({ targets: float, y: at.y - 96, scale: float.scale * 1.7, duration: 1_700, ease: "Cubic.easeOut" });
    this.glows.push({ x: at.x, y: at.y - 80, scale: 3.2 });
    const rays = this.add.particles(at.x, at.y - 90, "spark", {
      lifespan: 1_200,
      speed: { min: 60, max: 260 },
      scale: { start: 1.1, end: 0 },
      tint: [0xffbe5c, 0xffe296, 0xffffff],
      blendMode: Phaser.BlendModes.ADD,
      frequency: 16,
    });
    rays.setDepth(9_200);
    this.time.delayedCall(1_500, () => camera.flash(500, 255, 220, 150));
    this.time.delayedCall(2_300, () => {
      const relic = state.expedition?.relic ?? "sonic-core";
      state.mark({ relic: true });
      state.collectRelic(relic);
      emit({ type: "RELIC_RECOVERED", relic });
      state.setPanel("reveal");
    });
  }

  // -------------------------------------------------------------------------
  // Light and effects
  // -------------------------------------------------------------------------

  private burst(x: number, y: number, tint: number, count: number) {
    const emitter = this.add.particles(x, y, "spark", {
      lifespan: 520,
      speed: { min: 60, max: 280 },
      scale: { start: 0.9, end: 0 },
      tint,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    emitter.setDepth(9_100);
    emitter.explode(count);
    this.time.delayedCall(700, () => emitter.destroy());
  }

  /** Darkness over the room, with pools of light cut out of it. */
  private drawDarkness() {
    const dark = this.darkness;
    dark.clear();
    if (this.darkLevel <= 0.01) return;
    dark.fill(0x02040a, 1);
    // One unlisted image, moved and scaled for each pool of light.
    const stamp = this.make.image({ key: "light", add: false });
    const pool = (x: number, y: number, scale: number) => {
      stamp.setPosition(x, y).setScale(scale);
      dark.erase(stamp);
    };
    pool(this.hunter.x, this.hunter.y - 40, 2.5);
    pool(this.nova.x, this.nova.core.y, 1.9);
    for (const light of this.glows) pool(light.x, light.y, light.scale);
    for (const hazard of this.hazards) if (hazard.on) pool(hazard.rect.centerX, hazard.rect.centerY, 1.6);
    stamp.destroy();
    dark.setAlpha(this.darkLevel);
  }

  /** ?debug=rooms: draw the room's data and print the point under each click. */
  private drawDebug() {
    const lines = this.add.graphics().setDepth(9_900);
    const { walk } = this.room;
    lines.lineStyle(2, 0x00ff88, 0.9).beginPath().moveTo(walk[0], walk[1]);
    for (let index = 2; index < walk.length; index += 2) lines.lineTo(walk[index], walk[index + 1]);
    lines.closePath().strokePath();
    lines.lineStyle(2, 0xff3355, 0.9);
    for (const block of this.room.blocks) lines.strokeRect(block.x, block.y, block.w, block.h);
    for (const prop of this.props) lines.strokeEllipse(prop.x, prop.y, prop.rx * 2, prop.ry * 2);
    lines.lineStyle(1, 0xffe296, 0.9);
    for (const thing of this.things) {
      lines.strokeCircle(thing.def.x, thing.def.y, thing.def.radius || 12);
      this.add.text(thing.def.x + 6, thing.def.y + 4, thing.def.id, { fontSize: "11px", color: "#ffe296" }).setDepth(9_900);
    }
    const readout = this.add.text(8, 8, "click for a point", { fontSize: "13px", color: "#00ff88", backgroundColor: "#000a" }).setScrollFactor(0).setDepth(9_950);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      const point = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
      const text = `${this.room.id}  x ${Math.round(point.x)}  y ${Math.round(point.y)}`;
      readout.setText(text);
      console.log(text);
    });
  }

  /** For checking the game from outside: where things are, and a way to move. */
  probe() {
    return {
      room: this.room.id,
      hunter: { x: Math.round(this.hunter.x), y: Math.round(this.hunter.y) },
      nova: { x: Math.round(this.nova.x), y: Math.round(this.nova.y) },
      enemies: this.enemies
        .filter((enemy) => !enemy.dead)
        .map((enemy) => ({
          kind: enemy.kind,
          hp: enemy.hp,
          x: Math.round(enemy.x),
          y: Math.round(enemy.y),
          phase: enemy instanceof Sentinel ? enemy.phase : undefined,
        })),
      locked: this.locked(),
    };
  }

  /** Click a point of the room, as the mouse would. Development only. */
  click(x: number, y: number) {
    if (!this.locked()) this.clickAt(x, y);
  }

  /** Put the hunter somewhere, if it is floor. Development only. */
  place(x: number, y: number) {
    if (!this.canStand(x, y, BODY)) return false;
    this.hunter.setPosition(x, y);
    return true;
  }
}

