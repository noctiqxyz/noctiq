import artifacts from "@/lib/contracts/artifacts.json";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { CHAIN } from "@/config/brand";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/abi — NoctiqRetryBudget's ABI and address, for agents and scripts (same build that verify-deployment checks). */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "abi", 30, 1200))) return tooMany();
  return Response.json(
    { contract: "NoctiqRetryBudget", chainId: CHAIN.id, address: ledgerLive() ? CONTRACTS.ledger : null, abi: artifacts.contracts.NoctiqRetryBudget.abi },
    { headers: { "cache-control": "public, max-age=0, s-maxage=300" } },
  );
}
