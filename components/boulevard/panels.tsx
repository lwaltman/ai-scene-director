"use client";

import { motion } from "motion/react";
import { useState } from "react";

import {
  type BagTotals,
  checkedAgo,
  estimateSavings,
  money,
  offerHeadline,
  savingsNote,
} from "@/lib/boulevard/savings";
import type { CommerceSource, Product, RevealedOffer } from "@/lib/boulevard/types";

const panelMotion = {
  initial: { opacity: 0, x: 40, filter: "blur(8px)" },
  animate: { opacity: 1, x: 0, filter: "blur(0px)" },
  exit: { opacity: 0, x: 30, filter: "blur(6px)" },
  transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] as const },
};

/** A product photo, or the product's initial when the photo is missing. */
function ProductImage({ product }: { product: Product }) {
  const [missing, setMissing] = useState(false);
  if (missing) {
    return (
      <div className="mhb-photo mhb-photo-missing" aria-hidden="true">
        {product.name.charAt(0)}
      </div>
    );
  }
  return (
    // Sample photos are local files; a real catalogue will give remote URLs.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="mhb-photo"
      src={product.image}
      alt={product.name}
      onError={() => setMissing(true)}
    />
  );
}

/** The reveal card for one product: merchant, price, offer and savings. */
export function ProductCard({
  product,
  source,
  picked,
  budget,
  inBag,
  revealed,
  onReveal,
  onAdd,
  onRemove,
  onClose,
}: {
  product: Product;
  source: CommerceSource;
  picked: boolean;
  budget: number | null;
  inBag: boolean;
  revealed: RevealedOffer | undefined;
  onReveal: () => Promise<string | null>;
  onAdd: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [revealing, setRevealing] = useState(false);
  const [revealError, setRevealError] = useState("");
  const offer = product.offer;
  const saving = estimateSavings(product.price, offer);
  const note = savingsNote(product.price, offer);
  const over = budget !== null && product.price > budget;

  const reveal = async () => {
    setRevealing(true);
    setRevealError("");
    const problem = await onReveal();
    if (problem) setRevealError(problem);
    setRevealing(false);
  };

  return (
    <motion.aside className="mhb-panel mhb-glass" {...panelMotion} aria-label={product.name}>
      <button type="button" className="mhb-close" onClick={onClose} aria-label="Close">
        ×
      </button>
      <ProductImage product={product} />

      <div className="mhb-panel-body">
        <p className="mhb-merchant">
          {product.merchant}
          {picked && <span>Chosen for you</span>}
        </p>
        <h3>{product.name}</h3>
        <p className="mhb-blurb">{product.blurb}</p>

        <div className="mhb-price">
          {saving !== null ? (
            <>
              <strong>{money(product.price - saving)}</strong>
              <s>{money(product.price)}</s>
              <em>save {money(saving)}</em>
            </>
          ) : (
            <strong>{money(product.price)}</strong>
          )}
          {over && <span className="mhb-over">Over your {money(budget!)} budget</span>}
        </div>

        {offer ? (
          <div className="mhb-offer">
            <div className="mhb-offer-head">
              <strong>{offerHeadline(offer)}</strong>
              <span
                className={
                  offer.verification.status === "verified" ? "mhb-verified" : "mhb-unverified"
                }
              >
                {offer.verification.status === "verified" ? "Verified" : "Unverified"} ·{" "}
                {checkedAgo(offer.verification.checkedAt)}
              </span>
            </div>
            <p>{offer.title}</p>
            <p className="mhb-fine">
              {offer.verification.successRate !== null &&
                `Worked for ${offer.verification.successRate}% of recent shoppers. `}
              {saving === null ? note : "Saving is an estimate for this item alone."}
            </p>

            {revealed ? (
              <div className="mhb-code">
                <code>{revealed.code}</code>
                {revealed.url ? (
                  <a href={revealed.url} target="_blank" rel="noreferrer">
                    Follow the offer
                  </a>
                ) : (
                  <span>
                    {source === "sample" ? "Sample code, not redeemable" : "Use at checkout"}
                  </span>
                )}
              </div>
            ) : (
              <button type="button" className="mhb-ghost" disabled={revealing} onClick={reveal}>
                {revealing ? "Revealing…" : "Reveal offer"}
              </button>
            )}
            {revealError && <p className="mhb-over">{revealError}</p>}
          </div>
        ) : (
          <div className="mhb-offer mhb-offer-none">
            <p>{note}</p>
          </div>
        )}

        {inBag ? (
          <button type="button" className="mhb-ghost mhb-wide" onClick={onRemove}>
            In your bag · remove
          </button>
        ) : (
          <button type="button" className="mhb-gold mhb-wide" onClick={onAdd}>
            Add to bag
          </button>
        )}
      </div>
    </motion.aside>
  );
}

/** The shopping bag, with the live savings total. */
export function BagDrawer({
  items,
  totals,
  budget,
  onOpen,
  onRemove,
  onClose,
}: {
  items: Product[];
  totals: BagTotals;
  budget: number | null;
  onOpen: (id: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const remaining = budget === null ? null : budget - totals.afterSavings;
  return (
    <motion.aside className="mhb-panel mhb-glass" {...panelMotion} aria-label="Shopping bag">
      <button type="button" className="mhb-close" onClick={onClose} aria-label="Close">
        ×
      </button>
      <div className="mhb-panel-body">
        <p className="mhb-merchant">Your bag</p>
        <h3>{items.length ? `${items.length} chosen` : "Nothing yet"}</h3>

        {items.length === 0 ? (
          <p className="mhb-blurb">
            Step into a storefront and pick something. Savings add up here.
          </p>
        ) : (
          <ul className="mhb-bag-list">
            {items.map((item) => {
              const saving = estimateSavings(item.price, item.offer);
              return (
                <li key={item.id}>
                  <button type="button" onClick={() => onOpen(item.id)}>
                    <strong>{item.name}</strong>
                    <small>
                      {item.merchant}
                      {item.offer && ` · ${offerHeadline(item.offer)}`}
                    </small>
                  </button>
                  <span>
                    {money(item.price)}
                    {saving !== null && <em>−{money(saving)}</em>}
                  </span>
                  <button
                    type="button"
                    className="mhb-remove"
                    onClick={() => onRemove(item.id)}
                    aria-label={`Remove ${item.name}`}
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {items.length > 0 && (
          <dl className="mhb-totals">
            <div>
              <dt>Subtotal</dt>
              <dd>{money(totals.subtotal)}</dd>
            </div>
            <div className="mhb-totals-savings">
              <dt>Potential savings</dt>
              <dd>−{money(totals.savings)}</dd>
            </div>
            <div className="mhb-totals-final">
              <dt>After offers</dt>
              <dd>{money(totals.afterSavings)}</dd>
            </div>
            {remaining !== null && (
              <div>
                <dt>Budget {money(budget!)}</dt>
                <dd className={remaining < 0 ? "mhb-over" : ""}>
                  {remaining < 0 ? `${money(-remaining)} over` : `${money(remaining)} left`}
                </dd>
              </div>
            )}
          </dl>
        )}
        {totals.unestimated > 0 && (
          <p className="mhb-fine">
            {totals.unestimated} item{totals.unestimated === 1 ? " has" : "s have"} an offer
            whose value depends on the order.
          </p>
        )}
        {items.length > 0 && (
          <p className="mhb-fine">
            Savings are estimates: one offer per merchant, applied to that merchant's items.
          </p>
        )}
      </div>
    </motion.aside>
  );
}
