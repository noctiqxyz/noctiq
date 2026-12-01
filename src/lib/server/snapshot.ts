import "server-only";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { ETH_USD_FEED, FEED_ABI } from "@/config/feeds";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { rpcBatch } from "@/lib/server/chainread";

/* Light live facts for every page: head block and its time, gas price, base fee of the last 24 blocks (eth_feeHistory),
 * Chainlink ETH/USD with its update time, and whether the ledger has code. */

export type ChainSnapshot = {
  block: number | null;
  time: number | null;
  gasPriceWei: string | null;
  baseFees: { block: number; wei: string }[];
  ethUsd: { price: number; updatedAt: number; feed: string } | null;
  ledgerCode: boolean | null;
  readAt: number;
};

export async function readSnapshot(): Promise<ChainSnapshot> {
  const head = await rpcBatch<unknown>([{ method: "eth_getBlockByNumber", params: ["latest", false] }]).catch(() => [null]);
  const blk = head[0] as { number?: string; timestamp?: string } | null;
  const n = blk?.number ? Number(BigInt(blk.number)) : null;
  const calls = [
    { method: "eth_gasPrice", params: [] },
    { method: "eth_call", params: [{ to: ETH_USD_FEED, data: encodeFunctionData({ abi: FEED_ABI, functionName: "latestRoundData" }) }, "latest"] },
    { method: "eth_feeHistory", params: ["0x18", "latest", []] },
    { method: "eth_getCode", params: [ledgerLive() ? CONTRACTS.ledger : ETH_USD_FEED, "latest"] },
  ];
  const r = await rpcBatch<unknown>(calls).catch(() => calls.map(() => null));
  let ethUsd: ChainSnapshot["ethUsd"] = null;
  try {
    if (typeof r[1] === "string" && r[1].length > 2) {
      const [, answer, , updatedAt] = decodeFunctionResult({ abi: FEED_ABI, functionName: "latestRoundData", data: r[1] as `0x${string}` });
      if (answer > 0n) ethUsd = { price: Number(answer) / 1e8, updatedAt: Number(updatedAt), feed: ETH_USD_FEED };
    }
  } catch {
    ethUsd = null;
  }
  const fh = r[2] as { oldestBlock?: string; baseFeePerGas?: string[] } | null;
  const baseFees =
    fh?.oldestBlock && Array.isArray(fh.baseFeePerGas)
      ? fh.baseFeePerGas.slice(0, 24).map((w, i) => ({ block: Number(BigInt(fh.oldestBlock!)) + i, wei: BigInt(w).toString() }))
      : [];
  return {
    block: n,
    time: blk?.timestamp ? Number(BigInt(blk.timestamp)) : null,
    gasPriceWei: typeof r[0] === "string" ? BigInt(r[0]).toString() : null,
    baseFees,
    ethUsd,
    ledgerCode: ledgerLive() ? typeof r[3] === "string" && (r[3] as string).length > 2 : null,
    readAt: Date.now(),
  };
}
