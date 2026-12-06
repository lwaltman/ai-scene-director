"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { Reality, TitleCard } from "@/components/reality/reality";
import { ReturnVeil, Transition } from "@/components/reality/transition";
import {
  ANOMALY_DELAY_MS,
  CROSSING,
  DEMO_LINES,
  IN_NEON,
  ON_FOOT,
  type OrbMood,
  RETURN_MS,
  SCRIPT,
  SHORT_TRANSIT_MS,
  SKIPPABLE,
  type Speaker,
} from "@/lib/reality/narrative";
import * as audio from "@/lib/relic/audio";
import { command, onGameEvent } from "@/lib/relic/events";
import { useRelic } from "@/lib/relic/store";
import * as voice from "@/lib/relic/voice";

import { Dialogue, EscapeHud, Hud } from "./hud";
import { Tribunal } from "./tribunal";
import {
  AttunedPanel,
  TrovePanel,
  DefeatPanel,
  ExpeditionBoard,
  OffersPanel,
  PausePanel,
  RelicVault,
  TreasureReveal,
} from "./panels";

const CITY = "/relic/rooms/plaza.jpg";

const FAILURE_LINES = {
  not_configured: "I have no live channel to the merchants: no SimplyCodes key is configured.",
  access_pending: "SimplyCodes hasn't cleared our access yet, so I can't read live offers.",
  rate_limited: "We've hit the lookup limit for now. I'll try the merchants again later.",
  rate_capped: "We've used today's SimplyCodes lookups. I won't guess at what I can't read.",
  merchant_not_found: "SimplyCodes doesn't know that merchant by the name I gave it.",
  timeout: "The merchants are slow to answer tonight.",
  unavailable: "I can't raise the commerce network right now.",
} as const;

/**
 * The Phaser canvas. The game is created once, in the browser, as soon as
 * the page opens, so its art loads while the user is still shopping. React
 * never re-creates it.
 */
function GameCanvas() {
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let stopped = false;
    let destroy: (() => void) | null = null;
    void import("@/game/relic/game").then(({ createGame, activeRoom, activeEscape }) => {
      if (stopped || !hostRef.current) return;
      const game = createGame(hostRef.current);
      destroy = () => game.destroy(true);
      if (process.env.NODE_ENV !== "production") {
        // For checking the game from the browser console.
        (window as unknown as Record<string, unknown>).__relic = {
          probe: () => activeRoom(game).probe(),
          place: (x: number, y: number) => activeRoom(game).place(x, y),
          click: (x: number, y: number) => activeRoom(game).click(x, y),
          escape: () => activeEscape(game).probe(),
          autopilot: (on: boolean) => {
            activeEscape(game).autopilot = on;
          },
          command,
          store: useRelic,
        };
      }
    });
    return () => {
      stopped = true;
      destroy?.();
    };
  }, []);
  return <div ref={hostRef} className="rh-canvas" />;
}

/**
 * Shown whenever the Axioms truth graph is asked something: the name of the
 * tool, what was asked, and what came back. It stays a moment after the
 * answer so it can be read.
 */
function ToolCall() {
  const call = useRelic((state) => state.consultCall);
  const consulting = useRelic((state) => state.consulting);
  const truth = useRelic((state) => state.truth);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!call) return;
    setShown(true);
    if (consulting) return;
    const timer = setTimeout(() => setShown(false), 2_800);
    return () => clearTimeout(timer);
  }, [call, consulting]);
  if (!call) return null;
  const answer = consulting
    ? "asking…"
    : truth?.status === "ok"
      ? `${truth.laws.length} rules for ${truth.category.replace(/-/g, " ")}`
      : truth?.status === "guessed"
        ? `no category for this; nearest is ${truth.nearest}, not shown`
        : truth
          ? truth.status.replace(/_/g, " ")
          : "";
  return (
    <AnimatePresence>
      {shown && (
        <motion.p
          key={call.at}
          className={`rh-toolcall${consulting ? " rh-toolcall-busy" : ""}`}
          role="status"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <i aria-hidden="true" />
          <code>axioms_consult</code>
          <span>
            {call.topic}
            {call.question && call.question !== call.topic ? ` · ${call.question}` : ""}
          </span>
          <b>→ {answer}</b>
        </motion.p>
      )}
    </AnimatePresence>
  );
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
// A line is on screen for at least its scripted time, and until it has been
// said aloud, within reason.
const VOICE_PATIENCE_MS = 12_000;
const heard = (text: string, ms: number, who: Speaker) =>
  Promise.all([wait(ms), Promise.race([voice.speak(text, who), wait(Math.max(ms, VOICE_PATIENCE_MS))])]);

/**
 * Runs the opening chapter. Each stage plays its lines and cue, asks the
 * game for whatever happens in it, then moves on: by time, by the user's
 * choice, or when the game reports that the player has done something. It
 * reads nothing from commerce: research is reported from real request
 * events, separately, in lines of its own.
 */
function useNarrative() {
  const stage = useRelic((state) => state.stage);
  // What is being said on the shopping page. In the city, lines go to the
  // game's dialogue box instead.
  const [line, setLine] = useState("");
  const [speaker, setSpeaker] = useState<Speaker>("nova");
  const [short, setShort] = useState(false);
  // True once the tribunal's opening words are over and the two sides may speak.
  const [court, setCourt] = useState(false);
  const anomalyArmed = useRef(false);
  const courtBound = useRef(false);

  // Start: read what is saved, then greet.
  useEffect(() => {
    void Promise.resolve(useRelic.persist.rehydrate()).then(() => {
      const state = useRelic.getState();
      // ?intro=1 plays the opening again.
      const query = new URLSearchParams(window.location.search);
      if (query.get("intro") === "1") useRelic.setState({ discovered: false });
      // The short cut of the opening is what plays. ?full=1 plays it at full
      // length; ?demo=1 also starts it over, as ?intro=1 does.
      useRelic.setState({ demo: query.get("full") !== "1" });
      if (query.get("demo") === "1") useRelic.setState({ discovered: false });
      state.setStage("NOVA_GREETING");
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const state = () => useRelic.getState();
    if (stage !== "TRIBUNAL") setCourt(false);
    const inCity = IN_NEON.includes(stage);
    audio.setWorld(inCity && stage !== "RETURNING_TO_REALITY");
    const say = (text: string, who: Speaker = "nova") => {
      if (inCity) {
        if (text) state().say(who === "system" ? "alarmed" : "idle", text, who);
      } else {
        setSpeaker(who);
        setLine(text);
      }
    };

    const run = async () => {
      const beat = SCRIPT[stage];

      if (stage === "NOVA_GREETING" && state().discovered) {
        say("Welcome back. What are we looking for?");
        state().setStage("SHOPPING_READY");
        return;
      }
      // A later crossing: straight to the plaza.
      if (stage === "DIMENSIONAL_TRANSIT" && short) {
        audio.sfx.tunnel();
        await wait(SHORT_TRANSIT_MS);
        while (!cancelled && !state().ready) await wait(150);
        if (cancelled) return;
        state().setStage("NEON_MODE_ACTIVE");
        command({ type: "ARRIVE", full: false });
        return;
      }
      if (stage === "TRANSIT_DISTRICT_ARRIVAL") {
        setLine("");
        audio.sfx.arrive();
        command({ type: "ARRIVE", full: true });
        // NOVA_MATERIALIZED, from the game, moves the story on.
        return;
      }
      if (stage === "RETURNING_TO_REALITY") {
        audio.sfx.portal();
        await wait(RETURN_MS);
        if (cancelled) return;
        setSpeaker("nova");
        setLine("We're back. Everything I found is still here.");
        state().setStage("SHOPPING_READY");
        return;
      }
      if (!beat) return;

      if (beat.cue) audio.sfx[beat.cue]();
      // Most things the game is asked to do happen as the stage begins. The
      // escape begins when its lines are over.
      if (beat.action && beat.action !== "START_ESCAPE") command({ type: beat.action });
      // The Keeper is given time to walk up before anyone speaks.
      if (beat.action === "KEEPER_APPROACH") await wait(state().demo ? 1_500 : 2_600);
      if (beat.action === "AUDITOR_APPEAR") {
        // The case is worked out, and the two sides begin writing, while the opening words are said.
        if (state().debate.status === "idle" || state().debate.status === "none") void state().prepareDebate();
        await wait(900);
      }
      const lines = (state().demo && DEMO_LINES[stage]) || beat.lines;
      for (const item of lines) {
        if (cancelled) return;
        say(item.text, item.who);
        // A line that simply waits for the player is not held for.
        await (item.ms > 20_000 ? wait(item.ms) : heard(item.text, item.ms, item.who ?? "nova"));
      }
      if (cancelled) return;
      if (beat.action === "START_ESCAPE") command({ type: "START_ESCAPE" });
      if (stage === "TRIBUNAL") {
        // The case may still be being set up: the rules are fetched and the two products named.
        const began = Date.now();
        while (!cancelled && state().debate.status === "preparing" && !state().debate.theCase && Date.now() - began < 16_000) {
          await wait(200);
        }
        if (cancelled) return;
        // With nothing to argue about, the Auditor has no case and withdraws.
        if (!state().debate.theCase) {
          say("There is nothing here to examine. Yet.", "system");
          await heard("There is nothing here to examine. Yet.", 2_400, "system");
          if (cancelled) return;
          command({ type: "AUDITOR_LEAVE", conceded: false });
          state().setStage("FESTIVAL_MISSION_REVEALED");
          return;
        }
        // Everyone is taken to the hall of judgement, and the hearing begins.
        // It ends when the shopper has ruled.
        command({ type: "AUDITOR_LEAVE", conceded: false });
        command({ type: "GO_TO_COURT" });
        await wait(1_700);
        if (cancelled) return;
        setCourt(true);
        return;
      }
      if (!beat.next) return;
      if (stage === "NOVA_GREETING") say("What are we looking for?");
      // The city must be ready to be shown before the tunnel ends.
      if (stage === "GATEWAY_DESTABILIZED") {
        if (!state().ready) say("Loading the city…");
        while (!cancelled && !state().ready) await wait(150);
        if (cancelled) return;
      }
      // The story is told; NOVA says where her real work has got to.
      if (stage === "FESTIVAL_MISSION_REVEALED" && !state().debate.verdict) {
        const report = shoppingReport();
        if (report) {
          state().say("idle", report);
          await heard(report, 3_800, "nova");
          if (cancelled) return;
        }
      }
      state().setStage(beat.next);
    };
    void run();
    return () => {
      cancelled = true;
    };
    // `short` is set together with the stage it applies to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  // Whatever is said is said aloud: lines on the shopping page here, and
  // lines in the city as they are set. A line the script is already speaking
  // is not started twice.
  useEffect(() => {
    if (line) void voice.speak(line, speaker);
  }, [line, speaker]);
  useEffect(
    () =>
      useRelic.subscribe((state, before) => {
        if (state.nova.at !== before.nova.at && state.nova.line) {
          void voice.speak(state.nova.line, state.nova.who);
        }
      }),
    [],
  );

  // What the player does in the game moves the story on.
  useEffect(() => {
    const once = new Set<string>();
    return onGameEvent((event) => {
      const state = useRelic.getState();
      switch (event.type) {
        case "NOVA_ASSEMBLING":
          audio.sfx.assemble();
          break;
        case "NOVA_MATERIALIZED":
          if (state.stage === "TRANSIT_DISTRICT_ARRIVAL") state.setStage("NOVA_MATERIALIZING");
          break;
        case "SECURITY_SHOT":
          audio.sfx.shot();
          break;
        case "ESCAPE_RIDERS":
          audio.sfx.alarm();
          break;
        case "ESCAPE_RIDER_DOWN":
          audio.sfx.hit();
          if (event.kind !== "rider" || once.has("rider")) break;
          once.add("rider");
          state.say("celebrating", "One fewer. I do admire their commitment to riding directly behind a cannon.");
          break;
        case "ESCAPE_ARMOUR":
          audio.sfx.locked();
          break;
        case "ESCAPE_SPORES":
          audio.sfx.dissolve();
          break;
        case "ESCAPE_LOOT":
          audio.sfx.tick();
          break;
        case "HOVERCRAFT_BOARDED":
          if (state.stage === "AMBUSH_STARTED") state.setStage("HOVERCRAFT_BOARDED");
          break;
        case "ESCAPE_SECTION":
          if (event.index === 0) once.clear();
          break;
        case "ESCAPE_LINE":
          state.say("idle", event.text, event.who);
          break;
        case "ESCAPE_QUIET": {
          // Only said if it is true.
          const report = state.looking
            ? "Your shopping search is still running, incidentally. I believe it may be the least unusual thing happening right now."
            : state.signals.some((signal) => signal.status === "detected")
              ? "Your shopping search has finished, incidentally. I believe it may be the least unusual thing to happen tonight."
              : "";
          if (report) state.say("idle", report);
          break;
        }
        case "ESCAPE_FIRED":
          audio.sfx.blade();
          break;
        case "ESCAPE_BOOSTED":
          audio.sfx.boost();
          if (once.has("boost")) break;
          once.add("boost");
          state.say("celebrating", "Excellent. Let's do more of that.");
          break;
        case "ESCAPE_HIT":
          audio.sfx.hurt();
          if (once.has("hit") || event.integrity <= 0) break;
          once.add("hit");
          state.say("alarmed", "That was closer than I would have preferred.");
          break;
        case "ESCAPE_RESTARTED":
          state.say("skeptical", "Let us pretend that did not happen. Again, from here.");
          break;
        case "ESCAPE_BARRIER":
          audio.sfx.barrier();
          break;
        case "ESCAPE_FINISHED":
          state.markDiscovered();
          // The research is done and the shopper's choices are known: the two sides start on their cases.
          void state.prepareDebate();
          if (state.stage === "ESCAPE") state.setStage("VEHICLE_PARKED");
          break;
      }
    });
  }, []);

  const submit = (request: string) => {
    const state = useRelic.getState();
    state.setStage("COMMERCE_RESEARCH_ACTIVE");
    setSpeaker("nova");
    setLine("Working out what would suit them, and where to look.");
    void state.planExpedition(request).then((ok) => {
      const now = useRelic.getState();
      if (now.stage === "COMMERCE_RESEARCH_ACTIVE") {
        const count = now.expedition?.merchants.length ?? 0;
        setLine(
          !ok
            ? "I couldn't work on that just now. Try me again."
            : count
              ? `I have some ideas. Checking ${count} ${count === 1 ? "store" : "stores"} that sell them for codes that really work.`
              : "That sounds more like an adventure than a shopping list. Tell me what, or who, you're shopping for.",
        );
      }
    });
    // The shard keeps its own time. It appears once, on the first request of
    // a first visit, whatever the merchants say or fail to say.
    if (!state.discovered && !anomalyArmed.current) {
      anomalyArmed.current = true;
      setTimeout(() => {
        const now = useRelic.getState();
        if (now.stage === "COMMERCE_RESEARCH_ACTIVE" || now.stage === "SHOPPING_READY") {
          now.setStage("ECHO_SHARD_DISCOVERED");
        }
      }, ANOMALY_DELAY_MS);
    }
  };

  // Research finishing is real, so it is said from the real result.
  const looking = useRelic((state) => state.looking);
  const planning = useRelic((state) => state.planning);
  useEffect(() => {
    const state = useRelic.getState();
    if (planning || looking || state.stage !== "COMMERCE_RESEARCH_ACTIVE") return;
    if (!state.expedition?.merchants.length) return state.setStage("SHOPPING_READY");
    const found = state.signals.filter((signal) => signal.status === "detected").length;
    const failed = state.signals.find((signal) => signal.status === "failed");
    setSpeaker("nova");
    setLine(
      found
        ? `${found} of ${state.signals.length} stores have working codes. What to actually buy is still an open question.`
        : failed
          ? FAILURE_LINES[failed.failure?.kind ?? "unavailable"]
          : "None of those stores has a working code right now, and I won't invent one. What to buy is still an open question.",
    );
    state.setStage("SHOPPING_READY");
  }, [looking, planning]);

  const orbMood: OrbMood =
    SCRIPT[stage] && stage !== "NOVA_GREETING" ? SCRIPT[stage]!.orb : planning || looking ? "thinking" : "idle";

  return {
    stage,
    line,
    speaker,
    short,
    orbMood,
    submit,
    investigate: () => {
      setShort(false);
      useRelic.getState().parkFragment(false);
      useRelic.getState().setStage("GATEWAY_OPENED");
    },
    keepShopping: () => {
      useRelic.getState().parkFragment(true);
      setSpeaker("nova");
      setLine("As you wish. It will keep. What are we looking for?");
      useRelic.getState().setStage("SHOPPING_READY");
    },
    reopen: () => useRelic.getState().setStage("INVESTIGATION_CHOICE"),
    /**
     * Straight to the hall of judgement, without the crossing or the chase:
     * the request is researched for real, as it would be on this page, and
     * then NOVA and the Auditor argue over it.
     */
    toCourt: async (request: string) => {
      if (courtBound.current) return;
      courtBound.current = true;
      try {
        const store = () => useRelic.getState();
        // What has already been asked is not asked again.
        const asked = store().expedition;
        if (!asked || (request && request !== asked.request)) {
          store().setStage("COMMERCE_RESEARCH_ACTIVE");
          setSpeaker("nova");
          setLine("Looking into that first. Then we argue about it.");
          if (!(await store().planExpedition(request))) {
            setLine("I couldn't work on that just now. Try me again.");
            store().setStage("SHOPPING_READY");
            return;
          }
          await wait(400);
        }
        // The stores are read before anything is argued.
        const began = Date.now();
        while ((store().looking || store().signals.some((signal) => signal.status === "scanning")) && Date.now() - began < 25_000) {
          await wait(200);
        }
        while (!store().ready) await wait(150);
        voice.stop();
        setLine("");
        store().markDiscovered();
        void store().prepareDebate();
        // The plaza first, where the Auditor makes its challenge; the stage follows once the room is there.
        command({ type: "GO_TO_PLAZA", parked: true });
        await wait(900);
        store().setStage("TRIBUNAL");
      } finally {
        courtBound.current = false;
      }
    },
    enterCity: () => {
      setShort(true);
      setLine("");
      useRelic.getState().setStage("DIMENSIONAL_TRANSIT");
    },
    returnToReality: () => {
      useRelic.getState().setPanel(null);
      useRelic.getState().setStage("RETURNING_TO_REALITY");
    },
    court,
    /** The shopper has ruled: the Auditor withdraws and the story goes on. */
    adjourn: () => {
      const verdict = useRelic.getState().debate.verdict;
      setCourt(false);
      voice.stop();
      const conceded = verdict?.winner === "nova";
      // The Auditor withdraws and everyone is returned to the plaza, where the Keeper has the last word.
      command({ type: "AUDITOR_LEAVE", conceded });
      setTimeout(() => {
        if (useRelic.getState().stage === "TRIBUNAL") useRelic.getState().setStage("FESTIVAL_MISSION_REVEALED");
      }, conceded ? 3_000 : 2_200);
    },
    /** Leave the arrival and the escape, and stand in the plaza. */
    skip: () => {
      voice.stop();
      void useRelic.getState().prepareDebate();
      useRelic.getState().markDiscovered();
      command({ type: "GO_TO_PLAZA", parked: true });
      useRelic.getState().setStage("TITLE_REVEAL");
    },
  };
}

/** What NOVA's real research found, said once the danger is past. */
function shoppingReport() {
  const state = useRelic.getState();
  if (!state.expedition?.merchants.length) return "";
  if (state.looking) return "My search of those merchants is still running. I'll have it under Offers shortly.";
  const found = state.signals.filter((signal) => signal.status === "detected").length;
  return found
    ? `Now that we're no longer being pursued: I've finished with those merchants. ${found} of ${state.signals.length} had offers, and they're under Offers whenever you want them.`
    : "Now that we're no longer being pursued: I've finished with those merchants, and none has an offer right now. I won't invent one.";
}

const PROMPTS = ["Click the hovercraft to escape", "Space to dash"];

export function RelicHunters() {
  const story = useNarrative();
  const { stage } = story;
  const panel = useRelic((state) => state.panel);
  const ready = useRelic((state) => state.ready);
  const muted = useRelic((state) => state.muted);
  const calm = useRelic((state) => state.reducedMotion);
  const [speaker, setSpeaker] = useState<{ name: string; line: string; at: number } | null>(null);
  const [prompts, setPrompts] = useState(false);

  const inCity = IN_NEON.includes(stage);
  const playing = ON_FOOT.includes(stage);

  const voiceOn = useRelic((state) => state.voice);
  useEffect(() => audio.setMuted(muted), [muted]);
  useEffect(() => voice.setVoice(voiceOn && !muted), [voiceOn, muted]);
  useEffect(() => audio.setChase(stage === "ESCAPE"), [stage]);

  // Browsers allow sound only after a key or click, so the first one starts it.
  useEffect(() => {
    const begin = () => {
      audio.start();
      audio.setMuted(useRelic.getState().muted);
      // Fetch the opening's lines now, so each starts the moment it is due.
      voice.prepare(Object.values(SCRIPT).flatMap((beat) => beat?.lines ?? []));
    };
    window.addEventListener("keydown", begin, { once: true });
    window.addEventListener("pointerdown", begin, { once: true });
    return () => {
      window.removeEventListener("keydown", begin);
      window.removeEventListener("pointerdown", begin);
    };
  }, []);

  // After a short crossing the tunnel thins out over the city for a moment.
  const [veil, setVeil] = useState(false);
  useEffect(() => {
    // Only a short crossing ends over the plaza; the first one ends in the
    // transit district, with an arrival of its own.
    if (stage === "DIMENSIONAL_TRANSIT") return setVeil(story.short);
    if (stage !== "NEON_MODE_ACTIVE") return setVeil(false);
    const timer = setTimeout(() => setVeil(false), 1_000);
    return () => clearTimeout(timer);
  }, [stage]);

  // The first moments on foot: how to move, shown briefly.
  useEffect(() => {
    if (stage !== "AMBUSH_STARTED") return;
    setPrompts(true);
    const timer = setTimeout(() => setPrompts(false), 12_000);
    return () => {
      clearTimeout(timer);
      setPrompts(false);
    };
  }, [stage]);

  // Game events drive the sound and the lines that are not the world's own.
  useEffect(() => {
    const told = new Set<string>();
    return onGameEvent((event) => {
      const state = useRelic.getState();
      const playingNow = IN_NEON.includes(state.stage);
      switch (event.type) {
        case "EXPEDITION_STARTED":
          told.clear();
          if (!playingNow) break;
          audio.sfx.signal();
          if (state.expedition) state.say("idle", state.expedition.briefing);
          break;
        case "PLAYER_DASHED":
          audio.sfx.dash();
          break;
        case "PLAYER_ATTACKED":
          if (event.hit) audio.sfx.hit();
          else audio.sfx.blade();
          break;
        case "PLAYER_DAMAGED":
          audio.sfx.hurt();
          break;
        case "PLAYER_HEALED":
          audio.sfx.heal();
          break;
        case "ENEMY_DESTROYED":
          audio.sfx.boom();
          break;
        case "GUARDIAN_TELEGRAPH":
          audio.sfx.warn();
          break;
        case "GUARDIAN_SLAM":
          audio.sfx.slam();
          break;
        case "RELIC_VISION_USED":
          audio.sfx.scan();
          break;
        case "ENERGY_NODE_ACTIVATED":
          audio.sfx.node();
          break;
        case "PUZZLE_COMPLETED":
          audio.sfx.solve();
          break;
        case "DOOR_LOCKED":
          audio.sfx.locked();
          break;
        case "PORTAL_ENTERED":
          audio.sfx.portal();
          break;
        case "SECRET_FOUND":
          audio.sfx.secure();
          state.say("celebrating", "A data shard. Someone hid that deliberately, which makes it worth having.");
          break;
        case "RELIC_DISCOVERED":
          audio.sfx.reveal();
          break;
        case "RELIC_RECOVERED":
          audio.sfx.relic();
          break;
        case "MERCHANT_OFFER_SAVED":
          audio.sfx.secure();
          break;
        case "EXPEDITION_COMPLETED":
          audio.sfx.complete();
          break;
        case "ATTUNE_ROUND":
          audio.sfx.reveal();
          break;
        case "ATTUNE_CHOSEN":
          audio.sfx.secure();
          audio.sfx.dissolve();
          break;
        case "ATTUNE_DONE":
          audio.sfx.complete();
          break;
        case "PLAYER_INTERACTED":
          // An NPC's line arrives as the "kind" of a ":line" interaction.
          if (event.object === "keeper:line") {
            // The Keeper has a voice of his own.
            state.say("idle", event.kind, "keeper");
          } else if (event.object.endsWith(":line")) {
            setSpeaker({ name: "The Guildmaster", line: event.kind, at: Date.now() });
          } else {
            audio.sfx.tick();
          }
          break;
        case "MERCHANT_OFFER_DISCOVERED":
          if (!playingNow) {
            audio.sfx.signal();
            break;
          }
          // In the city: once per request, and not over the top of a fight
          // or the opening's own lines.
          if (told.has("offer") || state.room === "arena" || state.stage !== "NEON_MODE_ACTIVE") break;
          told.add("offer");
          state.say(
            "scanning",
            "Good news. I've found a merchant offer related to your request. It's under Offers whenever you're ready.",
          );
          break;
        case "MCP_REQUEST_FAILED":
          if (!playingNow || told.has("failed")) break;
          told.add("failed");
          state.say("skeptical", FAILURE_LINES[event.failure.kind]);
          break;
      }
    });
  }, []);

  // Once the story has let go of the player in the plaza, they are shown what
  // the treasure they took in the escape taught NOVA. Shown once.
  useEffect(() => {
    if (stage !== "NEON_MODE_ACTIVE") return;
    const timer = setTimeout(() => {
      const state = useRelic.getState();
      // Not in the short cut: the ruling is its ending.
      if (!state.attune.picks.length || state.room !== "plaza" || state.panel || state.demo) return;
      state.setPanel("attuned");
    }, 2_500);
    return () => clearTimeout(timer);
  }, [stage]);

  // Keys that belong to the game's interface. Movement and abilities are Phaser's.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const state = useRelic.getState();
      if (!ON_FOOT.includes(state.stage) && state.stage !== "ESCAPE") return;
      const typing = event.target instanceof HTMLInputElement;
      if (event.key === "Escape") {
        if (typing) (event.target as HTMLInputElement).blur();
        // The reveal and a defeat are left by their own buttons.
        else if (state.panel === "reveal" || state.panel === "defeat") return;
        else state.setPanel(state.panel ? null : "pause");
        return;
      }
      if (typing || state.panel) return;
      const key = event.key.toLowerCase();
      if (key === "v") state.setPanel("vault");
      else if (key === "o") state.setPanel("offers");
      else if (key === "m") state.setPanel("board");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const close = () => useRelic.getState().setPanel(null);

  return (
    <div className="rh" data-ready={ready} data-stage={stage} data-panel={panel ?? ""}>
      {/* The city is always there, loading and then running, behind the page. */}
      <div className={`rh-world${inCity ? " rh-world-on" : ""}`}>
        <GameCanvas />
        <div className="rh-vignette" aria-hidden="true" />
        <div className="rh-grain" aria-hidden="true" />
      </div>

      {inCity && ready && (
        <>
          {stage === "ESCAPE" && <EscapeHud />}
          {SKIPPABLE.includes(stage) && (
            <button type="button" className="rh-skip" onClick={story.skip}>
              Skip to the plaza
            </button>
          )}
          {playing && (
            <Hud
              onOffers={() => useRelic.getState().setPanel("offers")}
              onVault={() => useRelic.getState().setPanel("vault")}
              onPause={() => useRelic.getState().setPanel("pause")}
              onReturn={story.returnToReality}
            />
          )}
          {panel !== "reveal" && stage !== "TITLE_REVEAL" && <Dialogue speaker={speaker} />}
        </>
      )}

      {!inCity && stage !== "REALITY_INITIALIZING" && (
        <Reality
          stage={stage}
          line={story.line}
          speaker={story.speaker}
          orbMood={story.orbMood}
          onSubmit={story.submit}
          onInvestigate={story.investigate}
          onContinue={story.keepShopping}
          onReopenFragment={story.reopen}
          onEnterCity={story.enterCity}
          onCourt={(request) => void story.toCourt(request)}
        />
      )}

      {/* The crossing, and its last second as the city shows through it. */}
      {(CROSSING.includes(stage) || stage === "TRANSIT_DISTRICT_ARRIVAL" || veil) && (
        <Transition stage={stage} city={CITY} short={story.short} calm={calm} />
      )}
      {stage === "RETURNING_TO_REALITY" && <ReturnVeil />}

      <AnimatePresence>{stage === "TITLE_REVEAL" && <TitleCard key="title" />}</AnimatePresence>

      <AnimatePresence>
        {prompts && playing && !panel && (
          <motion.ul
            key="prompts"
            className="rh-prompts"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
          >
            {PROMPTS.map((prompt) => (
              <li key={prompt}>{prompt}</li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>

      <ToolCall />

      <AnimatePresence mode="wait">
        {panel === "board" && <ExpeditionBoard key="board" onClose={close} />}
        {panel === "vault" && <RelicVault key="vault" onClose={close} />}
        {panel === "offers" && <OffersPanel key="offers" onClose={close} />}
        {panel === "pause" && <PausePanel key="pause" onClose={close} />}
        {panel === "trove" && <TrovePanel key="trove" onClose={close} />}
        {stage === "TRIBUNAL" && story.court && <Tribunal key="tribunal" onClose={story.adjourn} />}
        {panel === "attuned" && (
          <AttunedPanel
            key="attuned"
            onClose={() => {
              close();
              useRelic.getState().leaveAttunement();
            }}
          />
        )}
        {panel === "defeat" && (
          <DefeatPanel
            key="defeat"
            onRetry={() => {
              close();
              command({ type: "RESTART_ROOM" });
            }}
          />
        )}
        {panel === "reveal" && (
          <TreasureReveal
            key="reveal"
            onReturn={() => {
              const state = useRelic.getState();
              state.finishExpedition();
              state.setPanel(null);
              command({ type: "RETURN_TO_GUILD" });
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
