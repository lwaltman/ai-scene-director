// The things that move: the player, NOVA and the two kinds of robot. Each
// is a container placed at the point where it touches the floor, holding a
// soft shadow and one picture. The hunter has walk cycles (sprite sheets cut
// from short generated clips); everything else is a single pose, with its
// motion (bob, hover, squash) done here.

import * as Phaser from "phaser";

import type { NovaMood } from "@/lib/relic/types";

import type { Point } from "./geometry";

/** Scale a sprite so it is `height` room pixels tall. */
export function fitHeight(sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, height: number) {
  sprite.setScale(height / sprite.frame.realHeight);
}

export class Actor extends Phaser.GameObjects.Container {
  readonly shadow: Phaser.GameObjects.Ellipse;
  readonly sprite: Phaser.GameObjects.Sprite;
  protected tall: number;

  constructor(scene: Phaser.Scene, x: number, y: number, texture: string, tall: number, shadowWidth: number) {
    super(scene, x, y);
    this.tall = tall;
    this.shadow = scene.add.ellipse(0, 0, shadowWidth, shadowWidth * 0.34, 0x000000, 0.45);
    this.sprite = scene.add.sprite(0, 0, texture).setOrigin(0.5, 0.96);
    fitHeight(this.sprite, tall);
    this.add([this.shadow, this.sprite]);
    scene.add.existing(this);
    this.setDepth(y);
  }

  pose(texture: string, tall = this.tall) {
    if (this.sprite.texture.key === texture) return;
    this.sprite.setTexture(texture);
    fitHeight(this.sprite, tall);
  }

  /** Flash white, for a hit. */
  flash(ms = 90) {
    this.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(ms, () => this.sprite.clearTint());
  }
}

export const HUNTER_HEIGHT = 118;

/** The hunter's walk cycles: one sheet per direction, left being right mirrored. */
export const WALK = {
  directions: ["down", "up", "side"] as const,
  frameWidth: 480,
  frameHeight: 280,
  frames: 48,
  // The frames cover 2.8 seconds of film, which is 17 a second; a little
  // faster than life suits how quickly the hunter crosses a room.
  frameRate: 20,
};
type Heading = (typeof WALK.directions)[number];
export const walkSheet = (heading: Heading) => `hunter-walk-${heading}`;

export class Hunter extends Actor {
  /** The way the hunter last moved or struck, as a unit vector. */
  facing: Point = { x: 0, y: 1 };
  private heading: Heading = "down";
  private stride = 0;
  private locked = false;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, "hunter-down", HUNTER_HEIGHT, 54);
    for (const heading of WALK.directions) {
      const key = walkSheet(heading);
      if (!scene.textures.exists(key) || scene.anims.exists(key)) continue;
      scene.anims.create({
        key,
        frames: scene.anims.generateFrameNumbers(key, { start: 0, end: WALK.frames - 1 }),
        frameRate: WALK.frameRate,
        repeat: -1,
      });
    }
  }

  /** Turn to face a direction. */
  face(dx: number, dy: number) {
    const length = Math.hypot(dx, dy);
    if (!length) return;
    this.facing = { x: dx / length, y: dy / length };
    if (this.locked) return;
    // Mostly sideways shows the profile; otherwise front or back.
    if (Math.abs(this.facing.x) > 0.45) {
      this.heading = "side";
      this.sprite.setFlipX(this.facing.x < 0);
    } else {
      this.heading = this.facing.y < 0 ? "up" : "down";
      this.sprite.setFlipX(false);
    }
  }

  /** Walk while moving; stand when still. */
  animate(delta: number, moving: boolean, calm: boolean) {
    if (this.locked) return;
    const sheet = walkSheet(this.heading);
    const walks = this.scene.anims.exists(sheet) && !calm;
    if (moving && walks) {
      if (this.sprite.anims.currentAnim?.key !== sheet || !this.sprite.anims.isPlaying) {
        this.sprite.play(sheet);
        // Sheet frames sit on the bottom edge of their cell.
        this.sprite.setOrigin(0.5, 0.985);
        fitHeight(this.sprite, this.tall);
      }
      this.sprite.y = 0;
      this.sprite.rotation = 0;
      return;
    }
    // Standing, or no walk cycle for this direction: the still pose.
    if (this.sprite.anims.isPlaying) this.sprite.stop();
    this.sprite.setOrigin(0.5, 0.96);
    // Nobody stands still in mid-stride: face the camera after a sideways run.
    this.pose(moving || this.heading !== "side" ? `hunter-${this.heading}` : "hunter-down");
    if (!moving && this.heading === "side") this.sprite.setFlipX(false);
    if (moving && !calm) {
      // No sheet: bob, so there is at least some life in the walk.
      this.stride += delta * 0.016;
      this.sprite.y = -Math.abs(Math.sin(this.stride)) * 5;
      this.sprite.rotation = Math.sin(this.stride) * 0.035 + this.facing.x * 0.05;
    } else {
      this.stride += delta * 0.003;
      this.sprite.y = moving || calm ? 0 : Math.sin(this.stride) * 1.2;
      this.sprite.rotation = 0;
    }
  }

  /** Hold one picture regardless of movement, for the relic. */
  hold(texture: string | null) {
    this.locked = Boolean(texture);
    if (texture) {
      this.sprite.stop();
      this.sprite.setOrigin(0.5, 0.96);
      this.pose(texture);
      this.sprite.setFlipX(false);
      this.sprite.rotation = 0;
      this.sprite.y = 0;
    }
  }
}

const NOVA_HEIGHT = 66;
// How far above the floor she floats.
const NOVA_ALTITUDE = 74;

export class Nova extends Actor {
  private hover = Math.random() * 6;
  private errand: { at: Point; done?: () => void; arrived: boolean } | null = null;
  private mood: NovaMood = "idle";
  private moodUntil = 0;
  private gaze: { left: boolean; until: number } | null = null;
  readonly glow: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, "nova-idle", NOVA_HEIGHT, 30);
    this.shadow.setAlpha(0.3);
    this.glow = scene.add.image(0, -NOVA_ALTITUDE - 26, "light").setBlendMode(Phaser.BlendModes.ADD);
    this.glow.setScale(0.5).setTint(0x7fe9ff).setAlpha(0.35);
    this.addAt(this.glow, 1);
  }

  /** Show a mood for a while, then settle back to idle. 0 holds it. */
  feel(mood: NovaMood, ms = 2_400) {
    this.mood = mood;
    this.moodUntil = ms ? this.scene.time.now + ms : Number.POSITIVE_INFINITY;
    // A pose whose picture is missing borrows the nearest one that exists.
    const wanted = `nova-${mood}`;
    const fallback = mood === "beam" ? "nova-scanning" : "nova-idle";
    this.pose(
      this.scene.textures.exists(wanted)
        ? wanted
        : this.scene.textures.exists(fallback)
          ? fallback
          : "nova-idle",
    );
  }

  /** Look one way for a moment, whatever else is going on. */
  glance(left: boolean, ms: number) {
    this.gaze = { left, until: this.scene.time.now + ms };
  }

  /** Fly to a point in the room, run `done` on arrival, then come back. */
  send(at: Point, done?: () => void) {
    this.errand = { at, done, arrived: false };
  }

  recall() {
    this.errand = null;
  }

  get busy() {
    return Boolean(this.errand);
  }

  /** Where her body is drawn, for beams and lights. */
  get core(): Point {
    return { x: this.x, y: this.y - NOVA_ALTITUDE - 26 };
  }

  follow(delta: number, hunter: Hunter, calm: boolean) {
    if (this.mood !== "idle" && this.scene.time.now > this.moodUntil) this.feel("idle", 0);

    // She keeps to the hunter's shoulder, on the side they are not facing.
    const side = hunter.facing.x > 0.2 ? -1 : hunter.facing.x < -0.2 ? 1 : this.x < hunter.x ? -1 : 1;
    const target = this.errand
      ? this.errand.at
      : { x: hunter.x + side * 62, y: hunter.y - 18 };
    const gap = Math.hypot(target.x - this.x, target.y - this.y);
    // Left far behind (a room change, a long dash): catch up at once.
    if (!this.errand && gap > 520) {
      this.setPosition(target.x, target.y);
    } else {
      const pull = 1 - Math.exp(-delta * (this.errand ? 0.006 : 0.0045));
      this.x += (target.x - this.x) * pull;
      this.y += (target.y - this.y) * pull;
    }
    if (this.errand && !this.errand.arrived && gap < 14) {
      this.errand.arrived = true;
      this.errand.done?.();
    }
    if (this.gaze && this.scene.time.now < this.gaze.until) this.sprite.setFlipX(this.gaze.left);
    else if (Math.abs(target.x - this.x) > 6) this.sprite.setFlipX(target.x < this.x);
    else if (!this.errand) this.sprite.setFlipX(hunter.x < this.x);

    this.hover += delta * 0.004;
    const lift = calm ? 0 : Math.sin(this.hover) * 5;
    this.sprite.y = -NOVA_ALTITUDE + lift;
    this.glow.y = -NOVA_ALTITUDE - 26 + lift;
    this.shadow.setScale(1 - lift * 0.02);
    // She floats, so she is drawn over anything at her floor position.
    this.setDepth(this.y + 30);
  }
}

export type EnemyKind = "drone" | "sentinel";

/** What the scene needs from any enemy. */
export abstract class Enemy extends Actor {
  abstract readonly kind: EnemyKind;
  abstract readonly radius: number;
  hp = 1;
  dead = false;
  /** Knockback still to play out. */
  protected push: Point = { x: 0, y: 0 };
  protected stun = 0;

  hurt(amount: number, from: Point, force: number) {
    if (this.dead) return false;
    this.hp -= amount;
    this.flash();
    const angle = Math.atan2(this.y - from.y, this.x - from.x);
    this.push = { x: Math.cos(angle) * force, y: Math.sin(angle) * force };
    this.stun = 160;
    if (this.hp <= 0) this.dead = true;
    return true;
  }

  /** Bounce off after landing a blow, so the hunter gets a moment to answer. */
  rebound(from: Point, force: number, stunMs: number) {
    const angle = Math.atan2(this.y - from.y, this.x - from.x);
    this.push = { x: Math.cos(angle) * force, y: Math.sin(angle) * force };
    this.stun = stunMs;
  }

  /** Apply what is left of a knockback. Returns the step to take. */
  protected recoil(delta: number): Point {
    const step = { x: (this.push.x * delta) / 1_000, y: (this.push.y * delta) / 1_000 };
    const decay = Math.exp(-delta * 0.012);
    this.push = { x: this.push.x * decay, y: this.push.y * decay };
    this.stun = Math.max(0, this.stun - delta);
    return step;
  }
}

const DRONE_SIGHT = 280;
const DRONE_LOSE = 420;

/** A small robot that patrols between two points and chases on sight. */
export class Drone extends Enemy {
  readonly kind = "drone" as const;
  readonly radius = 26;
  private hover = Math.random() * 6;
  private leg = 0;
  chasing = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private patrol: Point[],
    /** Sent after the hunter: it does not lose interest. */
    private relentless = false,
  ) {
    super(scene, x, y, "drone", 62, 44);
    this.chasing = relentless;
    this.hp = 3;
    this.sprite.setOrigin(0.5, 1);
  }

  /** Returns the step the drone wants to take; the scene checks the floor. */
  think(delta: number, hunter: Point, calm: boolean): Point {
    this.hover += delta * 0.006;
    this.sprite.y = -26 + (calm ? 0 : Math.sin(this.hover) * 4);
    const step = this.recoil(delta);
    if (this.stun > 0) return step;

    const gap = Math.hypot(hunter.x - this.x, hunter.y - this.y);
    if (!this.chasing && gap < DRONE_SIGHT) this.chasing = true;
    else if (this.chasing && !this.relentless && gap > DRONE_LOSE) this.chasing = false;

    const target = this.chasing ? hunter : this.patrol[this.leg % this.patrol.length];
    const toTarget = Math.hypot(target.x - this.x, target.y - this.y);
    if (!this.chasing && toTarget < 10) this.leg += 1;
    const speed = this.chasing ? 138 : 70;
    if (toTarget > 1) {
      step.x += ((target.x - this.x) / toTarget) * speed * (delta / 1_000);
      step.y += ((target.y - this.y) / toTarget) * speed * (delta / 1_000);
      this.sprite.setFlipX(target.x < this.x);
    }
    this.sprite.setTint(this.chasing ? 0xffd0c8 : 0xffffff);
    return step;
  }
}

export type SentinelPhase = "dormant" | "approach" | "telegraph" | "slam" | "recover";

export const SENTINEL_SLAM_RADIUS = 150;
const SENTINEL_REACH = 170;
const TELEGRAPH_MS = 900;
const RECOVER_MS = 1_600;

/**
 * The guardian. One readable attack: it walks up, a red circle grows on the
 * floor for most of a second, then it slams the circle. It is slow to
 * recover, which is when to strike.
 */
export class Sentinel extends Enemy {
  readonly kind = "sentinel" as const;
  readonly radius = 52;
  maxHp = 9;
  phase: SentinelPhase = "dormant";
  private clock = 0;
  /** Where the slam will land. */
  mark: Point = { x: 0, y: 0 };
  /** Set for one frame when the slam lands. */
  slammed = false;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, "sentinel", 236, 150);
    this.hp = this.maxHp;
  }

  wake() {
    if (this.phase === "dormant") this.phase = "approach";
  }

  /** 0 to 1 through the wind-up, for drawing the circle. */
  get windup() {
    return this.phase === "telegraph" ? Math.min(1, this.clock / TELEGRAPH_MS) : 0;
  }

  think(delta: number, hunter: Point, calm: boolean): Point {
    this.slammed = false;
    const step = this.recoil(delta);
    // It is too heavy to be thrown far.
    step.x *= 0.25;
    step.y *= 0.25;
    this.clock += delta;
    const gap = Math.hypot(hunter.x - this.x, hunter.y - this.y);

    switch (this.phase) {
      case "dormant":
        break;
      case "approach": {
        if (gap < SENTINEL_REACH) {
          this.phase = "telegraph";
          this.clock = 0;
          this.mark = { x: hunter.x, y: hunter.y };
          break;
        }
        const speed = 82;
        step.x += ((hunter.x - this.x) / gap) * speed * (delta / 1_000);
        step.y += ((hunter.y - this.y) / gap) * speed * (delta / 1_000);
        this.sprite.setFlipX(hunter.x < this.x);
        if (!calm) this.sprite.y = -Math.abs(Math.sin(this.clock * 0.008)) * 5;
        break;
      }
      case "telegraph":
        // Rear back as the circle fills.
        this.sprite.setTint(Phaser.Display.Color.GetColor(255, 255 - this.windup * 130, 255 - this.windup * 130));
        this.sprite.scaleY = (236 / this.sprite.frame.realHeight) * (1 + this.windup * 0.07);
        if (this.clock >= TELEGRAPH_MS) {
          this.phase = "slam";
          this.clock = 0;
          this.slammed = true;
        }
        break;
      case "slam":
        this.sprite.scaleY = (236 / this.sprite.frame.realHeight) * 0.9;
        if (this.clock >= 160) {
          this.phase = "recover";
          this.clock = 0;
        }
        break;
      case "recover":
        this.sprite.clearTint();
        this.sprite.scaleY = 236 / this.sprite.frame.realHeight;
        if (this.clock >= RECOVER_MS) {
          this.phase = "approach";
          this.clock = 0;
        }
        break;
    }
    return step;
  }
}
