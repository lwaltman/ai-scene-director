// Generates the art for Neon Protocol: Relic Hunters.
//
//   node --env-file=.env.local scripts/generate-relic-assets.mjs [name ...] [--force]
//
// Room paintings go to public/relic/rooms/<name>.jpg. Characters, enemies,
// props and relics are drawn on a plain background, cut out with
// scripts/cutout.swift (macOS 14 or later) and saved as transparent PNGs in
// public/relic/sprites/<name>.png. Poses of one character are drawn from a
// reference image of it (images/relic/<who>-reference.png), so they stay the
// same character. Anything that already exists is skipped unless --force.
//
// The image service refuses a share of requests on a trial billing account,
// so the whole list is gone over several times until everything exists.
//
// Needs VERTEX_PROJECT in .env.local and `gcloud auth application-default
// login`, or GEMINI_API_KEY on a paid tier (see .env.example).

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GoogleGenAI } from "@google/genai";

const MODEL = "gemini-2.5-flash-image";
const FALLBACK = { model: "gemini-3.1-flash-lite-image", location: "global" };
const TIMEOUT_MS = 90_000;
const ROUNDS = 6;
const ROUND_PAUSE_MS = 8_000;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = path.join(root, "images", "relic");
const roomDir = path.join(root, "public", "relic", "rooms");
const spriteDir = path.join(root, "public", "relic", "sprites");
const cutout = path.join(root, "scripts", "cutout.swift");

const STYLE =
  "Painterly, richly detailed 2.5D video game art in an atmospheric cyberpunk science-fiction style: deep midnight blue and charcoal, electric cyan light, touches of neon magenta, amber and gold only for rare and precious things. No text, letters, numbers, signs or logos anywhere.";

const ROOM_VIEW =
  "Seen from a high three-quarter angle like an isometric action-adventure game: the camera looks down at about 50 degrees and faces the back wall squarely (the room is not rotated), so the back wall runs horizontally along the top of the image and the floor fills most of the frame. One single room filling the whole image. The middle of the floor is completely empty and open. No characters, no people, no robots, no interface elements.";

// The escape's backdrops: streets seen from the side, which scroll past.
const STRIP_VIEW =
  "This is a background for a horizontally scrolling 2D action game (a belt-scroller), drawn in flat oblique projection with NO perspective and NO vanishing point: every horizontal line in the scene is perfectly horizontal across the whole image, and nothing recedes into the distance. The top half of the image is a continuous row of building fronts and structures seen flat-on, side by side, like a street elevation, running off both the left and right edges. The bottom half of the image is the road: one flat, empty, perfectly horizontal band of pavement running straight from the left edge to the right edge, with its lane lines drawn as perfectly horizontal lines. The boundary between the buildings and the road is one straight horizontal line across the middle of the image. Nothing stands on the road: no vehicles, no people, no objects. No characters, no robots, no interface elements.";

const STRIPS = {
  "strip-yard": `An abandoned industrial transit yard in a futuristic cyberpunk city at night. Along the far side of the road: stacked futuristic shipping containers, cranes, silent cargo machinery, pipes venting steam, holographic warning signs showing only abstract symbols, elevated rails overhead, and towers beyond. The road is wet dark pavement with cyan guide lines running along its length. Rain. Cold cyan and magenta light, deep shadow.`,
  "strip-avenue": `A grand commercial avenue in a futuristic cyberpunk city at night. Along the far side of the road: elegant illuminated shopfronts with glowing windows, giant holographic displays showing only abstract shapes, elevated transit lines, holiday trees made of geometric light and strings of warm lights, and a vast skyline beyond. The road is wet reflective pavement with cyan lane lines running along its length. Light snow. Cyan and magenta neon with touches of warm gold.`,
  "strip-beacon": `The approach to a festival district in a futuristic city at night. Along the far side of the road: graceful civic buildings with warm golden windows, ancient monuments of engraved metal, dormant trees of golden geometric light, hanging lanterns and holographic snowflakes, and in the distance a tall slender tower with a golden light at its top. The road is pale stone paving with inlaid golden lines running along its length, dusted with snow. Gentle snowfall. Warm gold light with a little cyan, peaceful and inviting.`,
};

const ROOMS = {
  transit: `A deserted transport platform in the industrial outskirts of a futuristic cyberpunk city at night. A wide open platform floor of wet dark metal plating with cyan guide lines and yellow hazard markings, kept completely clear. Along the back wall: stacked futuristic shipping containers, heavy cargo machinery, pipes venting steam, holographic warning signs showing only abstract symbols, and an elevated rail overhead. Beyond the wall, the towers of a vast city, and far away a faint warm golden glow. Rain. Cold cyan and magenta light, deep shadows, dangerous and deserted.`,
  plaza: `A city plaza in a futuristic cyberpunk city at midnight, during a magnificent winter holiday festival. A wide open plaza floor of wet, reflective dark stone paving with inlaid lines of cyan light, lightly dusted with snow. In the centre of the back, at the top of three shallow steps, stands a tall round portal arch of ancient engraved metal trimmed with gold, empty and dark inside. To the left of it along the back, the grand entrance of a guild hall: a tall doorway with a cyan-lit arch and heavy open doors. Along the back and both sides: elegant neon-lit storefronts with glowing windows, tall trees made of golden geometric light, strings of warm lights and suspended light installations overhead, floating holographic snowflake and star decorations. Towering futuristic buildings rise beyond. Gentle snow is falling. Magical, luxurious, inviting and festive: warm gold light against deep midnight blue, with electric cyan and a little magenta.`,
  guild: `The great hall of a guild of explorers at night. A wide open floor of dark polished stone tiles with thin inlaid lines of cyan light. In the centre of the back wall stands a large round portal gate of ancient engraved metal, empty and dark inside, at the top of two shallow steps. To the left of the gate along the back wall: workshop benches and tool racks. To the right of the gate along the back wall: a heavy round vault door. Along the left and right walls: smaller dormant portal arches, shelves of strange artifacts, and a few trees made of geometric light with strings of small warm lights for a winter holiday. Rain runs down tall windows.`,
  "lab-a": `An abandoned acoustic research laboratory, dark and long disused. A wide open floor of cracked dark metal plating with dust and a few loose cables near the walls. Along the back wall: dead control consoles and large silent resonator machines like giant speaker cones, with one heavy open doorway in the centre of the back wall. Broken glass tanks and pipes along the left and right walls. Dim, with a few flickering cyan lights and faint magenta emergency strips on the floor edges.`,
  "lab-b": `The power room of an abandoned laboratory. A wide open floor of dark metal grating with cable channels near the walls. Along the back wall: huge dormant generator coils and thick cable trunks, with one heavy sealed blast door in the centre of the back wall. Tall transformer cabinets along the left and right walls. Very dim, lit only by a few faint cyan indicator lights.`,
  tribunal: `A grand hall of judgement, a formal arena for a duel of arguments, ancient and ceremonial. A wide, perfectly clear circular floor of dark polished stone inlaid with a great golden emblem of balanced scales inside concentric golden rings. On the left side of the floor a low round dais edged in glowing cyan light; on the right side, facing it, a matching low round dais edged in glowing red light; the two daises are far apart with the open emblem between them. At the centre of the back wall, raised on steps, an empty high judge's seat of dark metal and gold beneath a tall golden arch. Curving tiers of empty stone benches rise along the back and sides, with tall dark pillars and long hanging banners with no markings. Shafts of warm golden light fall from high above; cyan light pools at the left, red at the right. Solemn, vast and theatrical.`,
  arena: `A large round chamber deep inside an ancient laboratory. A wide circular arena floor of dark metal with concentric rings of inlaid light, completely clear. At the far back, against the centre of the back wall on a low raised dais, stands one empty ornate pedestal of ancient gold-trimmed metal under a narrow shaft of amber light. Tall resonator pillars stand against the curved wall around the edge. Dark and solemn, cyan light in the floor rings.`,
};

const SPRITE_VIEW =
  "Drawn as a game sprite for an isometric action-adventure game, seen from a high three-quarter angle (the camera is above, looking down at about 50 degrees). The whole subject is visible, centred, with empty space around it. No ground, no floor, no cast shadow, no text.";
const ON_LIGHT = "The background is a completely plain, flat, light grey with nothing in it.";
const ON_DARK = "The background is a completely plain, flat, dark navy blue with nothing in it.";

const HUNTER =
  "the Relic Hunter, an original character: an agile explorer in a long dark charcoal high-collared coat with thin glowing cyan seams, short silver-white hair, dark fitted armour beneath the coat, a glowing cyan holographic device on the left wrist, sturdy boots, and a compact energy blade with a bright cyan blade. Slightly stylised heroic proportions and a clear silhouette.";
const NOVA =
  "NOVA, a small friendly floating robot companion: a big round head of glossy pearl-white metal with soft lilac shading, two very large round glossy black eyes each with a big glowing cyan oval pupil, a simple glowing cyan line for a mouth, and a little rounded pearl-white body with two short stubby arms and no legs, surrounded by a soft cyan-white glow.";

// from: the reference image a pose is drawn from, in images/relic.
const SPRITES = {
  "hunter-reference": {
    reference: true,
    on: ON_LIGHT,
    prompt: `A character design for ${HUNTER} Standing relaxed, facing the viewer, the lit blade held low in the right hand.`,
  },
  "hunter-down": {
    from: "hunter-reference",
    on: ON_LIGHT,
    prompt: `${HUNTER} Standing in a ready stance facing toward the viewer, the lit blade held low in the right hand.`,
  },
  "hunter-up": {
    from: "hunter-reference",
    on: ON_LIGHT,
    prompt: `${HUNTER} Seen from behind, facing directly away from the viewer, the back of the coat and the back of the head visible, the lit blade held low in the right hand.`,
  },
  "hunter-side": {
    from: "hunter-reference",
    on: ON_LIGHT,
    prompt: `${HUNTER} Facing to the right in side profile, in mid-stride as if running to the right, coat trailing behind, the lit blade held low and back.`,
  },
  "hunter-raise": {
    from: "hunter-reference",
    on: ON_LIGHT,
    prompt: `${HUNTER} Facing the viewer with both arms raised high above the head in triumph, as if lifting up a treasure, head tilted up.`,
  },
  "nova-idle": {
    from: "nova-reference",
    on: ON_DARK,
    prompt: `${NOVA} Hovering calmly, turned slightly to the right, eyes open and relaxed, a small gentle smile, arms at its sides.`,
  },
  "nova-scanning": {
    from: "nova-reference",
    on: ON_DARK,
    prompt: `${NOVA} Concentrating and leaning forward to the right, both eyes projecting a wide flat fan of bright cyan scanning light forward and to the right, mouth a small determined line.`,
  },
  "nova-beam": {
    from: "nova-reference",
    on: ON_DARK,
    prompt: `${NOVA} Pointing to the right with one little arm fully outstretched, a small bright cyan spark of energy at the tip of that arm, eyes narrowed in concentration and looking to the right, a determined smile.`,
  },
  "nova-alarmed": {
    from: "nova-reference",
    on: ON_DARK,
    prompt: `${NOVA} Alarmed: eyes very wide with small pupils, mouth a round open "o", both little arms thrown up, leaning back.`,
  },
  "nova-celebrating": {
    from: "nova-reference",
    on: ON_DARK,
    prompt: `${NOVA} Overjoyed: eyes squeezed into happy upward golden crescents, mouth open in a huge laughing smile, both little arms thrown high above its head.`,
  },
  "nova-skeptical": {
    from: "nova-reference",
    on: ON_DARK,
    prompt: `${NOVA} Unconvinced: one eye half closed and the other wide like a raised eyebrow, mouth a flat wavy line, head tilted, little arms folded across its body.`,
  },
  drone: {
    on: ON_LIGHT,
    prompt:
      "A small hostile patrol drone robot: a hovering wedge-shaped body of dark gunmetal about the size of a large dog, one angry glowing red-orange sensor eye, two small side thrusters glowing magenta, and a pair of short pincer arms. Facing the viewer.",
  },
  sentinel: {
    on: ON_LIGHT,
    prompt:
      "A large hostile guardian robot, twice the height of a person: a heavy armoured torso of ancient dark bronze and black metal with glowing magenta-red seams, a single horizontal red visor, massive arms ending in heavy round resonator hammers, standing on two thick legs. Facing the viewer in a threatening stance.",
  },
  guildmaster: {
    on: ON_LIGHT,
    prompt:
      "The Guildmaster, an original character: an older woman engineer with one cybernetic arm, a long dark teal coat, amber-lit goggles pushed up on grey braided hair, standing with arms crossed and a wry smile, facing the viewer.",
  },
  node: {
    on: ON_LIGHT,
    prompt:
      "An ancient energy node: a waist-high pylon of engraved dark metal with a clear crystal sphere held at the top, the sphere dark and unlit, thick cables at the base.",
  },
  board: {
    on: ON_LIGHT,
    prompt:
      "A holographic expedition board: a wide free-standing console of dark metal projecting a tall cyan holographic panel that shows abstract map shapes and glowing markers.",
  },
  shard: {
    on: ON_DARK,
    prompt:
      "A small glowing data shard: a single floating fragment of amber crystal with fine golden circuitry inside it.",
  },
  pillar: {
    on: ON_LIGHT,
    prompt:
      "A tall resonator pillar of dark metal and glass, taller than a person, wrapped in dim cyan rings of light, on a heavy base.",
  },
  "hovercraft-reference": {
    reference: true,
    on: ON_LIGHT,
    prompt:
      "A design for a futuristic one-person hovercraft, a cross between a sports motorcycle and a compact speeder: a long, low, aerodynamic body of dark titanium and graphite with sharp angular lines, thin gold accent lines, a small open cockpit seat with handlebars, and two glowing cyan antigravity engine pods beneath it in place of wheels. Seen exactly from the side, nose pointing to the right, floating level. Sleek, fast and desirable.",
  },
  hovercraft: {
    from: "hovercraft-reference",
    on: ON_LIGHT,
    prompt:
      "The same hovercraft, seen from the side with its nose pointing to the right, floating level a little above the ground with its cyan engine pods glowing. Nobody is riding it.",
  },
  "hovercraft-ridden": {
    from: "hovercraft-reference",
    on: ON_LIGHT,
    prompt:
      "The same hovercraft, seen from the side with its nose pointing to the right, flying fast with its cyan engine pods blazing. A rider sits on it leaning forward over the handlebars: an agile figure in a long dark charcoal high-collared coat with thin glowing cyan seams streaming behind, short silver-white hair.",
  },
  rider: {
    on: ON_LIGHT,
    prompt:
      "A hostile security rider on a hover-motorcycle, an original design: a low, heavy, aggressive bike of matte black armour plating with glowing red light strips and a single red antigravity engine pod beneath it in place of wheels. Its rider is a faceless enforcement trooper in black segmented armour and a full helmet with a narrow glowing red visor, crouched low over the handlebars. Seen exactly from the side, nose pointing to the right, floating level, flying fast. Menacing.",
  },
  "auditor-reference": {
    reference: true,
    on: ON_LIGHT,
    prompt:
      "A character design for the Auditor, an original character: a security intelligence that has given itself a body. A tall, slender, severe humanoid machine of polished black glass and white ceramic plates, with a smooth featureless face crossed by one thin horizontal glowing red visor line, a high rigid collar, long narrow coat-like armour panels falling to the ankles, thin red light seams, and a halo of three thin red scanning rings turning slowly behind its head. Elegant, cold and exacting, not monstrous. Full figure, standing upright with its hands folded behind its back, facing the viewer.",
  },
  auditor: {
    from: "auditor-reference",
    on: ON_LIGHT,
    prompt:
      "The same character, full figure, standing upright with its hands folded behind its back, facing the viewer, head tilted very slightly in judgement.",
  },
  "auditor-strike": {
    from: "auditor-reference",
    on: ON_LIGHT,
    prompt:
      "The same character, full figure, turned to face left, one arm thrust straight out to the left with the open palm forward and a bright red light gathering in the palm, its scanning rings flaring. An accusing, decisive pose.",
  },
  "auditor-yield": {
    from: "auditor-reference",
    on: ON_LIGHT,
    prompt:
      "The same character, full figure, facing the viewer, head bowed and one hand raised open at its side in concession, its red lights dimmed. A graceful, reluctant acknowledgement.",
  },
  keeper: {
    on: ON_LIGHT,
    prompt:
      "The Keeper of Echoes, an original character: a tall, elderly man with a kind, weathered face and a short white beard, in long layered robes of deep midnight blue trimmed with gold, a mantle of small golden geometric plates over his shoulders, holding a slender staff topped with a softly glowing golden crystal. Standing calmly, facing the viewer, with a warm, slightly weary expression.",
  },
  beacon: {
    on: ON_DARK,
    prompt:
      "A festival beacon: a tall, slender ancient monument of engraved dark metal and gold, taller than a house, rising to a cage of golden rings that holds a large crystal, the crystal dim with only a faint golden glow inside it, on a broad stepped base.",
  },
  graft: {
    on: ON_LIGHT,
    prompt:
      "An abstract alien object, an original design, half grown and half built: an enormous towering irregular column as big as a truck, like a slumped pile of machinery that living tissue has grown over and through. Smooth bulging lobes of wet dark violet tissue and translucent membrane are fused around tall black metal pylons, ribbed machine housings and coils, threaded with thick black cables and tubes of glowing magenta fluid, with clusters of round glowing magenta sacs scattered irregularly over it. Its base spreads into a wide skirt of trailing cables on the ground. The whole shape is a lumpy, lopsided, rounded mound with no symmetry. It has no head, no skull, no face, no eyes, no mouth, no teeth, no horns, no spikes, no claws, no legs, no arms, no hands, no wings and no tail, and it does not resemble any animal, monster, dragon, insect, sea creature, plant or person. Seen exactly from the side. Eerie and unidentifiable.",
  },
  bloom: {
    on: ON_LIGHT,
    prompt:
      "A hostile biological-technological being, an original design: a huge floating mass as big as a bus, half grown and half built. An irregular drifting cluster of translucent dark violet membranes and bladders stretched between pale grown bone-like spars and black metal rings, veined with glowing green fluid, with small metal thruster nodules fused into it and a heavy bunch of swollen glowing green spore sacs hanging beneath. It has no head, no face, no eyes, no mouth, no legs, no arms, no wings, no tail and no fur, scales or feathers, and it does not resemble any animal, insect, sea creature, plant or person: its shape is abstract, asymmetrical and unidentifiable. Seen from the side and slightly below, floating in the air. Eerie and alien.",
  },
  mote: {
    on: ON_LIGHT,
    prompt:
      "A small hostile biological-technological thing, an original design, about the size of a football: a lopsided knot of wet dark violet tissue grown around a cracked black metal shell, with one glowing magenta fluid core showing through gaps, a few short stubs of cable and two tiny glowing thruster nodules. It hovers. It has no head, no face, no eyes, no mouth, no legs, no arms, no wings, no tail and no fur, scales or feathers, and it does not resemble any animal, insect, sea creature, plant or person: its shape is abstract, asymmetrical and unidentifiable. Seen from the side, flying to the right. Small, quick and unsettling.",
  },
  juggernaut: {
    on: ON_LIGHT,
    prompt:
      "A hostile armoured security pursuit vehicle, an original design: a huge, heavy, wedge-nosed hover-truck of thick matte black armour plating, twice as long as a car, with a massive reinforced ram prow, narrow glowing red slit windows, red warning light strips along its flank and three big red antigravity engine pods beneath it in place of wheels. Seen exactly from the side, nose pointing to the right, floating level, charging forward. Brutal and unstoppable.",
  },
  treasure: {
    on: ON_DARK,
    prompt:
      "A small ancient treasure: a faceted golden reliquary capsule about the size of a lantern, of finely engraved gold with a glowing amber crystal core visible through an open lattice, floating. Precious and inviting.",
  },
  "relic-sonic-core": {
    on: ON_DARK,
    prompt:
      "The Sonic Core, an ancient relic: a golden ring-shaped resonator of finely engraved metal around a glowing amber crystal heart, with faint ripples of golden light spreading from it like sound waves.",
  },
  "relic-quantum-compass": {
    on: ON_DARK,
    prompt:
      "The Quantum Compass, an ancient relic: a golden compass-like device with three floating concentric engraved rings and a needle made of cyan light.",
  },
};

const project = process.env.VERTEX_PROJECT?.trim();
const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!project && !apiKey) {
  console.error("Set VERTEX_PROJECT or GEMINI_API_KEY in .env.local first.");
  process.exit(1);
}
const ai = project
  ? new GoogleGenAI({
      vertexai: true,
      project,
      location: process.env.VERTEX_LOCATION?.trim() || "us-central1",
    })
  : new GoogleGenAI({ apiKey });
const fallbackAi = project
  ? new GoogleGenAI({ vertexai: true, project, location: FALLBACK.location })
  : null;

const args = process.argv.slice(2);
const force = args.includes("--force");
const wanted = args.filter((arg) => !arg.startsWith("--"));
const want = (name) => !wanted.length || wanted.includes(name);

const imagePart = (file) => ({
  inlineData: { data: readFileSync(file).toString("base64"), mimeType: "image/png" },
});

async function requestImage(client, model, parts, wide) {
  const response = await client.models.generateContent({
    model,
    contents: [{ role: "user", parts }],
    config: {
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      ...(wide ? { imageConfig: { aspectRatio: "16:9" } } : {}),
    },
  });
  const image = (response.candidates?.[0]?.content?.parts ?? []).find(
    (part) => part.inlineData?.data,
  )?.inlineData;
  if (!image?.data) throw new Error("no image returned");
  return Buffer.from(image.data, "base64");
}

async function draw(parts, wide) {
  try {
    return { bytes: await requestImage(ai, MODEL, parts, wide), via: MODEL };
  } catch (first) {
    if (!fallbackAi) throw first;
    return {
      bytes: await requestImage(fallbackAi, FALLBACK.model, parts, wide),
      via: FALLBACK.model,
    };
  }
}

function toPng(bytes, file) {
  writeFileSync(file, bytes);
  try {
    execFileSync("sips", ["-s", "format", "png", file, "--out", file], { stdio: "ignore" });
  } catch {
    // No sips (not macOS): keep the bytes as returned.
  }
}

// name -> { file it ends up in, how to make it, what it must wait for }
const jobs = [];
for (const [name, description] of Object.entries(ROOMS)) {
  const file = path.join(roomDir, `${name}.jpg`);
  jobs.push({
    name,
    file,
    make: async () => {
      const { bytes, via } = await draw(
        [{ text: `${description} ${ROOM_VIEW} ${STYLE}` }],
        true,
      );
      const raw = path.join(sourceDir, `${name}.png`);
      toPng(bytes, raw);
      execFileSync(
        "sips",
        ["-s", "format", "jpeg", "-s", "formatOptions", "88", raw, "--out", file],
        { stdio: "ignore" },
      );
      return via;
    },
  });
}
for (const [name, description] of Object.entries(STRIPS)) {
  const file = path.join(roomDir, `${name}.jpg`);
  jobs.push({
    name,
    file,
    make: async () => {
      // The first strip sets the layout; the others are drawn to match it,
      // because the model otherwise puts the road in perspective.
      const layout = path.join(sourceDir, "strip-yard.png");
      const matched = name !== "strip-yard" && existsSync(layout);
      const { bytes, via } = await draw(
        [
          ...(matched ? [imagePart(layout)] : []),
          {
            text: `${
              matched
                ? "Draw a new background with exactly the same camera, the same flat projection and the same layout as the reference image: buildings flat-on across the top half, and the same flat horizontal road band with horizontal lane lines across the bottom half, filling the whole frame edge to edge with no black bars. Only the place is different. The new place: "
                : ""
            }${description} ${STRIP_VIEW} ${STYLE}`,
          },
        ],
        true,
      );
      const raw = path.join(sourceDir, `${name}.png`);
      toPng(bytes, raw);
      execFileSync(
        "sips",
        ["-s", "format", "jpeg", "-s", "formatOptions", "88", raw, "--out", file],
        { stdio: "ignore" },
      );
      return via;
    },
  });
}
for (const [name, sprite] of Object.entries(SPRITES)) {
  const file = sprite.reference
    ? path.join(sourceDir, `${name}.png`)
    : path.join(spriteDir, `${name}.png`);
  const needs = sprite.from ? path.join(sourceDir, `${sprite.from}.png`) : null;
  jobs.push({
    name,
    file,
    needs,
    make: async () => {
      const text = `${needs ? "Draw this exact same character again in a new pose, with the same design, proportions, colours and materials: " : ""}${sprite.prompt} ${SPRITE_VIEW} ${sprite.on} ${STYLE}`;
      const { bytes, via } = await draw([...(needs ? [imagePart(needs)] : []), { text }], false);
      if (sprite.reference) {
        toPng(bytes, file);
        return via;
      }
      const raw = path.join(sourceDir, `${name}.raw.png`);
      toPng(bytes, raw);
      const size = execFileSync("swift", [cutout, raw, file, "512"], {
        stdio: ["ignore", "pipe", "ignore"],
      })
        .toString()
        .trim();
      execFileSync("rm", [raw]);
      return `${via}, cut out at ${size}`;
    },
  });
}

for (const dir of [sourceDir, roomDir, spriteDir]) mkdirSync(dir, { recursive: true });
const forced = new Set();
let missing = [];
for (let round = 1; round <= ROUNDS; round += 1) {
  missing = [];
  for (const job of jobs) {
    if (!want(job.name)) continue;
    const redo = force && !forced.has(job.name);
    if (existsSync(job.file) && !redo) continue;
    if (job.needs && !existsSync(job.needs)) {
      missing.push(job.name);
      continue;
    }
    const startedAt = Date.now();
    try {
      const note = await job.make();
      forced.add(job.name);
      console.log(`${job.name}: ${note} in ${Math.round((Date.now() - startedAt) / 1000)}s`);
    } catch (caught) {
      missing.push(job.name);
      console.log(`${job.name}: refused (${String(caught?.message ?? caught).slice(0, 80)})`);
    }
  }
  if (!missing.length) break;
  console.log(`Round ${round}: ${missing.length} still missing.`);
  if (round < ROUNDS) await new Promise((resolve) => setTimeout(resolve, ROUND_PAUSE_MS));
}
console.log(missing.length ? `Still missing: ${missing.join(", ")}` : "All assets ready.");
process.exit(missing.length ? 1 : 0);
