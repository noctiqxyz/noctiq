import { CHAIN } from "@/config/brand";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { rpcBatch } from "@/lib/server/chainread";
import { ok } from "@/lib/server/respond";
import { deployCommit } from "@/lib/server/buildinfo";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/*
 * GET /api/health: a short liveness answer (chain id from the RPC and the commit of the private deploy repository). The probe is memoised for 10 s and
 * single-flight, so a burst of health checks costs one RPC call. The full picture, with the ledger and its events, is /api/proof.
 */
let last: { at: number; chainId: number | null } | null = null;
let flying: Promise<number | null> | null = null;

async function probe(): Promise<number | null> {
  if (last && Date.now() - last.at < 10_000) return last.chainId;
  flying ??= rpcBatch<string>([{ method: "eth_chainId", params: [] }])
    .then((r) => (typeof r[0] === "string" ? Number(BigInt(r[0])) : null))
    .catch(() => null)
    .then((id) => {
      last = { at: Date.now(), chainId: id };
      return id;
    })
    .finally(() => {
      flying = null;
    });
  return flying;
}

export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "health", 30, 600))) return tooMany();
  const chainId = await probe();
  return ok(
    {
      ok: chainId === CHAIN.id,
      chainId,
      expectedChainId: CHAIN.id,
      deployCommit: deployCommit(),
      proof: "/api/proof",
    },
    10,
  );
}
