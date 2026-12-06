"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Companion } from "@/components/boulevard/companion";
import { Doorways, ProductMarkers } from "@/components/boulevard/hotspots";
import { Hud, type LiveStatus } from "@/components/boulevard/hud";
import { IntentGate } from "@/components/boulevard/intent-gate";
import { BagDrawer, ProductCard } from "@/components/boulevard/panels";
import { type Focus, WorldStage } from "@/components/boulevard/world-stage";
import { OrbisShell } from "@/components/orbis-shell";
import type { OrbisSession } from "@/hooks/use-orbis-session";
import { bagTotals, offerHeadline, storefrontSignals } from "@/lib/boulevard/savings";
import { useBoulevard } from "@/lib/boulevard/store";
import {
  CATEGORY_IDS,
  type CategoryId,
  type CommerceSource,
  type ConciergeTurn,
  type Product,
  type RevealedOffer,
  type SceneId,
} from "@/lib/boulevard/types";
import {
  SCENES,
  STOREFRONTS,
  placeProducts,
  sceneById,
  scenePrompt,
} from "@/lib/boulevard/world";
import { ORBIS_DYNAMIC, ORBIS_STABLE } from "@/lib/orbis";

// The arrival plays for at least this long, so the street never snaps in.
const ARRIVAL_MIN_MS = 1_800;

// A glide clip is recorded Orbis footage of the camera moving off down the
// boulevard. Orbis moves slowly and does not reliably head for the window
// it is told to, so the clip supplies the living street (parallax, snow,
// reflections) and the app pushes in on the doorway while it plays. After
// this many seconds the storefront takes over.
const GLIDE_PLAY_S = 2.8;
const GLIDE_PUSH_SCALE = 2.4;
// A walk-in clip plays a little faster than recorded, to suit a short demo.
// One with no "end" plays through and hands over just before its last frame.
const WALKIN_RATE = 1.4;
const WALKIN_HANDOVER_S = 0.2;
// A walk-in with an "end" stops there, in front of the window, and the app
// pushes through the glass into the storefront.
const WALKIN_PUSH_SCALE = 2.2;
const GLIDE_START_TIMEOUT_MS = 1_500;
// When the live camera wanders off the start framing, the run is restarted
// from the still. After this many restarts in one scene, stay on the still.
const MAX_REANCHORS = 1;
// How long to wait before asking again when every Orbis server is busy.
const CAPACITY_RETRY_MS = 8_000;

/**
 * A clip for the walk to a storefront. "walkin" (Veo) starts on the
 * boulevard still and ends on the storefront still. Veo gets from one to the
 * other by melting the street window into the storefront, and sometimes
 * walks past the window first, so a walk-in can carry an "end": the second
 * at which the camera has reached the right window, and "focus": where that
 * window is in the frame then, in percent. The clip stops there and the app
 * pushes in on the window and dissolves to the storefront.
 * "drift" (recorded Orbis) only moves off down the street, so the app pushes
 * in on the doorway while it plays and dissolves to the storefront.
 */
type Clip = {
  src: string;
  kind: "walkin" | "drift";
  end?: number;
  focus?: { x: number; y: number };
};
const playsThrough = (clip: Clip) => clip.kind === "walkin" && clip.end === undefined;
type ActiveGlide = Clip & { scene: CategoryId };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function post<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const result = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !result) {
    throw new Error(result?.error || `Request to ${url} failed (${response.status})`);
  }
  return result;
}

export function Boulevard() {
  // Dynamic holds the composition of the start image, which keeps the
  // hotspots lined up with the video. Stable is the fallback when every
  // Dynamic server is busy.
  const [modelName, setModelName] = useState(ORBIS_DYNAMIC);
  return (
    <OrbisShell modelName={modelName}>
      {(session) => (
        <Experience session={session} modelName={modelName} onModel={setModelName} />
      )}
    </OrbisShell>
  );
}

function Experience({
  session,
  modelName,
  onModel,
}: {
  session: OrbisSession;
  modelName: string;
  onModel: (modelName: string) => void;
}) {
  const state = useBoulevard();
  const {
    phase,
    scene,
    products,
    relevance,
    budget,
    picks,
    bag,
    atmosphere,
    activeProduct,
    bagOpen,
  } = state;

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // ?still=1 runs without Orbis. ?debug=hotspots shows hotspot coordinates.
  const [liveWanted, setLiveWanted] = useState(true);
  const [debug, setDebug] = useState(false);
  const [debugPoint, setDebugPoint] = useState("");
  // The scene the current Orbis run was started from, if one is running.
  const [liveScene, setLiveScene] = useState<SceneId | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveStatus>("still");
  const inputRef = useRef<HTMLInputElement>(null);
  // Recorded Orbis walks from the boulevard to each storefront, by scene.
  // They are made on /capture; a storefront without one gets the zoom.
  const [glides, setGlides] = useState<Record<string, Clip>>({});
  const [glide, setGlide] = useState<ActiveGlide | null>(null);
  const glideRef = useRef<ActiveGlide | null>(null);
  const [glidePlaying, setGlidePlaying] = useState(false);
  // A product to open once the scene it is in has arrived.
  const pendingReveal = useRef<string | null>(null);
  // The doorway the camera pushes into as the boulevard is left.
  const [focus, setFocus] = useState<Focus | null>(null);

  useEffect(() => {
    fetch("/glides/manifest.json")
      .then((response) => (response.ok ? response.json() : {}))
      .then((manifest: Record<string, string | Clip>) =>
        setGlides(
          Object.fromEntries(
            Object.entries(manifest).map(([id, entry]) => [
              id,
              // A bare path is an Orbis recording from /capture.
              typeof entry === "string" ? { src: entry, kind: "drift" as const } : entry,
            ]),
          ),
        ),
      )
      .catch(() => setGlides({}));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("still") === "1") {
      setLiveWanted(false);
      latest.current.liveWanted = false;
    }
    setDebug(params.get("debug") === "hotspots");
    // Runs once; latest is a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byId = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );
  const bagItems = useMemo(
    () => bag.map((id) => byId.get(id)).filter((item): item is Product => Boolean(item)),
    [bag, byId],
  );
  const totals = useMemo(() => bagTotals(bagItems), [bagItems]);
  const signals = useMemo(
    () => storefrontSignals(products, relevance, budget),
    [products, relevance, budget],
  );
  const lit = useMemo(
    () => (relevance ? CATEGORY_IDS.filter((category) => signals[category].level === "lit") : []),
    [relevance, signals],
  );
  const current = sceneById(scene);
  const placed = useMemo(
    () => placeProducts(current, products, picks),
    [current, products, picks],
  );
  // What the companion fox points at: the lit storefronts, best first, and
  // the concierge's top pick in the storefront the shopper is in.
  const foxDoors = useMemo(
    () =>
      STOREFRONTS.filter((door) => lit.includes(door.scene))
        .sort((a, b) => signals[b.scene].relevance - signals[a.scene].relevance)
        .map((door) => ({ scene: door.scene, x: door.x, y: door.y })),
    [lit, signals],
  );
  const foxPick = useMemo(() => {
    const top = placed
      .filter((item) => picks.includes(item.product.id))
      .sort((a, b) => picks.indexOf(a.product.id) - picks.indexOf(b.product.id))[0];
    return top ? { id: top.product.id, x: top.x, y: top.y } : null;
  }, [placed, picks]);
  const spotlights =
    scene === "boulevard" && phase === "world" && lit.length && !glide
      ? STOREFRONTS.filter((door) => lit.includes(door.scene)).map((door) => ({
          x: door.x,
          y: door.y + 10,
        }))
      : [];

  // Async work outlives renders, so it reads the latest values from here.
  const latest = useRef({ session, liveWanted, scene, lit, atmosphere, modelName, liveScene });
  latest.current = { session, liveWanted, scene, lit, atmosphere, modelName, liveScene };

  // -------------------------------------------------------------------------
  // The live world
  // -------------------------------------------------------------------------

  const streamToken = useRef(0);
  const streamQueue = useRef<Promise<void>>(Promise.resolve());
  // The full scene prompt Orbis was last given.
  const sentPrompt = useRef("");
  const sceneFiles = useRef(new Map<SceneId, File>());

  const sceneFile = async (id: SceneId) => {
    const known = sceneFiles.current.get(id);
    if (known) return known;
    const response = await fetch(SCENES[id].image.src);
    if (!response.ok) throw new Error("Could not load the scene image");
    const file = new File([await response.blob()], `${id}.png`, { type: "image/png" });
    sceneFiles.current.set(id, file);
    return file;
  };

  const runScene = async (id: SceneId, token: number) => {
    // A newer scene change replaced this one before it began.
    if (token !== streamToken.current || !latest.current.liveWanted) return;
    const live = () => latest.current.session;
    setLiveStatus("connecting");
    try {
      // Swap scenes inside the session when one is running: reset clears
      // the prompt and image, and a new start takes the new ones. That is
      // quicker than a new session and cannot hit a full fleet.
      if (live().connected && live().runStarted) {
        const cleared = await live().reset();
        await pause(500);
        if (!cleared) await live().disconnectSession();
      }

      // Reactor answers "no available capacity" when every server for a
      // model is busy, which usually clears within seconds. Try the other
      // model, then wait and try both once more. The still world is on
      // screen throughout, so the wait costs nothing.
      const busy = async () => {
        await pause(150);
        return /capacity|\b429\b/i.test(latest.current.session.error);
      };
      const connectOn = async (model: string) => {
        if (latest.current.modelName !== model) {
          onModel(model);
          await pause(400);
        }
        return live().connectSession();
      };
      const connect = async () => {
        if (live().connected) return true;
        const first = latest.current.modelName;
        const second = first === ORBIS_DYNAMIC ? ORBIS_STABLE : ORBIS_DYNAMIC;
        for (const wait of [0, CAPACITY_RETRY_MS]) {
          if (wait) await pause(wait);
          if (token !== streamToken.current) return false;
          if (await connectOn(first)) return true;
          if (!(await busy())) return false;
          if (await connectOn(second)) return true;
          if (!(await busy())) return false;
        }
        return false;
      };

      // Say why in the console; the HUD only shows that it is unavailable.
      const unavailable = async (step: string) => {
        await pause(150);
        console.warn(`Live world: ${step} failed.`, latest.current.session.error);
        setLiveStatus("unavailable");
      };

      if (!(await connect())) return unavailable("connect");
      const file = await sceneFile(id);
      const prompt = () => scenePrompt(id, latest.current.lit, latest.current.atmosphere);

      let used = prompt();
      let started = await live().startFromNanoOutput(file, used);
      if (!started) {
        // The reused session did not take the new scene: use a fresh one.
        await live().disconnectSession();
        await pause(300);
        if (await connect()) {
          used = prompt();
          started = await live().startFromNanoOutput(file, used);
        }
      }
      if (!started) return unavailable("start");

      sentPrompt.current = used;
      if (token === streamToken.current && latest.current.liveWanted) {
        setLiveScene(id);
        setLiveStatus("live");
      }
    } catch (caught) {
      console.error("Live world failed to start", caught);
      setLiveStatus("unavailable");
    }
  };

  /** Start (or move) the live world to a scene. Calls run one at a time. */
  const streamScene = (id: SceneId) => {
    const token = ++streamToken.current;
    setLiveScene(null);
    setLiveStatus("connecting");
    streamQueue.current = streamQueue.current.then(() => runScene(id, token));
  };

  // The live camera left the scene's framing, so the hotspots no longer line
  // up. The stage has already faded back to the still. Start the run again
  // from the still a limited number of times per scene; after that, pause it
  // and stay on the still. The session is kept, paused, so the next scene
  // can start inside it without a new connection.
  const reanchors = useRef({ scene: "" as string, count: 0 });
  const onDrift = () => {
    const id = useBoulevard.getState().scene;
    if (reanchors.current.scene !== id) reanchors.current = { scene: id, count: 0 };
    reanchors.current.count += 1;
    if (reanchors.current.count <= MAX_REANCHORS) return streamScene(id);
    streamToken.current += 1;
    setLiveScene(null);
    setLiveStatus("settled");
    streamQueue.current = streamQueue.current.then(async () => {
      const live = latest.current.session;
      if (live.connected && live.runStarted && !live.paused) await live.pause();
    });
  };

  const stopLive = () => {
    streamToken.current += 1;
    setLiveScene(null);
    setLiveStatus("still");
    streamQueue.current = streamQueue.current.then(async () => {
      if (latest.current.session.connected) await latest.current.session.disconnectSession();
    });
  };

  // The run ended on its own (the five-minute cap, a dropped connection).
  const running = session.connected && session.runStarted;
  useEffect(() => {
    if (liveScene && !running) {
      setLiveScene(null);
      setLiveStatus("ended");
    }
  }, [liveScene, running]);

  // Steer the running scene when the lit storefronts or the weather change.
  // The whole scene prompt is sent, not just the change: Orbis follows only
  // its latest prompt, and a prompt without the locked-camera sentence lets
  // the camera walk off down the street at once.
  const wantedPrompt = scenePrompt(scene, lit, atmosphere);
  useEffect(() => {
    if (wantedPrompt === sentPrompt.current) return;
    if (liveScene === scene) {
      sentPrompt.current = wantedPrompt;
      latest.current.session.sendSteer(wantedPrompt);
    } else if (liveStatus === "settled" && latest.current.liveWanted) {
      // Settled on the still: play the change as a fresh run from it.
      reanchors.current = { scene, count: MAX_REANCHORS };
      streamScene(scene);
    }
    // streamScene reads everything through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveScene, scene, wantedPrompt, liveStatus]);

  // -------------------------------------------------------------------------
  // The shopper's actions
  // -------------------------------------------------------------------------

  const doorFocus = (id: SceneId) => {
    const door = STOREFRONTS.find((item) => item.scene === id);
    return door ? { x: door.x, y: door.y + 8 } : null;
  };

  const goTo = (id: SceneId, afterGlide?: Focus["cut"]) => {
    const from = useBoulevard.getState().scene;
    if (id === from) return;
    const door = from === "boulevard" ? doorFocus(id) : null;
    setFocus(door ? { ...door, cut: afterGlide } : null);
    state.setScene(id);
    if (latest.current.liveWanted) streamScene(id);
    const product = pendingReveal.current;
    pendingReveal.current = null;
    // Let the scene arrive before its card opens.
    if (product) setTimeout(() => state.openProduct(product), 1_300);
  };

  /** Arrive in the storefront a glide was heading for. */
  const finishGlide = () => {
    const current = glideRef.current;
    if (!current) return;
    glideRef.current = null;
    setGlide(null);
    setGlidePlaying(false);
    goTo(current.scene, playsThrough(current) ? "match" : "dissolve");
  };

  /** Walk from the boulevard into a storefront. */
  const enterStore = (id: CategoryId) => {
    const clip = glides[id];
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!clip || calm || useBoulevard.getState().scene !== "boulevard") return goTo(id);
    setGlidePlaying(false);
    glideRef.current = { ...clip, scene: id };
    setGlide(glideRef.current);
  };

  // A clip that has not begun to play in time is skipped.
  useEffect(() => {
    if (!glide || glidePlaying) return;
    const timer = setTimeout(finishGlide, GLIDE_START_TIMEOUT_MS);
    return () => clearTimeout(timer);
    // finishGlide reads state through setters and the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [glide, glidePlaying]);

  const enter = async (intent: string) => {
    setError("");
    state.setIntent(intent);
    state.setPhase("arriving");
    // Wake the live world while the concierge reads the intent.
    if (latest.current.liveWanted) streamScene("boulevard");
    const startedAt = Date.now();
    try {
      const [catalogue, turn] = await Promise.all([
        post<{ products: Product[]; source: CommerceSource }>("/api/commerce/search"),
        post<ConciergeTurn>("/api/concierge", { intent }),
      ]);
      state.setCatalogue(catalogue.products, catalogue.source);
      state.applyTurn(turn);
      await pause(Math.max(0, ARRIVAL_MIN_MS - (Date.now() - startedAt)));
      state.setPhase("world");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      state.setPhase("gate");
    }
  };

  const direct = async (text: string) => {
    setBusy(true);
    setError("");
    try {
      const now = useBoulevard.getState();
      const turn = await post<ConciergeTurn>("/api/concierge", {
        direction: text,
        state: {
          scene: now.scene,
          intent: now.intent,
          budget: now.budget,
          bag: now.bag,
          visited: now.visited,
        },
      });
      state.applyTurn(turn);
      const moving = turn.goto && turn.goto !== now.scene;
      if (turn.reveal && moving) pendingReveal.current = turn.reveal;
      else if (turn.reveal) state.openProduct(turn.reveal);
      if (turn.goto && moving) {
        if (turn.goto === "boulevard") goTo("boulevard");
        else enterStore(turn.goto);
      }
    } catch (caught) {
      state.setNarration(
        caught instanceof Error ? caught.message : "The concierge could not answer.",
      );
    } finally {
      setBusy(false);
    }
  };

  /** The next storefront worth a visit, from catalogue facts only. */
  const nextDiscovery = () => {
    const now = useBoulevard.getState();
    const candidates = CATEGORY_IDS.filter(
      (category) => category !== now.scene && !now.visited.includes(category),
    ).sort((a, b) => (now.relevance?.[b] ?? 0.5) - (now.relevance?.[a] ?? 0.5));
    for (const category of candidates) {
      const options = now.products.filter(
        (product) =>
          product.category === category &&
          !now.bag.includes(product.id) &&
          (now.budget === null || product.price <= now.budget),
      );
      const product = options.find((item) => item.offer?.verification.status === "verified") ?? options[0];
      if (!product) continue;
      return {
        scene: category,
        line: `${SCENES[category].name} has the ${product.name}${
          product.offer
            ? `, with ${offerHeadline(product.offer).replace(/^Free/, "free")} tonight`
            : ""
        }.`,
      };
    }
    return null;
  };

  const addToBag = (id: string) => {
    state.addToBag(id);
    if (!useBoulevard.getState().branch) state.setBranch(nextDiscovery());
  };

  const reveal = async (product: Product) => {
    if (!product.offer) return null;
    try {
      const revealed = await post<RevealedOffer>("/api/commerce/reveal", {
        offerId: product.offer.id,
      });
      state.setRevealed(product.offer.id, { code: revealed.code, url: revealed.url });
      return null;
    } catch (caught) {
      return caught instanceof Error ? caught.message : "Could not reveal that offer";
    }
  };

  const toggleLive = () => {
    // Unavailable or ended: the click asks for it again.
    if (
      latest.current.liveWanted &&
      (liveStatus === "unavailable" || liveStatus === "ended" || liveStatus === "settled")
    ) {
      reanchors.current = { scene: "", count: 0 };
      streamScene(useBoulevard.getState().scene);
      return;
    }
    if (latest.current.liveWanted) {
      latest.current.liveWanted = false;
      setLiveWanted(false);
      stopLive();
    } else {
      latest.current.liveWanted = true;
      setLiveWanted(true);
      streamScene(useBoulevard.getState().scene);
    }
  };

  const restart = () => {
    stopLive();
    setError("");
    state.reset();
  };

  // Esc closes a panel, then steps back to the street. "/" focuses the prompt.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
      const now = useBoulevard.getState();
      if (now.phase !== "world") return;
      if (event.key === "Escape") {
        if (typing) target.blur();
        else if (now.activeProduct) now.openProduct(null);
        else if (now.bagOpen) now.setBagOpen(false);
        else if (now.scene !== "boulevard") goTo("boulevard");
      } else if (event.key === "/" && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // goTo reads everything through refs and the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const product = activeProduct ? byId.get(activeProduct) : undefined;
  const branch =
    bag.length > 0 && state.branch && state.branch.scene !== scene ? state.branch : null;
  const inWorld = phase === "world";

  return (
    <div className="mhb" data-orbis-model={modelName}>
      <WorldStage
        scene={current}
        mountVideo={running}
        showVideo={running && liveScene === scene}
        muted={session.muted}
        snow={state.snow}
        spotlights={spotlights}
        dimmed={!inWorld}
        preload={inWorld ? Object.values(SCENES) : []}
        focus={focus}
        onDrift={onDrift}
      >
        {inWorld && scene === "boulevard" && !glide && (
          <Doorways
            signals={signals}
            personalised={Boolean(relevance)}
            onEnter={enterStore}
          />
        )}
        <AnimatePresence>
          {glide && (
            <motion.video
              key={glide.src}
              className="mhb-glide"
              src={glide.src}
              autoPlay
              muted
              playsInline
              style={{
                transformOrigin: `${(glide.focus ?? doorFocus(glide.scene))?.x ?? 50}% ${(glide.focus ?? doorFocus(glide.scene))?.y ?? 50}%`,
              }}
              initial={{ opacity: 0, scale: 1 }}
              animate={{
                opacity: glidePlaying ? 1 : 0,
                scale: glidePlaying && glide.kind === "drift" ? GLIDE_PUSH_SCALE : 1,
              }}
              exit={
                glide.kind === "drift"
                  ? { opacity: 0, scale: GLIDE_PUSH_SCALE * 1.15, filter: "blur(6px)" }
                  : playsThrough(glide)
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        scale: WALKIN_PUSH_SCALE,
                        filter: "blur(6px)",
                        transition: {
                          duration: 0.9,
                          ease: [0.5, 0, 0.75, 0.4],
                          opacity: { duration: 0.6, delay: 0.3 },
                        },
                      }
              }
              transition={{
                opacity: { duration: glidePlaying ? 0.35 : 0.7 },
                scale: { duration: GLIDE_PLAY_S + 0.4, ease: [0.45, 0, 0.8, 0.45] },
                filter: { duration: 0.9 },
              }}
              onLoadedMetadata={(event) => {
                if (glide.kind === "walkin") event.currentTarget.playbackRate = WALKIN_RATE;
              }}
              onPlaying={() => setGlidePlaying(true)}
              onTimeUpdate={(event) => {
                const video = event.currentTarget;
                const done =
                  glide.kind === "drift"
                    ? video.currentTime >= GLIDE_PLAY_S
                    : video.currentTime >=
                      (glide.end ?? video.duration - WALKIN_HANDOVER_S);
                if (!done) return;
                // Hold the frame in front of the window while the app pushes in.
                if (!playsThrough(glide)) video.pause();
                finishGlide();
              }}
              onEnded={finishGlide}
              onError={finishGlide}
            />
          )}
        </AnimatePresence>
        {inWorld && scene !== "boulevard" && (
          <ProductMarkers
            key={scene}
            placed={placed}
            picks={picks}
            budget={budget}
            bag={bag}
            active={activeProduct}
            onOpen={state.openProduct}
          />
        )}
        {inWorld && (
          <Companion
            scene={scene}
            doors={foxDoors}
            pick={foxPick}
            cardOpen={Boolean(activeProduct) || bagOpen}
            thinking={busy}
            line={state.narration}
            savings={state.sparkle}
            reveals={Object.keys(state.revealed).length}
            reaction={state.reaction}
            hidden={Boolean(glide)}
            onFollow={(target) => {
              if (target.door) enterStore(target.door);
              else if (target.product) state.openProduct(target.product);
            }}
          />
        )}
        {/* Load the clips while the shopper looks at the street, so a click
            on a storefront plays its glide at once. */}
        {inWorld && scene === "boulevard" && (
          <div className="mhb-preload" aria-hidden="true">
            {Object.entries(glides).map(([id, clip]) => (
              <video key={id} src={clip.src} preload="auto" muted playsInline />
            ))}
          </div>
        )}
        {debug && (
          <div
            className="mhb-debug"
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              setDebugPoint(
                `x ${(((event.clientX - box.left) / box.width) * 100).toFixed(1)}  y ${(
                  ((event.clientY - box.top) / box.height) *
                  100
                ).toFixed(1)}`,
              );
            }}
          >
            {(scene === "boulevard" ? current.doorways : current.slots).map((point, index) => (
              <span key={index} style={{ left: `${point.x}%`, top: `${point.y}%` }}>
                {point.x},{point.y}
              </span>
            ))}
            {debugPoint && <strong>{debugPoint}</strong>}
          </div>
        )}
      </WorldStage>

      <AnimatePresence>
        {!inWorld && (
          <IntentGate key="gate" arriving={phase === "arriving"} error={error} onEnter={enter} />
        )}
      </AnimatePresence>

      {inWorld && (
        <Hud
          scene={scene}
          totals={totals}
          budget={budget}
          sparkle={state.sparkle}
          narration=""
          branch={branch}
          source={state.source}
          liveStatus={liveWanted ? liveStatus : "still"}
          muted={session.muted}
          busy={busy}
          inputRef={inputRef}
          onBack={() => goTo("boulevard")}
          onBag={() => state.setBagOpen(!bagOpen)}
          onDirect={direct}
          onFollowBranch={() => {
            if (!state.branch) return;
            const target = state.branch.scene;
            state.setBranch(null);
            goTo(target);
          }}
          onDismissBranch={() => state.setBranch(null)}
          onToggleLive={toggleLive}
          onToggleMuted={session.toggleMuted}
          onRestart={restart}
        />
      )}

      <AnimatePresence mode="wait">
        {inWorld && product && (
          <ProductCard
            key={product.id}
            product={product}
            source={state.source}
            picked={picks.includes(product.id)}
            budget={budget}
            inBag={bag.includes(product.id)}
            revealed={product.offer ? state.revealed[product.offer.id] : undefined}
            onReveal={() => reveal(product)}
            onAdd={() => addToBag(product.id)}
            onRemove={() => state.removeFromBag(product.id)}
            onClose={() => state.openProduct(null)}
          />
        )}
        {inWorld && bagOpen && !product && (
          <BagDrawer
            key="bag"
            items={bagItems}
            totals={totals}
            budget={budget}
            onOpen={(id) => {
              const item = byId.get(id);
              if (item && item.category !== scene) goTo(item.category);
              setTimeout(() => state.openProduct(id), item && item.category !== scene ? 1_200 : 0);
            }}
            onRemove={state.removeFromBag}
            onClose={() => state.setBagOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
