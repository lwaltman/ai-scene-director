"use client";

import { motion } from "motion/react";

import {
  type StorefrontSignal,
  estimateSavings,
  money,
  offerHeadline,
} from "@/lib/boulevard/savings";
import type { CategoryId } from "@/lib/boulevard/types";
import { type PlacedProduct, SCENES, STOREFRONTS } from "@/lib/boulevard/world";

/** The storefronts on the boulevard. Emphasised ones glow and show an offer. */
export function Doorways({
  signals,
  personalised,
  onEnter,
}: {
  signals: Record<CategoryId, StorefrontSignal>;
  personalised: boolean;
  onEnter: (scene: CategoryId) => void;
}) {
  // Light the storefronts one after another, best first.
  const order = [...STOREFRONTS].sort(
    (a, b) => signals[b.scene].relevance - signals[a.scene].relevance,
  );
  return (
    <>
      {STOREFRONTS.map((door) => {
        const signal = signals[door.scene];
        const scene = SCENES[door.scene];
        const delay = personalised ? 0.5 + order.indexOf(door) * 0.45 : 0.2;
        return (
          <motion.button
            key={door.scene}
            type="button"
            className={`mhb-door mhb-door-${signal.level} mhb-align-${door.align}`}
            style={{ left: `${door.x}%`, top: `${door.y}%` }}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay, ease: "easeOut" }}
            onClick={() => onEnter(door.scene)}
          >
            {signal.level === "lit" && <span className="mhb-door-aura" aria-hidden="true" />}
            <span className="mhb-door-pin" aria-hidden="true" />
            <span className="mhb-door-card">
              <strong>{scene.name.replace(/^The /, "")}</strong>
              {signal.level === "lit" && signal.offerLine ? (
                <em>
                  {signal.offerLine}
                  {signal.verified && <i> · verified</i>}
                </em>
              ) : (
                <small>
                  {signal.level === "lit"
                    ? "Chosen for you"
                    : signal.offerLine || scene.tagline}
                </small>
              )}
            </span>
          </motion.button>
        );
      })}
    </>
  );
}

/** The products placed inside a storefront. */
export function ProductMarkers({
  placed,
  picks,
  budget,
  bag,
  active,
  onOpen,
}: {
  placed: PlacedProduct[];
  picks: string[];
  budget: number | null;
  bag: string[];
  active: string | null;
  onOpen: (id: string) => void;
}) {
  return (
    <>
      {placed.map(({ product, x, y }, index) => {
        const picked = picks.includes(product.id);
        const saving = estimateSavings(product.price, product.offer);
        const over = budget !== null && product.price > budget;
        const align = x > 78 ? "right" : x < 22 ? "left" : "center";
        return (
          <motion.button
            key={product.id}
            type="button"
            className={`mhb-marker mhb-align-${align}${picked ? " mhb-marker-pick" : ""}${
              active === product.id ? " mhb-marker-active" : ""
            }${over ? " mhb-marker-over" : ""}`}
            style={{ left: `${x}%`, top: `${y}%` }}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.9 + index * 0.18, ease: "backOut" }}
            onClick={() => onOpen(product.id)}
            aria-label={`${product.name}, ${money(product.price)}`}
          >
            <span className="mhb-marker-dot" aria-hidden="true">
              {bag.includes(product.id) ? "✓" : ""}
            </span>
            <span className="mhb-marker-tag">
              <strong>{product.name}</strong>
              <span>
                {money(product.price)}
                {product.offer && (
                  <em>
                    {saving !== null ? `save ${money(saving)}` : offerHeadline(product.offer)}
                  </em>
                )}
              </span>
              {picked && <small>Chosen for you</small>}
            </span>
          </motion.button>
        );
      })}
    </>
  );
}
