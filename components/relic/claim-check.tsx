"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import type { ClaimCheck as Answer, GradedClaim } from "@/lib/relic/commerce-types";

// "Is this claim real?" Something the shopper was told (an ad, a label, a
// review, a line from a video) is sent to axioms_check, which grades it
// against the truth graph. Grading takes a while, so the check is polled.
// Everything shown is the graph's own answer; while it is pending, nothing
// is shown as a verdict.

const STATES: Record<GradedClaim["state"], { label: string; tone: "yes" | "no" | "open" }> = {
  verified: { label: "Holds up", tone: "yes" },
  failed_check: { label: "Does not hold up", tone: "no" },
  checked_not_settled: { label: "Checked, not settled", tone: "open" },
  not_checkable: { label: "Cannot be checked", tone: "open" },
  not_covered: { label: "Not covered yet", tone: "open" },
};
const MAX_WAIT_MS = 150_000;

async function post(body: Record<string, string>): Promise<Answer> {
  const response = await fetch("/api/relic/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as Answer;
}

export function ClaimCheck({ category }: { category?: string }) {
  const [claim, setClaim] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [waited, setWaited] = useState(0);
  // Whether this check had to wait for grading, or was answered at once from an earlier grade.
  const [fresh, setFresh] = useState(false);
  const run = useRef(0);
  useEffect(() => () => void (run.current += 1), []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const said = claim.trim();
    if (!said) return;
    const mine = ++run.current;
    const began = Date.now();
    setWaited(0);
    setFresh(false);
    setAnswer({ status: "pending", checkId: "", retryAfterMs: 3_000 });
    try {
      let now = await post({ claim: said, ...(category ? { category } : {}) });
      // Pending is not a grade: keep asking until there is one, or it gives up.
      while (now.status === "pending" && mine === run.current && Date.now() - began < MAX_WAIT_MS) {
        setAnswer(now);
        setFresh(true);
        await new Promise((resolve) => setTimeout(resolve, now.status === "pending" ? now.retryAfterMs : 3_000));
        if (mine !== run.current) return;
        setWaited(Math.round((Date.now() - began) / 1_000));
        now = await post({ checkId: now.checkId });
      }
      if (mine !== run.current) return;
      setAnswer(
        now.status === "pending"
          ? { status: "check_failed", reason: "Axioms was still grading this after two and a half minutes. Try it again shortly: a finished grade answers at once." }
          : now,
      );
    } catch {
      if (mine === run.current) setAnswer({ status: "unavailable", reason: "The check could not be run just now." });
    }
  };

  const pending = answer?.status === "pending";
  return (
    <details className="rh-claim">
      <summary>
        <b>Is that claim real?</b> Check something an ad, a label or a review told you
      </summary>
      <p className="rh-note">
        Paste one factual claim, such as &ldquo;these headphones block twice as much noise as any other pair&rdquo;. It is
        sent to the Axioms truth graph (axioms_check), which grades it against its researched rules. That usually takes
        15 to 25 seconds. For a claim about one product&rsquo;s specifications, include the product page&rsquo;s link. Leave
        out names and personal details.
      </p>
      <form onSubmit={submit}>
        <textarea
          value={claim}
          rows={2}
          maxLength={2_000}
          placeholder="What were you told?"
          aria-label="The claim to check"
          onChange={(event) => setClaim(event.target.value)}
        />
        <button type="submit" className="rh-button rh-button-main" disabled={pending || !claim.trim()}>
          {pending ? "Grading…" : "Check this claim"}
        </button>
      </form>
      <div role="status" aria-live="polite">
        {pending && (
          <p className="rh-note rh-claim-wait">
            Axioms is grading it{waited ? ` · ${waited}s so far` : ""}. No verdict yet.
          </p>
        )}
        {answer?.status === "graded" && (
          <ul className="rh-claim-grades">
            {answer.claims.map((item, index) => (
              <li key={index} className={`rh-claim-${STATES[item.state].tone}`}>
                <p className="rh-claim-state">{STATES[item.state].label}</p>
                <q>{item.text}</q>
                {item.plainTruth && <p>{item.plainTruth}</p>}
                {item.condition && <p className="rh-muted">Holds when: {item.condition}</p>}
                {item.whatWouldChange && <p className="rh-muted">What would change this: {item.whatWouldChange}</p>}
                {!item.plainTruth && item.reason && <p className="rh-muted">{item.reason}</p>}
                {item.receipts.length > 0 && (
                  <p className="rh-muted">
                    Rests on:{" "}
                    {item.receipts.map((receipt, at) => (
                      <span key={at}>
                        {at > 0 ? " · " : ""}
                        {receipt.url ? (
                          <a href={receipt.url} target="_blank" rel="noopener noreferrer">
                            {receipt.domain ?? "source"}
                          </a>
                        ) : (
                          (receipt.domain ?? receipt.quote)
                        )}
                      </span>
                    ))}
                  </p>
                )}
              </li>
            ))}
            <li className="rh-claim-source">
              <p className="rh-source rh-source-live">
                <span>
                  <b>Graded by the Axioms truth graph</b> (axioms_check)
                  {fresh ? " · graded just now" : " · graded before, answered from its record"}. The
                  wording above is the graph&rsquo;s own.
                </span>
              </p>
            </li>
          </ul>
        )}
        {answer && answer.status !== "graded" && answer.status !== "pending" && (
          <p className="rh-note">{answer.reason} No verdict is made up in its place.</p>
        )}
      </div>
    </details>
  );
}
