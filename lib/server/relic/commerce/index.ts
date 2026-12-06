import { demoCommerce } from "./demo-provider";
import type { NeonCommerce } from "./provider";
import { simplyCodesCommerce } from "./simplycodes-provider";

export { CommerceError, type NeonCommerce } from "./provider";

/**
 * NEON_COMMERCE_SOURCE chooses the commerce source: "demo" (the default,
 * simulated and labelled) or "simplycodes" (live, needs AXIOMS_API_KEY).
 * Live mode never falls back to simulated data: a failure is shown as one.
 */
export function neonCommerce(): NeonCommerce {
  return process.env.NEON_COMMERCE_SOURCE?.trim() === "simplycodes"
    ? simplyCodesCommerce
    : demoCommerce;
}
