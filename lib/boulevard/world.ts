// The world of Midnight Holiday Boulevard: six scenes, each starting from one
// image in /images, with the places a shopper can click.
//
// Hotspot positions are percentages of the 16:9 start image. The still, the
// live Orbis video and the hotspots share one 16:9 box, so they stay aligned
// at any window size. Add ?debug=hotspots to the URL to see and adjust them.

import type { StaticImageData } from "next/image";

import boulevardImage from "@/images/01-midnight-holiday-boulevard.png";
import fashionImage from "@/images/02-fashion-house.png";
import beautyImage from "@/images/03-beauty-atelier.png";
import technologyImage from "@/images/04-technology-gallery.png";
import travelImage from "@/images/05-winter-escape.png";
import giftsImage from "@/images/06-curated-gift-room.png";
import type { CategoryId, Product, SceneId } from "@/lib/boulevard/types";

/** A storefront on the boulevard that leads into a scene. */
export type Doorway = {
  scene: CategoryId;
  x: number;
  y: number;
  /** Which way the label opens, so it stays inside the frame. */
  align: "left" | "center" | "right";
  /** How Orbis prompts refer to this storefront's window. */
  window: string;
  /** Which way the camera moves to reach it, for the recorded glide. */
  heading: string;
};

/** A place inside a storefront where one product is shown. */
export type Slot = {
  x: number;
  y: number;
  /** The sample product that sits here in the start image, if any. */
  prefers?: string;
};

export type Scene = {
  id: SceneId;
  name: string;
  tagline: string;
  image: StaticImageData;
  /**
   * Describes the start image, for Orbis. Written the way the Scene
   * Director's briefs found to work: present tense, concrete and visible, no
   * mood labels, no sign text, and a fixed camera so the framing holds.
   */
  openingPrompt: string;
  doorways: Doorway[];
  slots: Slot[];
};

// Orbis tends to walk the camera forward. This asks for a locked frame in
// positive terms, since the model handles "what is there" better than "no".
const CAMERA =
  "The camera is locked off on a tripod and holds this exact framing; only the falling snow, the twinkling lights and the reflections move. Static wide shot at eye level, deep depth of field.";
const SNOW = "Snow falls softly and steadily.";

// The boulevard start image, without a camera sentence: the locked camera
// is added for the live scene, a moving one for the recorded glides.
const BOULEVARD_LOOK = `A wide shopping boulevard at night, paved with wet stone that reflects golden light, lined on both sides with tall shop windows trimmed in evergreen garlands and warm string lights. ${SNOW} On the left a shop window shows mannequins in a cream fur coat and a red gown under a red awning, and on the right a rounded shop window shows a teddy bear, a snow globe and wrapped gifts. Black lamp posts with red bows stand along the street toward a lit stone arch.`;

export const SCENES: Record<SceneId, Scene> = {
  boulevard: {
    id: "boulevard",
    name: "Midnight Holiday Boulevard",
    tagline: "Five houses, open late",
    image: boulevardImage,
    openingPrompt: `${BOULEVARD_LOOK} ${CAMERA}`,
    doorways: [
      { scene: "fashion", x: 13, y: 40, align: "left", window: "the shop window on the far left with the mannequins", heading: "forward and to the left" },
      { scene: "beauty", x: 33, y: 37, align: "center", window: "the arched shop window on the left", heading: "forward and slightly to the left" },
      { scene: "technology", x: 48, y: 45, align: "center", window: "the blue-lit shop window in the middle of the street", heading: "straight forward" },
      { scene: "travel", x: 80, y: 38, align: "center", window: "the shop window on the right with the suitcase and skis", heading: "forward and to the right" },
      { scene: "gifts", x: 94, y: 30, align: "right", window: "the rounded shop window on the far right with the teddy bear", heading: "forward and to the right" },
    ],
    slots: [],
  },
  fashion: {
    id: "fashion",
    name: "The Fashion House",
    tagline: "Velvet, cashmere and evening wear",
    image: fashionImage,
    openingPrompt: `The interior of a luxury fashion boutique at night with polished marble floors, a large crystal chandelier and burgundy velvet curtains. A round gold table in the middle holds a burgundy leather handbag, a strand of pearls on a black bust and gold bracelets, beside a burgundy velvet ottoman with a cream wrap draped over it. Coats hang on a rail on the left, and on the right a mannequin wears a red velvet gown with a fur stole in front of tall windows where snow falls over a lit boulevard. ${CAMERA}`,
    doorways: [],
    slots: [
      { x: 29, y: 72, prefers: "f-scarf" },
      { x: 42, y: 52, prefers: "f-bag" },
      { x: 55, y: 51, prefers: "f-pearls" },
      { x: 10, y: 43 },
      { x: 89, y: 38 },
    ],
  },
  beauty: {
    id: "beauty",
    name: "The Beauty Atelier",
    tagline: "Fragrance, colour and ritual",
    image: beautyImage,
    openingPrompt: `A beauty boutique seen from the snowy street at night through tall curved glass windows framed in evergreen garlands and warm string lights. Inside, a round pink marble counter holds makeup palettes and brushes under a crystal chandelier, with a pink velvet chair at a lit oval mirror and shelves of pink and gold bottles behind it. In the window on the left a glass dome covers gold perfume bottles beside wrapped gifts. ${SNOW} Wet stone pavement reflects the light. ${CAMERA}`,
    doorways: [],
    slots: [
      { x: 11, y: 48, prefers: "b-parfum" },
      { x: 44, y: 52, prefers: "b-palette" },
      { x: 73, y: 31, prefers: "b-ritual" },
      { x: 60, y: 37 },
      { x: 26, y: 58 },
    ],
  },
  technology: {
    id: "technology",
    name: "The Technology Gallery",
    tagline: "Cameras, sound and screens",
    image: technologyImage,
    openingPrompt: `A technology boutique seen from the snowy street at night through an open glass doorway framed in evergreen garlands and warm string lights. In the window on the left, two pairs of headphones stand on marble plinths beside a black camera and wrapped gifts, in front of a screen showing snowy mountains. Inside, a round marble counter holds glowing tablets and laptops under a ring chandelier, with blue-lit shelves and a desk with a monitor behind it. ${SNOW} Wet stone pavement reflects the light. ${CAMERA}`,
    doorways: [],
    slots: [
      { x: 25, y: 54, prefers: "t-camera" },
      { x: 14, y: 40, prefers: "t-headphones" },
      { x: 49, y: 48, prefers: "t-tablet" },
      { x: 68, y: 44 },
      { x: 79, y: 31 },
    ],
  },
  travel: {
    id: "travel",
    name: "The Winter Escape",
    tagline: "Luggage, down and mountain air",
    image: travelImage,
    openingPrompt: `A winter travel boutique seen from the snowy street at night through tall curved glass windows trimmed with warm string lights. In the window on the left, cream and red down parkas with fur hoods hang above leather boots. Inside, a round table holds a tan leather bag, a vintage camera, a framed mountain photograph and a red blanket under a crystal chandelier, with a silver aluminium suitcase and wooden skis on the right and a fireplace behind. ${SNOW} Wet stone pavement reflects the light. ${CAMERA}`,
    doorways: [],
    slots: [
      { x: 83, y: 60, prefers: "w-carryon" },
      { x: 31, y: 38, prefers: "w-parka" },
      { x: 60, y: 45, prefers: "w-weekender" },
      { x: 54, y: 56, prefers: "w-journal" },
      { x: 95, y: 52 },
    ],
  },
  gifts: {
    id: "gifts",
    name: "The Curated Gift Room",
    tagline: "Small things, chosen well",
    image: giftsImage,
    openingPrompt: `A gift boutique seen from the snowy street at night through an open glass doorway framed in evergreen garlands and warm string lights. In the window on the left, a snow globe, a nutcracker and a small white tree stand among wrapped gifts and candles. Inside, a round marble table holds candles, red gift boxes and a cream knitted throw under a crystal chandelier beside a decorated tree, and on the right a teddy bear and a white rocking horse sit on lit shelves. ${SNOW} Wet stone pavement reflects the light. ${CAMERA}`,
    doorways: [],
    slots: [
      { x: 22, y: 50, prefers: "g-globe" },
      { x: 91, y: 33, prefers: "g-bear" },
      { x: 59, y: 53, prefers: "g-candles" },
      { x: 63, y: 66, prefers: "g-throw" },
      { x: 36, y: 62 },
    ],
  },
};

export const STOREFRONTS = SCENES.boulevard.doorways;

export function sceneById(id: SceneId) {
  return SCENES[id] ?? SCENES.boulevard;
}

export type PlacedProduct = { product: Product; x: number; y: number };

/**
 * Put a storefront's products on its slots. A product goes to the slot that
 * shows it in the start image when there is one; anything else (products
 * from a real catalogue, later) fills the free slots, concierge picks first.
 */
export function placeProducts(
  scene: Scene,
  products: Product[],
  picks: string[],
): PlacedProduct[] {
  const rank = (product: Product) => {
    const index = picks.indexOf(product.id);
    return index === -1 ? picks.length : index;
  };
  const inScene = products
    .filter((product) => product.category === scene.id)
    .sort((a, b) => rank(a) - rank(b));

  const free = [...scene.slots];
  const placed: PlacedProduct[] = [];
  const waiting: Product[] = [];
  for (const product of inScene) {
    const index = free.findIndex((slot) => slot.prefers === product.id);
    if (index === -1) {
      waiting.push(product);
      continue;
    }
    const [slot] = free.splice(index, 1);
    placed.push({ product, x: slot.x, y: slot.y });
  }
  for (const product of waiting) {
    // Prefer a slot no sample product claims.
    const index = Math.max(0, free.findIndex((slot) => !slot.prefers));
    const [slot] = free.splice(index, 1);
    if (!slot) break;
    placed.push({ product, x: slot.x, y: slot.y });
  }
  return placed;
}

/** The Orbis sentence that lights up the emphasised storefront windows. */
export function glowSentence(lit: CategoryId[]) {
  const windows = STOREFRONTS.filter((door) => lit.includes(door.scene)).map(
    (door) => door.window,
  );
  if (!windows.length) return "";
  const list =
    windows.length === 1
      ? windows[0]
      : `${windows.slice(0, -1).join(", ")} and ${windows[windows.length - 1]}`;
  const verb = windows.length === 1 ? "glows" : "glow";
  const subject = `${list.charAt(0).toUpperCase()}${list.slice(1)}`;
  return `${subject} ${verb} much brighter with warm golden light that spills across the wet pavement.`;
}

/**
 * The full prompt Orbis should be following in a scene: the description of
 * its start image, plus the storefront glow on the boulevard and any lasting
 * weather or light the shopper asked for. Orbis shows only what its latest
 * prompt describes, so this restates the scene every time.
 */
export function scenePrompt(id: SceneId, lit: CategoryId[], atmosphere: string) {
  let opening = sceneById(id).openingPrompt;
  // Asked-for snow replaces the opening's own snow sentence.
  if (/snow/i.test(atmosphere)) opening = opening.replace(` ${SNOW}`, "");
  return [opening, id === "boulevard" ? glowSentence(lit) : "", atmosphere.trim()]
    .filter(Boolean)
    .join(" ");
}

/**
 * The Orbis prompt for the walk from the boulevard to a storefront. Orbis
 * pushes the camera forward by itself; this says which window to head for.
 * The glides are recorded ahead of time on /capture and played on click.
 */
export function glidePrompt(scene: CategoryId) {
  const door = STOREFRONTS.find((item) => item.scene === scene)!;
  return `${BOULEVARD_LOOK} The camera glides smoothly ${door.heading}, toward ${door.window}, moving steadily closer until that shop window fills the frame. Smooth forward tracking shot at eye level.`;
}

/**
 * A short steering prompt for the same walk, sent as the recording starts.
 * One sentence about one move, the form the Scene Director found Orbis
 * follows soonest. /capture sends it with ?steer=1.
 */
export function glideSteer(scene: CategoryId) {
  const door = STOREFRONTS.find((item) => item.scene === scene)!;
  return `The camera moves quickly ${door.heading} and closes in on ${door.window} until it fills the frame.`;
}
