import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.slogan} ${BRAND.tagline} One task gets one compute budget in milliseconds that every attempt (retry) draws from. In the browser, Python runs for real with Pyodide in a Web Worker; the worker is terminated the moment the task's remaining budget hits zero. On ${CHAIN.name}, the contract NoctiqRetryBudget keeps the bill: the manager opens a task with a budget and a price in wei per second (0 = budget only), names one runner, the runner starts an attempt (which reserves what is left) and reports its duration, status and output hash; a report above the reserve is cut to it and ends the task. Anyone can read every attempt. Durations are wall-clock time measured by the runner and capped by the contract; they are not measured by the chain. ${BRAND.symbol} is not needed; token features are a Concept. Not affiliated with Robinhood.`,
    "",
    `Network: ${CHAIN.name} (chain ${CHAIN.id}), gas ETH`,
    `Run a task in the browser: ${BRAND.url}/run`,
    `Bills (all tasks on chain): ${BRAND.url}/tasks · JSON: ${BRAND.url}/api/tasks · one task: ${BRAND.url}/api/tasks?id=<n>`,
    `SDK and Node CLI for agents: ${BRAND.url}/sdk · ABI: ${BRAND.url}/api/abi`,
    `Rules, roles and limits: ${BRAND.url}/method`,
    `Proof of deployment: ${BRAND.url}/api/proof · Health: ${BRAND.url}/api/health`,
    `NoctiqRetryBudget: ${ledgerLive() ? CONTRACTS.ledger : "not deployed yet"}`,
    ...(hasGithub ? [`Source: ${BRAND.github}`] : []),
    ...(BRAND.hasX ? [`X: ${BRAND.x}`] : []),
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
