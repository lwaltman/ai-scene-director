"use client";

import { motion } from "motion/react";

import { SIDE_NAMES, type Side, dealsFor, positionLine } from "@/lib/relic/debate";
import { shortDate, verificationLine } from "@/lib/relic/offers";
import { useRelic } from "@/lib/relic/store";
import { type AttuneKind, subjectOf } from "@/lib/relic/taste";

import { OfferCard } from "./offer-card";

// Everything, at the end of the hearing: what was asked, what was learned
// along the way, what is recommended and why, and the deals for it. Every
// line is taken from what the tools returned or what the shopper chose, and
// says which. Nothing here is written afresh by a model.

export function Summary({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const { debate, expedition, signals, attune, truth } = useRelic();
  const saved = useRelic((state) => state.offers);
  const { theCase, turns, rulings, verdict } = debate;
  if (!theCase || !verdict || !expedition) return null;

  const subject = subjectOf(expedition.plan);
  const who = subject ? `${subject.name.charAt(0).toUpperCase()}${subject.name.slice(1)}` : "";
  const learned: Record<AttuneKind, string> = {
    category: subject ? `${who} is into` : "Looking among",
    merchant: subject ? "A shop that suits them" : "A shop that suits it",
    style: subject ? "Would reach for" : "The kind that fits",
    saving: "You like to save by",
    priority: "Matters most to you",
  };
  const loser: Side = verdict.winner === "nova" ? "auditor" : "nova";
  const cited = (id: string) => theCase.evidence.find((item) => item.id === id);
  // The winner's points, with the ones made in rounds the shopper gave them first.
  const points = turns
    .map((turn, index) => ({ turn, won: rulings[Math.floor(index / 2)] === turn.side }))
    .filter((item) => item.turn.side === verdict.winner)
    .sort((a, b) => Number(b.won) - Number(a.won));
  const against = turns.filter((turn) => turn.side === loser);
  // The researched rules about what won.
  const prefix = theCase.about === "product" ? (verdict.winner === "nova" ? "A" : "B") : "";
  const rules = theCase.evidence.filter((item) => item.kind === "rule" && item.id.startsWith(prefix));
  const deals = dealsFor(theCase, signals, verdict);
  const read = signals.filter((signal) => signal.intel);
  const bare = read.filter((signal) => !signal.intel!.offers.length);
  const live = read.some((signal) => signal.intel!.source === "simplycodes");

  return (
    <motion.div
      className="rh-summary"
      role="dialog"
      aria-label="Summary"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      <header>
        <p className="rh-eyebrow rh-gold">Summary</p>
        <h2>{theCase.about === "product" ? `Buy: ${positionLine(verdict.position)}` : positionLine(verdict.position)}</h2>
        <p className="rh-note">{theCase.about === "product" ? theCase.subject : expedition.shoppingGoal || expedition.request}</p>
      </header>

      <section>
        <h3>What you asked for</h3>
        <dl>
          <div>
            <dt>Your request</dt>
            <dd>{expedition.request}</dd>
          </div>
          {expedition.shoppingGoal && (
            <div>
              <dt>Read as</dt>
              <dd>
                {expedition.shoppingGoal}
                {expedition.budget !== null ? ` · budget $${expedition.budget}` : ""}
              </dd>
            </div>
          )}
          {expedition.plan?.recipients.map((person) => (
            <div key={person.id}>
              <dt>For</dt>
              <dd>
                {person.name}
                {person.interests.length ? ` · into ${person.interests.join(", ")}` : ""}
                {person.share !== null ? ` · $${person.share} of the budget` : ""}
              </dd>
            </div>
          ))}
        </dl>
        <p className="rh-summary-source">Read from your request by {expedition.engine === "claude" ? "Claude" : "a keyword match"}. It states no facts about products, stores or prices.</p>
      </section>

      <section>
        <h3>What was learned along the way</h3>
        {attune.picks.length ? (
          <dl>
            {attune.picks.map((pick, index) => (
              <div key={index}>
                <dt>{learned[pick.kind]}</dt>
                <dd>
                  {pick.label}
                  {pick.passed.length ? <small> · passed over {pick.passed.join(" and ")}</small> : null}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="rh-note">No treasure was taken on this run, so nothing was learned beyond the request itself.</p>
        )}
        {attune.picks.length > 0 && <p className="rh-summary-source">From the treasures you chose on this run.</p>}
        {rules.length > 0 ? (
          <>
            <h4>What the research says about {theCase.about === "product" ? positionLine(verdict.position) : "this"}</h4>
            <ul className="rh-summary-rules">
              {rules.map((rule) => (
                <li key={rule.id}>
                  <i className={`rh-truth-tier ${rule.weight >= 3 ? "rh-truth-forged" : "rh-truth-probable"}`}>
                    {rule.weight >= 3 ? "Verified rule" : "Probable"}
                  </i>
                  {rule.text.replace(/^About [^:]+: /, "")}
                </li>
              ))}
            </ul>
            <p className="rh-summary-source">From the Axioms truth graph (axioms_consult). Rules for choosing, not prices or offers.</p>
          </>
        ) : (
          <p className="rh-note">
            {truth && truth.status !== "ok" && truth.status !== "not_configured"
              ? truth.reason
              : "The Axioms truth graph had no researched rules to add for this."}
          </p>
        )}
      </section>

      <section>
        <h3>Why this was recommended</h3>
        <p>
          <b>{SIDE_NAMES[verdict.winner]}</b> argued for <b>{positionLine(verdict.position)}</b>;{" "}
          {SIDE_NAMES[loser]} argued for {positionLine(loser === "nova" ? theCase.nova : theCase.auditor)}. You sided with NOVA in{" "}
          {verdict.rulings.nova} {verdict.rulings.nova === 1 ? "round" : "rounds"} and the Auditor in {verdict.rulings.auditor}
          {verdict.casting ? ", which left it level, and you chose between the two yourself." : "."}
        </p>
        <ul className="rh-summary-points">
          {points.map(({ turn, won }, index) => {
            const rests = cited(turn.cite);
            return (
              <li key={index} className={won ? "rh-summary-won" : ""}>
                <p>{turn.text}</p>
                {rests && (
                  <p className="rh-summary-source">
                    {won ? "You backed this point. " : ""}Rests on: {rests.label} ({rests.source})
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        {against.length > 0 && (
          <>
            <h4>What was said against it</h4>
            <ul className="rh-summary-points rh-summary-against">
              {against.map((turn, index) => (
                <li key={index}>
                  <p>{turn.text}</p>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="rh-summary-source">
          The two sides were separate models given the same evidence. Each statement was checked in code against that evidence before it was shown.
        </p>
        {theCase.fellBack && <p className="rh-note">{theCase.fellBack}</p>}
      </section>

      <section>
        <h3>The deals for it</h3>
        {deals.length ? (
          <div className="rh-summary-deals">
            {deals.map((deal) => {
              const check = deal.signal.intel!.verification;
              return (
                <div key={deal.signal.id} className={deal.recommended ? "rh-summary-deal rh-summary-best" : "rh-summary-deal"}>
                  <p className="rh-summary-why">
                    {deal.recommended ? <b>Recommended deal. </b> : null}
                    {deal.signal.merchant.name} sells {deal.signal.merchant.tags.slice(0, 4).join(", ")}.{" "}
                    {check && check.workingCount !== null && check.testedCount !== null
                      ? `SimplyCodes has ${check.workingCount} working ${check.workingCount === 1 ? "code" : "codes"} and ${check.testedCount.toLocaleString("en-US")} checkout tests on record for it${check.lastVerifiedAt ? `, the last on ${shortDate(check.lastVerifiedAt)}` : ""}. `
                      : ""}
                    Chosen because it is this store&rsquo;s most thoroughly proven offer: {verificationLine(deal.offer).toLowerCase()}.
                  </p>
                  <OfferCard
                    merchant={deal.signal.merchant.name}
                    merchantId={deal.signal.merchant.id}
                    offer={deal.offer}
                    source={deal.signal.intel!.source}
                    budget={expedition.budget}
                    saved={saved.some((item) => item.id === `${deal.signal.merchant.id}:${deal.offer.ref}`)}
                    onSave={() => useRelic.getState().saveOffer(deal.signal.id, deal.offer.ref)}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <p className="rh-note">
            None of the stores checked has a usable offer for this right now, and none is made up. Buy it without a code, or try again
            later.
          </p>
        )}
        {bare.length > 0 && (
          <p className="rh-note">
            Checked and found to have no working code: {bare.map((signal) => signal.merchant.name).join(", ")}.
          </p>
        )}
        <p className="rh-summary-source">
          {live
            ? "Stores and offers read live from SimplyCodes (get_merchant_verification, get_merchant_codes). Offers past their end date, or for another country, are left out. No live price is known: the total and the saving are confirmed only at the store’s checkout."
            : "These stores and offers are simulated for development and cannot be redeemed."}
        </p>
      </section>

      <div className="rh-row">
        <button type="button" className="rh-button" onClick={onBack}>
          Back to the ruling
        </button>
        <button type="button" className="rh-button rh-button-main" onClick={onClose}>
          Continue
        </button>
      </div>
    </motion.div>
  );
}
