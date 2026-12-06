"use client";

import { motion } from "motion/react";
import { type FormEvent, useEffect, useRef, useState } from "react";

const EXAMPLES = [
  "Holiday gifts for a girlfriend who loves photography and travel",
  "Luxury gifts under $300",
  "Something cosy for my mother, under $100",
];

/** The first screen: one question, then the boulevard opens. */
export function IntentGate({
  arriving,
  error,
  onEnter,
}: {
  arriving: boolean;
  error: string;
  onEnter: (intent: string) => void;
}) {
  const [intent, setIntent] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // After the gate's entrance has begun, so the focus is not lost to it.
    const timer = setTimeout(() => inputRef.current?.focus(), 300);
    return () => clearTimeout(timer);
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = intent.trim();
    if (text && !arriving) onEnter(text);
  };

  return (
    <motion.div
      className="mhb-gate"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, y: -24, filter: "blur(8px)" }}
      transition={{ duration: 0.9, ease: "easeOut" }}
    >
      <p className="mhb-eyebrow">Open until the last light goes out</p>
      <h1>Midnight Holiday Boulevard</h1>
      <p className="mhb-gate-lede">
        Tell the concierge who you are shopping for. The street will light the
        way.
      </p>

      <form className="mhb-gate-form" onSubmit={submit}>
        <input
          ref={inputRef}
          type="text"
          value={intent}
          maxLength={300}
          disabled={arriving}
          placeholder="Who are you shopping for tonight?"
          aria-label="Shopping intent"
          onChange={(event) => setIntent(event.target.value)}
        />
        <button type="submit" disabled={arriving || !intent.trim()}>
          {arriving ? "Lighting the boulevard…" : "Enter"}
        </button>
      </form>

      <div className="mhb-gate-examples">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            disabled={arriving}
            onClick={() => {
              setIntent(example);
              onEnter(example);
            }}
          >
            {example}
          </button>
        ))}
      </div>

      {error && <p className="mhb-gate-error">{error}</p>}
    </motion.div>
  );
}
