import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { CONTRACTS, CONTRACT_NAME, ledgerLive } from "@/config/contracts";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { ledgerView } from "@/lib/server/ledger";
import { headBlock, rpcBatch } from "@/lib/server/chainread";
import { ok } from "@/lib/server/respond";
import { deployCommit } from "@/lib/server/buildinfo";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/proof — what anyone can check about this deployment in one request: chain id answered by the RPC, latest block, the
 * ledger address with whether code is there, totals and event counts from the ledger's own logs (with the scanned range and any
 * gaps), the token address, the source repository and the commit of the private deploy repository (labelled as such: it is not
 * a public commit). Linked from llms.txt and the footer.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 600))) return tooMany();
  let chainId: number | null = null;
  let latest: number | null = null;
  let code: boolean | null = null;
  try {
    latest = await headBlock();
    const r = await rpcBatch<string>([
      { method: "eth_chainId", params: [] },
      { method: "eth_getCode", params: [ledgerLive() ? CONTRACTS.ledger : "0x0000000000000000000000000000000000000000", "latest"] },
    ]);
    chainId = typeof r[0] === "string" ? Number(BigInt(r[0])) : null;
    code = ledgerLive() ? typeof r[1] === "string" && r[1].length > 2 : null;
  } catch {
    // reported as null below
  }
  let book: unknown = null;
  try {
    const v = await ledgerView();
    if (v.deployed) {
      const counts: Record<string, number> = { TaskOpened: v.totals.tasks, AttemptStarted: v.totals.attempts, AttemptFinished: 0, TaskEnded: 0, Withdrawn: v.totals.withdrawals };
      for (const t of v.tasks) {
        counts.AttemptFinished += t.attempts.filter((a) => a.finishTx).length;
        if (t.endTx) counts.TaskEnded += 1;
      }
      book = { totals: v.totals, events: counts, scanned: v.scanned };
    }
  } catch {
    // left null
  }
  return ok(
    {
      site: BRAND.url,
      chain: { name: CHAIN.name, expectedChainId: CHAIN.id, chainIdFromRpc: chainId, latestBlock: latest, explorer: CHAIN.explorer },
      contracts: {
        [CONTRACT_NAME]: ledgerLive()
          ? { address: CONTRACTS.ledger, deployBlock: CONTRACTS.block, deployTx: CONTRACTS.tx || null, hasCode: code, explorer: `${CHAIN.explorer}/address/${CONTRACTS.ledger}?tab=logs` }
          : { address: null, status: "not deployed yet" },
      },
      ledger: book,
      pythonRunner: "Pyodide in a Web Worker in the visitor's browser (served from this site under /pyodide/); hard stop = worker terminated at the cap",
      token: { symbol: BRAND.symbol, address: TOKEN.isLive ? BRAND.ca : null, status: TOKEN.isLive ? "live" : "TBA" },
      source: { repository: hasGithub ? BRAND.github : null, note: hasGithub ? "The public repository is a copy of the deployed code pushed separately (without private working notes); its commit ids differ from deployCommit." : null },
      deployCommit: deployCommit(),
      readAt: Date.now(),
    },
    10,
  );
}
