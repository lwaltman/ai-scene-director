"use client";

import { useEffect, useRef, useState } from "react";

/**
 * One shot, as listed in a manifest. `titled` marks a clip that ends on its
 * own title card, so the page shows neither its wordmark nor its end card.
 */
type Shot = { id: string; title: string; src: string; titled?: boolean };

/**
 * A NIGHT COLLECTOR page: the Veo shots listed in a manifest played back to
 * back in a 9:16 frame, then the end card. Browsers only autoplay muted
 * video, so the trailer starts silent and the first tap restarts it with
 * sound; after that a tap pauses and resumes.
 */
export function Vertical({
  manifest = "/vertical/manifest.json",
  shot: firstShot = "shot-1",
}: {
  /** The manifest listing this page's shots. */
  manifest?: string;
  /** The shot to suggest generating when the page has none. */
  shot?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(manifest, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { shots: [] }))
      .catch(() => ({ shots: [] }))
      .then((manifest: { shots?: Shot[] }) => {
        if (!cancelled) setShots(manifest.shots ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [manifest]);

  function restart() {
    setEnded(false);
    setPaused(false);
    setProgress(0);
    if (index === 0) {
      const video = videoRef.current;
      if (video) {
        video.currentTime = 0;
        void video.play().catch(() => {});
      }
    } else {
      setIndex(0);
    }
  }

  function tap() {
    const video = videoRef.current;
    if (!video) return;
    if (muted) {
      setMuted(false);
      restart();
      return;
    }
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  }

  function next() {
    if (!shots) return;
    if (index + 1 < shots.length) {
      setProgress(0);
      setIndex(index + 1);
    } else {
      setProgress(1);
      // A titled clip rests on its own last frame; a tap plays it again.
      if (!shots[index].titled) setEnded(true);
    }
  }

  if (shots === null) return <main className="gs" />;

  if (shots.length === 0) {
    return (
      <main className="gs">
        <div className="gs-frame gs-empty">
          <p className="gs-wordmark">NIGHT COLLECTOR</p>
          <p>No shots have been generated yet.</p>
          <code>node --env-file=.env.local scripts/generate-vertical-shots.mjs {firstShot}</code>
        </div>
      </main>
    );
  }

  const shot = shots[index];

  return (
    <main className="gs">
      <div className="gs-frame">
        <video
          ref={videoRef}
          key={shot.src}
          className="gs-video"
          src={shot.src}
          autoPlay
          playsInline
          muted={muted}
          onTimeUpdate={(event) => {
            const { currentTime, duration } = event.currentTarget;
            if (duration > 0) setProgress(currentTime / duration);
          }}
          onPlay={() => setPaused(false)}
          onPause={(event) => {
            // The pause a video fires as it ends is not the viewer's.
            if (!event.currentTarget.ended) setPaused(true);
          }}
          onEnded={next}
        />

        <button
          type="button"
          className="gs-tap"
          onClick={tap}
          aria-label={muted ? "Play with sound" : paused ? "Play" : "Pause"}
        />

        <header className="gs-top">
          <div className="gs-bars" aria-hidden="true">
            {shots.map((entry, at) => (
              <span key={entry.id} className="gs-bar">
                <span
                  style={{
                    transform: `scaleX(${at < index ? 1 : at === index ? progress : 0})`,
                  }}
                />
              </span>
            ))}
          </div>
          <div className="gs-meta">
            <span className="gs-wordmark">{shot.titled ? "" : "NIGHT COLLECTOR"}</span>
            <span className="gs-shot">
              {index + 1}/{shots.length} · {shot.title}
            </span>
          </div>
        </header>

        {muted && !ended ? <div className="gs-chip">Tap for sound</div> : null}
        {paused && !muted && !ended ? <div className="gs-chip">Paused</div> : null}

        {ended ? (
          <div className="gs-end">
            <h1>NIGHT COLLECTOR</h1>
            <p>A new sci-fi thriller</p>
            <p className="gs-soon">Coming soon</p>
            <button
              type="button"
              onClick={() => {
                setMuted(false);
                restart();
              }}
            >
              Replay
            </button>
          </div>
        ) : null}
      </div>
    </main>
  );
}
