// Checks the two Axioms MCP servers with the key in AXIOMS_API_KEY and prints
// what each one actually answers, so the field names the app reads can be
// compared with the real thing.
//
//   node --env-file=.env.local scripts/check-axioms.mjs [merchant-domain] [topic]
//
// It makes one truth-graph call (axioms_consult), one merchant scan
// (get_merchant_verification, which does not count toward the daily promo
// cap) and, only with --codes, one get_merchant_codes call (which does).

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const key = process.env.AXIOMS_API_KEY?.trim();
if (!key) {
  console.error("Set AXIOMS_API_KEY in .env.local first (https://console.axioms.ai/account/keys).");
  process.exit(1);
}
const args = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const withCodes = process.argv.includes("--codes");
const merchant = args[0] ?? "casper.com";
const topic = args[1] ?? "mattresses";

async function call(endpoint, name, input) {
  const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
    requestInit: { headers: { Authorization: `Bearer ${key}` } },
  });
  const client = new Client({ name: "neon-protocol-check", version: "0.1.0" });
  try {
    await client.connect(transport);
    const tools = await client.listTools();
    console.log(`\n== ${endpoint}\n   tools: ${tools.tools.map((tool) => tool.name).join(", ")}`);
    const result = await client.callTool({ name, arguments: input }, undefined, { timeout: 20_000 });
    console.log(`-- ${name}(${JSON.stringify(input)}) isError=${result.isError === true}`);
    console.log(JSON.stringify(result.structuredContent ?? result.content, null, 2));
  } catch (caught) {
    console.log(`\n== ${endpoint}\n-- ${name} FAILED: ${caught instanceof Error ? caught.message : caught}`);
  } finally {
    await client.close().catch(() => undefined);
  }
}

await call("https://mcp.axioms.ai/mcp", "axioms_consult", { topic, question: `what actually matters when choosing ${topic}` });
await call("https://mcp.axioms.ai/mcp/deals", "get_merchant_verification", { merchant });
if (withCodes) await call("https://mcp.axioms.ai/mcp/deals", "get_merchant_codes", { merchant, limit: 3 });
