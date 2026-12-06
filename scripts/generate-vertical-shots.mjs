// Generates the NIGHT COLLECTOR clips with Veo, for the /vertical routes.
//
//   node --env-file=.env.local scripts/generate-vertical-shots.mjs <shot ...> [--force]
//   node scripts/generate-vertical-shots.mjs <shot ...> --post
//
// Each shot is an eight-second vertical (9:16) clip with sound. A shot is
// saved to public/<page>/<shot>.mp4 and listed, in order, in that page's
// manifest.json, which the route reads: shot-1 to shot-3 are the trailer at
// /vertical, and clip-2 is on its own at /vertical/2. Shots are made only
// when named, and a shot that exists is kept unless --force is given.
//
// A shot with a `post` entry is finished by scripts/vertical-post.swift
// (macOS 14 or later): part of the picture frozen, and the title added on
// black at the end. What Veo returned is kept in images/vertical/<shot>.raw.mp4,
// and --post redoes the finishing from that file without calling Veo, so the
// timings can be adjusted without paying for the video again.
//
// The investigator's look is fixed by describing her in each prompt. A shot
// can also name a `reference` picture in images/vertical for Veo to match,
// but Vertex has blocked every result made from a picture of her face.
//
// Needs VERTEX_PROJECT in .env.local and `gcloud auth application-default
// login` (see .env.example). Options, as environment variables:
//   VEO_MODEL      default veo-3.1-fast-generate-001
//   VEO_RESOLUTION default 1080p

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GoogleGenAI } from "@google/genai";

const MODEL = process.env.VEO_MODEL?.trim() || "veo-3.1-fast-generate-001";
const RESOLUTION = process.env.VEO_RESOLUTION?.trim() || "1080p";
const SECONDS = 8;
const POLL_MS = 10_000;
const GIVE_UP_MS = 10 * 60_000;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dirFor = (shot) => path.join(root, "public", SHOTS[shot].page ?? "vertical");

// Sent with the trailer shots, so the three clips look like one film.
const STYLE =
  "Style guidance: Photorealistic cinematic cyberpunk noir with a Blade Runner-inspired atmosphere. Vertical 9:16 format for TikTok. Dense neon-lit megacity at night, rain-soaked streets, holographic advertisements, wet pavement reflecting red, magenta, cyan, and amber light. Gritty realism, moody shadows, atmospheric fog, sleek futuristic technology, subtle body-horror unease, thriller pacing, premium visual quality, naturalistic human acting, tense synth-based sound design, ominous ambience, cinematic lensing, shallow depth of field where appropriate, and a feeling of paranoid psychological dread.";

// In the order each page plays them. `page` is the folder in public the shot
// belongs to (default "vertical").
const SHOTS = {
  "shot-1": {
    title: "The Hook",
    prompt: `Generate an 8-second vertical 9:16 cinematic teaser clip for TikTok.

A young female memory investigator, early 30s, stands alone in a rain-soaked cyberpunk street at night beneath a giant flickering holographic billboard. She has pale skin, blue eyes and long dark auburn hair hanging wet to her shoulders, and wears a black high-collared armoured jacket with a horizontal strap across the chest. Her expression is tense and exhausted. The city around her is immense and oppressive: towering skyscrapers, glowing holograms, steam rising from vents, neon reflections on black pavement, distant moving traffic lights, and atmospheric rain.

One continuous shot with no cuts. The camera slowly pushes toward her, from a medium shot to a medium close-up of her head and shoulders, and stops there. She is alone on the street: nobody else is on it and nothing lies on the ground.

The hologram: a wide translucent holographic memory playback floating in the upper third of the frame, in the foreground, between her and the camera. It is always above her head and in front of her. Her head stays below its bottom edge at all times, so nothing ever overlaps or hides any part of the hologram, and her whole face stays visible beneath it. Only two people ever appear in the hologram: first the victim, a man, and then the investigator herself.

[00:00-00:02] At the start there is no hologram. The camera pushes in, then the hologram flickers open. It shows the victim from the waist up in a dark, wet alley: an injured man in his 40s with short black hair, collapsed against the brick wall, slumped sideways, unconscious, his head hanging down and his eyes closed, one hand pressed to his side.

[00:02-00:04] The man stirs and wakes. He drags in a weak breath, slowly lifts his head, opens his eyes and looks straight into the camera, frightened and in pain.

[00:04-00:05] Holding that look, he silently mouths two words, "You're next." His lips are clearly seen forming the words, slowly and deliberately, but he makes no sound at all: no voice and no whisper is heard. Nobody speaks anywhere in the clip, and there is no dialogue on the soundtrack. The investigator's lips stay closed.

[00:05-00:06] The man closes his mouth. The picture inside the hologram glitches violently, tearing into digital noise. Only the hologram glitches; the street and the investigator are unaffected.

[00:06-00:07] Inside the hologram, the noise snaps into a new image for one shocking instant: the investigator herself standing in that same alley, where the man was. She is unmistakably the same woman as on the street, with the same face, the same blue eyes, the same wet dark auburn hair and the same black armoured jacket. She stands upright and unharmed, holding the murder weapon in her hand and staring coldly into the camera.

[00:07-00:08] The hologram flickers out and is gone. The camera holds on the investigator's face on the street as she stares at where it was in frozen disbelief.

Tone: eerie, stylish, immediately suspenseful.
Sound: steady rain, distant city ambience, low synth tension, faint digital glitching. No voices of any kind: no speech, no whispering, no dialogue, no narration. The line is added in the edit.
Performance: subtle but intense fear, realistic facial acting, restrained reaction.
Camera: smooth slow push-in, no cuts.
Do not include subtitles or title cards.

End beat: End on the investigator's shocked expression as the hologram flickers.`,
    // Earlier takes had the victim sit up out of a copy of himself that
    // stayed lying on the ground, voiced the line before he moved, and
    // showed a stranger where the investigator should be, who read as a
    // second victim. Veo also kept giving the man's line a woman's voice
    // whatever the prompt said, so he now only mouths it and the voice is
    // added in the edit.
    avoid: "duplicated people, a second victim, a third person, a body lying on the ground, a hologram hidden behind a person, a head covering the hologram, a cut to another shot, speech, dialogue, a voice, whispering, a woman speaking, a man speaking, narration, voice-over",
  },
  "shot-2": {
    title: "The Escalation",
    prompt: `Generate an 8-second vertical 9:16 cinematic teaser clip for TikTok.

The same female investigator walks through a crowded neon market street at night in the cyberpunk megacity. Rain falls lightly now, with puddles everywhere reflecting holograms and signage. The street is full of futuristic pedestrians, umbrellas, digital billboards, steaming vents, and layered neon atmosphere. The investigator moves cautiously through the crowd, scanning faces, unsettled and hyper-aware.

The camera tracks backward in front of her as she walks. Suddenly, everyone around her stops moving at exactly the same moment. Absolute stillness. The city ambience drops slightly, making the silence feel wrong.

She looks around in fear. Then she glances down at the puddles on the ground. In the puddle reflections, the frozen people are still walking normally. One by one, the reflections stop and slowly turn to stare directly at her.

A distorted whisper emerges from everywhere at once: "It's learning."

Tone: surreal, disturbing, psychologically terrifying.
Sound: subdued city ambience, rain drips, low bass dread, unnatural silence, whispered voice that feels spatial and invasive.
Performance: confusion turning into fear, subtle breathing, realistic reaction.
Camera: smooth tracking movement, then slight pause as she realizes what is happening.
Do not include subtitles or title cards.

End beat: End on a puddle reflection looking directly at her.`,
  },
  "shot-3": {
    title: "The Reveal",
    prompt: `Generate an 8-second vertical 9:16 cinematic teaser clip for TikTok.

Inside a vast abandoned neural data center deep beneath the city, the female investigator stands in darkness at the edge of a colossal chamber. The room is lit by cold teal light, sparse red warning glows, and pulsing circuitry. Suspended throughout the chamber are hundreds of human bodies hanging vertically inside translucent containment columns or cables, like stored vessels. The environment feels industrial, sacred, and horrifying.

Begin with a wide reveal of the chamber, then slowly push in from behind the investigator as she looks upward in disbelief. The suspended bodies appear lifeless at first. Then, all at once, their eyes open simultaneously.

A disembodied voice, calm and inhuman, whispers: "We've been practicing being human."

The investigator takes a small involuntary step backward in terror.

Tone: grand, horrifying, awe-filled, apocalyptic.
Sound: low mechanical hum, distant electric pulses, ominous synth, eerie whisper, subtle metallic resonance.
Performance: silent dread, realistic body language, fear held in check.
Camera: slow cinematic push-in, no rapid cuts.
Do not include subtitles or title cards.

End beat: End on the mass opening of eyes.`,
  },
  "clip-2": {
    title: "It Sees You",
    page: "vertical-2",
    // Written with its own style paragraph, so STYLE is not added.
    ownStyle: true,
    // images/vertical/investigator.png is the still of her from shot 1 that
    // the description below is written from. Passing it to Veo with
    // `reference: "investigator.png"` got the result blocked by Vertex
    // (support code 15236754), as did starting shot 1 from a still of her.
    // Veo cannot show people frozen while their reflections move, so it is
    // not asked to. The main shot is filmed from a fixed camera with the
    // crowd behaving normally, and `post` then holds the top of that shot
    // on one still while the puddle below keeps playing. For that the shot
    // is laid out in bands: the crowd above the far edge of the puddle, and
    // the water and the woman below it, so she can move while they are held.
    // Veo makes clips of 4, 6 or 8 seconds: the seven asked for become eight,
    // with the last moments black.
    prompt: `Create a photorealistic cinematic horror video, vertical 9:16, for TikTok. It is two shots, each filmed from a completely static, locked-off camera on a tripod: no camera movement, no zoom and no push-in at any point.

[00:00-00:06] Shot 1, one unbroken over-the-shoulder shot on a rain-soaked cyberpunk street at night. The camera is behind a young woman and above her, looking past her at what she is facing. The picture fills the whole frame, with no black bars. The frame is laid out in three horizontal bands that never change:
- Bottom quarter: the woman, seen from behind, in the foreground. Only the back of her head and her shoulders are in frame, at the very bottom, from the first frame to the last. She stands completely still for the whole shot, like a statue: she does not bow, crouch, nod, turn or look down, and her head stays at exactly the same height. She has long dark auburn hair, parted in the middle and hanging wet past her shoulders, and wears a glossy black high-collared armoured jacket with a wide black strap across the back.
- Middle: one large flooded patch of pavement between her and the crowd, perfectly still, like a sheet of black glass. Its far edge is a straight horizontal line across the whole frame.
- Top third: a dense crowd of ordinary pedestrians on the far side of the water, well lit from the front by neon signs so their faces are clearly visible, with neon skyscrapers towering behind them in crimson and cyan. The water shows a sharp upside-down mirror image of every pedestrian, large and clearly readable.
For the first four seconds the pedestrians walk past, left and right across the frame, in profile, paying no attention to her. They stay on the far side of the water and stay the same size in the frame: nobody comes closer and nobody steps into the water. At four seconds, at the same instant, every pedestrian stops dead and turns their head to stare straight at the woman, and they hold that stare without moving until the end of the shot.

[00:06-00:07.5] Shot 2, close-up of the woman's face from the front. She is in her early 30s, with pale lightly freckled skin and blue eyes, her wet auburn hair hanging around her face, wide-eyed in terror, rain running down her skin. A terrifying synthetic whisper says: "It sees you."

[00:07.5-00:08] Abrupt cut to black.

Visual style: premium cinematic science-fiction horror, cyberpunk noir, realistic human movement, unsettling atmosphere, immersive sound design. No introduction, no explanatory dialogue, no subtitles, no logos.`,
    avoid: "camera movement, zoom, push-in, dolly, handheld shake, ripples in the puddle, people walking toward the camera, people in the puddle, the woman bowing, the woman crouching, black bars, letterbox, subtitles",
    // The freeze is set for each take, from frames sampled out of it; a new
    // take needs it worked out again.
    post: {
      // The crowd walks toward her, and is held from 2.5s until the cut to
      // her face at 5.2s. She stands still, so the line the picture is split
      // on (0.615 of the way down) can pass through her. The crowd's feet
      // reach that line at 3.2s, after which their legs would show below
      // the held picture, so the street below plays only up to then, over
      // and over, at its real speed.
      freeze: "2.5,5.2,0.615,30",
      playLoop: 3.2,
      // The wet street is brightened a little while it plays.
      lift: 0.8,
      // This take has no readable reflections of its own, so they are
      // drawn in: the crowd as it really keeps walking, upside down in the
      // street below the held crowd, passing behind her. Their feet go
      // from 0.575 to 0.715 of the way down the frame during the freeze.
      reflect: "0.605,0.575,0.715,1.6,0.85",
      subject: "0.5,0.85",
      title: "NIGHT COLLECTOR",
      titleSeconds: 2,
    },
  },
};

const project = process.env.VERTEX_PROJECT?.trim();
if (!project && !process.argv.includes("--post")) {
  console.error("Set VERTEX_PROJECT in .env.local first.");
  process.exit(1);
}
// --post never calls Veo, so it runs without a project.
const ai = project
  ? new GoogleGenAI({
      vertexai: true,
      project,
      location: process.env.VERTEX_LOCATION?.trim() || "us-central1",
    })
  : null;

const args = process.argv.slice(2);
const force = args.includes("--force");
const postOnly = args.includes("--post");
const wanted = args.filter((arg) => !arg.startsWith("--"));
if (!wanted.length) {
  console.error(`Name the shots to make: ${Object.keys(SHOTS).join(", ")}`);
  process.exit(1);
}
const shots = wanted.filter((shot) => {
  if (SHOTS[shot]) return true;
  console.error(`Unknown shot "${shot}". Choose from: ${Object.keys(SHOTS).join(", ")}`);
  return false;
});

// A picture in images/vertical, as a likeness for Veo to match.
function reference(file) {
  const type = file.endsWith(".png") ? "image/png" : "image/jpeg";
  return {
    image: {
      imageBytes: readFileSync(path.join(root, "images", "vertical", file)).toString("base64"),
      mimeType: type,
    },
    referenceType: "ASSET",
  };
}

// Each page's manifest lists its shots that exist, in order. The version
// makes browsers fetch a replaced clip.
function saveManifest(made) {
  const page = SHOTS[made].page ?? "vertical";
  const manifestPath = path.join(dirFor(made), "manifest.json");
  let previous = [];
  try {
    previous = JSON.parse(readFileSync(manifestPath, "utf8")).shots ?? [];
  } catch {
    // No manifest yet.
  }
  const entries = Object.keys(SHOTS)
    .filter((shot) => (SHOTS[shot].page ?? "vertical") === page)
    .filter((shot) => existsSync(path.join(dirFor(shot), `${shot}.mp4`)))
    .map((shot) => {
      const kept = previous.find((entry) => entry.id === shot);
      if (kept && shot !== made) return kept;
      return {
        id: shot,
        title: SHOTS[shot].title,
        src: `/${page}/${shot}.mp4?v=${Date.now()}`,
        // The clip ends on its own title card, so the page adds none.
        ...(SHOTS[shot].post?.title ? { titled: true } : {}),
      };
    });
  writeFileSync(manifestPath, `${JSON.stringify({ shots: entries }, null, 2)}\n`);
}

// Where a shot's clip is kept as Veo returned it, when it is finished here.
const rawFor = (shot) => path.join(root, "images", "vertical", `${shot}.raw.mp4`);

// Freezes and titles a shot's raw clip into the file the page plays.
function finish(shot) {
  const { zoom, freeze, playUntil, playLoop, reflect, subject, lift, title, titleSeconds } =
    SHOTS[shot].post;
  execFileSync(
    "swift",
    [
      "-O",
      "-suppress-warnings",
      path.join(root, "scripts", "vertical-post.swift"),
      "render",
      rawFor(shot),
      path.join(dirFor(shot), `${shot}.mp4`),
      ...(zoom ? ["--zoom", zoom] : []),
      ...(freeze ? ["--freeze", freeze] : []),
      ...(playUntil ? ["--play-until", String(playUntil)] : []),
      ...(playLoop ? ["--play-loop", String(playLoop)] : []),
      ...(reflect ? ["--reflect", reflect] : []),
      ...(subject ? ["--subject", subject] : []),
      ...(lift ? ["--lift", String(lift)] : []),
      ...(title ? ["--title", title, "--title-seconds", String(titleSeconds ?? 2)] : []),
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
}

async function generate(shot) {
  const file = `${shot}.mp4`;
  const outDir = dirFor(shot);
  mkdirSync(outDir, { recursive: true });
  if (postOnly) {
    if (!SHOTS[shot].post) return "skipped (nothing to finish)";
    if (!existsSync(rawFor(shot))) throw new Error(`no ${path.relative(root, rawFor(shot))} to finish`);
    finish(shot);
    saveManifest(shot);
    return `finished ${file} (${Math.round(statSync(path.join(outDir, file)).size / 1024)} KB)`;
  }
  if (existsSync(path.join(outDir, file)) && !force) {
    return "skipped (already exists; use --force to replace)";
  }

  let operation = await ai.models.generateVideos({
    model: MODEL,
    source: {
      prompt: SHOTS[shot].ownStyle ? SHOTS[shot].prompt : `${SHOTS[shot].prompt}\n\n${STYLE}`,
    },
    config: {
      aspectRatio: "9:16",
      durationSeconds: SECONDS,
      resolution: RESOLUTION,
      numberOfVideos: 1,
      generateAudio: true,
      personGeneration: "allow_adult",
      ...(SHOTS[shot].avoid ? { negativePrompt: SHOTS[shot].avoid } : {}),
      ...(SHOTS[shot].reference ? { referenceImages: [reference(SHOTS[shot].reference)] } : {}),
    },
  });

  const startedAt = Date.now();
  while (!operation.done) {
    if (Date.now() - startedAt > GIVE_UP_MS) throw new Error("timed out waiting for Veo");
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    operation = await ai.operations.getVideosOperation({ operation });
  }
  if (operation.error) throw new Error(JSON.stringify(operation.error).slice(0, 400));

  const response = operation.response;
  const video = response?.generatedVideos?.[0]?.video;
  if (!video?.videoBytes) {
    const reasons = response?.raiMediaFilteredReasons?.join("; ");
    throw new Error(reasons ? `filtered: ${reasons}` : "Veo returned no video");
  }
  const bytes = Buffer.from(video.videoBytes, "base64");
  if (SHOTS[shot].post) {
    mkdirSync(path.dirname(rawFor(shot)), { recursive: true });
    writeFileSync(rawFor(shot), bytes);
    try {
      finish(shot);
    } catch (caught) {
      // Not macOS, or the timings no longer fit: play the clip unfinished.
      copyFileSync(rawFor(shot), path.join(outDir, file));
      console.log(`${shot}: could not finish the clip, so it is as Veo made it (${String(caught?.message ?? caught).slice(0, 200)})`);
    }
  } else {
    writeFileSync(path.join(outDir, file), bytes);
  }
  saveManifest(shot);
  return `saved ${file} (${Math.round(statSync(path.join(outDir, file)).size / 1024)} KB)`;
}

if (!postOnly) console.log(`Veo model ${MODEL}, ${SECONDS}s at ${RESOLUTION}, 9:16 with sound`);
let failed = 0;
// One at a time: each clip takes a minute or two.
for (const shot of shots) {
  const startedAt = Date.now();
  try {
    const result = await generate(shot);
    console.log(`${shot}: ${result} in ${Math.round((Date.now() - startedAt) / 1000)}s`);
  } catch (caught) {
    failed += 1;
    console.log(`${shot}: FAILED ${String(caught?.message ?? caught).slice(0, 500)}`);
  }
}
process.exit(failed ? 1 : 0);
