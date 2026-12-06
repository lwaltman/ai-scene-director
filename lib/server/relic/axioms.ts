import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

// One call to an Axioms MCP server, written from https://developers.axioms.ai/
// (llms-full.txt and tools.json, read 6 Dec 2026):
//
// - Two servers, one key: https://mcp.axioms.ai/mcp (the truth graph:
//   axioms_consult, axioms_ground, axioms_check) and
//   https://mcp.axioms.ai/mcp/deals (SimplyCodes: get_merchant_codes,
//   get_merchant_verification, verify_promo_code, axioms_resolve_checkout,
//   report_code_outcome). Each is its own session.
// - Streamable HTTP with "Authorization: Bearer ax_live_...". One request per
//   HTTP call: batch arrays are refused.
// - The answer is in result.structuredContent. Refusals come back as HTTP 200
//   with isError true and an `error` name in the structured content.

export const AXIOMS_TRUTH = "https://mcp.axioms.ai/mcp";
export const AXIOMS_DEALS = "https://mcp.axioms.ai/mcp/deals";

export type AxiomsAnswer = { answer: Record<string, unknown>; isError: boolean };

export const axiomsKey = () => process.env.AXIOMS_API_KEY?.trim() || "";

export async function callAxioms(
  endpoint: string,
  name: string,
  args: Record<string, unknown>,
  timeoutMs: number,
): Promise<AxiomsAnswer> {
  const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
    requestInit: { headers: { Authorization: `Bearer ${axiomsKey()}` } },
  });
  const client = new Client({ name: "neon-protocol-relic-hunters", version: "0.2.0" });
  try {
    await client.connect(transport);
    const result = await client.callTool({ name, arguments: args }, undefined, { timeout: timeoutMs });
    const structured = result.structuredContent as Record<string, unknown> | undefined;
    const content = Array.isArray(result.content) ? result.content : [];
    const textPart = content.find(
      (part): part is { type: "text"; text: string } => (part as { type?: string }).type === "text",
    );
    let answer: Record<string, unknown> = structured ?? {};
    if (!structured && textPart) {
      try {
        answer = JSON.parse(textPart.text) as Record<string, unknown>;
      } catch {
        answer = { message: textPart.text };
      }
    }
    return { answer, isError: result.isError === true };
  } finally {
    await client.close().catch(() => undefined);
  }
}

/** The name of a refusal, wherever the server put it. */
export function refusalIn(answer: Record<string, unknown>) {
  for (const key of ["error", "reason", "code"]) {
    const value = answer[key];
    if (typeof value === "string" && value) return value;
  }
  return "";
}
