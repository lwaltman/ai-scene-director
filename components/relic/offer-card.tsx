"use client";

import { useState } from "react";

import {
  ago,
  money,
  offerConditions,
  offerHeadline,
  shortDate,
  verificationLine,
} from "@/lib/relic/offers";
import type { CheckoutHandoff, MerchantVerification, TruthPack } from "@/lib/relic/commerce-types";
import type { CommerceMode, Offer } from "@/lib/relic/types";

/** Where an offer came from and when, said the way each source asks: the verifier named, with the date. */
export function SourceLine({
  source,
  fetchedAt,
  verification,
}: {
  source: CommerceMode;
  fetchedAt: string;
  /** SimplyCodes' record of the merchant's codes, when it was read. */
  verification?: MerchantVerification;
}) {
  if (source === "demo") {
    return (
      <p className="rh-source rh-source-demo">
        Simulated data for development. This merchant and offer are fictional.
      </p>
    );
  }
  const tested =
    verification && verification.testedCount !== null && verification.workingCount !== null
      ? `${verification.workingCount} working codes, ${verification.testedCount.toLocaleString("en-US")} checkout tests on record`
      : null;
  return (
    <p className="rh-source rh-source-live">
      {verification?.capsule && <q>{verification.capsule}</q>}
      <span>
        <b>Verified by SimplyCodes</b>
        {verification?.lastVerifiedAt ? ` · last checkout test ${shortDate(verification.lastVerifiedAt)}` : ""}
        {tested ? ` · ${tested}` : ""} · read {shortDate(fetchedAt)} ({ago(fetchedAt) ?? "just now"}) through the
        SimplyCodes MCP.{" "}
        {verification?.methodologyUrl && (
          <a href={verification.methodologyUrl} target="_blank" rel="noreferrer">
            How they verify
          </a>
        )}{" "}
        Savings are confirmed only at the merchant&rsquo;s checkout.
      </span>
    </p>
  );
}

/**
 * What actually matters when choosing in a category, from the Axioms truth
 * graph. Category rules only: nothing here is a price or an offer. An honest
 * no from Axioms is shown as one.
 */
export function TruthCard({ truth, limit = 6 }: { truth: TruthPack; limit?: number }) {
  if (truth.status !== "ok") {
    // Nothing to say when there is simply no key: the page says that elsewhere.
    if (truth.status === "not_configured") return null;
    if (truth.status === "guessed") {
      return (
        <div className="rh-truth rh-truth-none">
          <p className="rh-eyebrow">Axioms truth graph · no category for this</p>
          <p className="rh-note">
            Asked about <q>{truth.topic}</q>. The truth graph has no category of that name. Its nearest is{" "}
            <b>{truth.nearest}</b>, which is a guess and may be about something else, so those rules are not shown and
            nothing is made up in their place.
          </p>
        </div>
      );
    }
    return (
      <div className="rh-truth rh-truth-none">
        <p className="rh-eyebrow">Axioms truth graph · {truth.topic}</p>
        <p className="rh-note">{truth.reason} Nothing is made up in its place.</p>
      </div>
    );
  }
  return (
    <div className="rh-truth">
      <p className="rh-eyebrow rh-gold">What actually matters · {truth.category.replace(/-/g, " ")}</p>
      {truth.narrowedBy?.length ? (
        <p className="rh-truth-narrow">
          <span>Narrowed by your choices</span>
          {truth.narrowedBy.map((choice) => (
            <b key={choice}>{choice}</b>
          ))}
          {truth.unaddressed?.length ? <i>The graph has no rule yet for: {truth.unaddressed.join(", ")}</i> : null}
        </p>
      ) : (
        <p className="rh-truth-narrow">
          <i>An overview for this product. Each treasure you choose in the chase asks again, with your choice, and these narrow.</i>
        </p>
      )}
      <ol>
        {truth.laws.slice(0, limit).map((law) => (
          <li key={law.id || law.text}>
            <i className={`rh-truth-tier rh-truth-${law.tier}`}>{law.tier === "forged" ? "Verified rule" : "Probable"}</i>
            {law.text}
          </li>
        ))}
      </ol>
      <p className="rh-source rh-source-live">
        <span>
          <b>From the Axioms truth graph</b> (axioms_consult{truth.narrowedBy?.length ? `, turn ${truth.narrowedBy.length + 1}` : ""}),
          generated {shortDate(truth.generatedAt)}
          {truth.verification === "forged_verified" ? " · verified rules" : ""}. Rules for choosing in this
          category, not prices or offers.
        </span>
      </p>
    </div>
  );
}

/** One offer, with everything the source stated about it and nothing more. */
export function OfferCard({
  merchant,
  offer,
  source,
  budget,
  saved,
  onSave,
  fit,
  merchantId,
  children,
}: {
  /** The merchant's id in the commerce source. With a live source, it allows the handoff to checkout. */
  merchantId?: string;
  merchant: string;
  offer: Offer;
  source: CommerceMode;
  budget: number | null;
  saved?: boolean;
  onSave?: () => void;
  /** Why it suits how the player said they like to save, from the offer's own fields. */
  fit?: string[];
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutHandoff | "asking" | null>(null);
  const resolve = async () => {
    setCheckout("asking");
    try {
      const response = await fetch("/api/relic/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ merchant: merchantId }),
      });
      if (!response.ok) throw new Error(String(response.status));
      setCheckout((await response.json()) as CheckoutHandoff);
    } catch {
      setCheckout({ status: "failed", reason: "The checkout could not be resolved just now." });
    }
  };
  const overBudget = offer.minimumSpend !== null && budget !== null && offer.minimumSpend > budget;
  const headline = offerHeadline(offer);
  return (
    <article className={`rh-offer${offer.verified === true ? " rh-offer-verified" : ""}`}>
      <p className="rh-offer-merchant">{merchant}</p>
      <h4>{headline}</h4>
      {headline !== offer.title && <p className="rh-offer-title">{offer.title}</p>}
      <ul className="rh-terms">
        {offerConditions(offer).map((line) => (
          <li key={line}>{line}</li>
        ))}
        {overBudget && <li className="rh-warn">Minimum spend is above your {money(budget)} budget</li>}
      </ul>
      {fit && fit.length > 0 && <p className="rh-fit">Suits you: {fit.join("; ")}</p>}
      <p className={`rh-verify${offer.verified === true ? " rh-verify-yes" : ""}`}>
        {verificationLine(offer)}
      </p>
      <div className="rh-offer-actions">
        {offer.code ? (
          <button
            type="button"
            className="rh-code"
            title={source === "demo" ? "A simulated code. It will not work anywhere." : "Copy the code"}
            onClick={() => {
              void navigator.clipboard?.writeText(offer.code ?? "");
              setCopied(true);
              setTimeout(() => setCopied(false), 1_400);
            }}
          >
            <code>{offer.code}</code>
            <small>{source === "demo" ? "simulated · not redeemable" : copied ? "copied" : "copy"}</small>
          </button>
        ) : offer.revealUrl ? (
          // The link is passed on exactly as the source gave it.
          <a className="rh-link" href={offer.revealUrl} target="_blank" rel="noopener noreferrer">
            Reveal the code at SimplyCodes ↗
          </a>
        ) : (
          <span className="rh-muted">No code needed or none supplied</span>
        )}
        {offer.storeUrl && (
          <a className="rh-link" href={offer.storeUrl} target="_blank" rel="noopener noreferrer">
            Visit the store ↗
          </a>
        )}
        {onSave && (
          <button type="button" className="rh-button rh-button-main" disabled={saved} onClick={onSave}>
            {saved ? "Saved to the Vault ✓" : "Save to the Vault"}
          </button>
        )}
        {source === "simplycodes" && merchantId && (
          <button type="button" className="rh-button" disabled={checkout === "asking"} onClick={resolve}>
            {checkout === "asking" ? "Resolving checkout…" : "Get me to checkout"}
          </button>
        )}
        {children}
      </div>
      {checkout && checkout !== "asking" && (
        <div className={`rh-checkout${checkout.status === "ok" ? "" : " rh-checkout-none"}`} role="status">
          {checkout.status === "ok" ? (
            <>
              {/* The link is passed on exactly as SimplyCodes gave it. */}
              <a className="rh-button rh-button-main" href={checkout.link} target="_blank" rel="noopener noreferrer">
                {checkout.kind === "reveal_code" ? "Continue: reveal the code and check out ↗" : "Continue to the store at SimplyCodes ↗"}
              </a>
              {checkout.capsule && <q>{checkout.capsule}</q>}
              <p className="rh-source rh-source-live">
                <span>
                  <b>Checkout resolved by SimplyCodes</b> (axioms_resolve_checkout) {ago(checkout.resolvedAt) ?? "just now"}
                  {checkout.offers ? ` · ${checkout.offers} verified ${checkout.offers === 1 ? "offer" : "offers"} behind it` : ""}.
                  No live price is available from this source: the total and the saving are confirmed only at the
                  merchant&rsquo;s checkout.
                </span>
              </p>
            </>
          ) : (
            <p className="rh-note">{checkout.reason} Nothing is made up in its place.</p>
          )}
        </div>
      )}
    </article>
  );
}
