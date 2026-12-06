import type { CommerceProvider } from "@/lib/server/commerce/provider";
import { sampleProvider } from "@/lib/server/commerce/sample-provider";

/**
 * The commerce provider for this deployment. COMMERCE_SOURCE selects it:
 * "sample" (the default) is the fictional phase 1 catalogue. "simplycodes"
 * is reserved for the MCP adapter and fails loudly until that exists, so a
 * misconfigured demo never falls back to sample data without saying so.
 */
export function commerceProvider(): CommerceProvider {
  const source = process.env.COMMERCE_SOURCE?.trim() || "sample";
  if (source === "sample") return sampleProvider;
  throw new Error(
    `COMMERCE_SOURCE="${source}" is not available yet. Only "sample" is implemented.`,
  );
}
