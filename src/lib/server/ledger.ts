import "server-only";
import { decodeEventLog } from "viem";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { LEDGER_ABI } from "@/lib/abi";
import { buildBook, type BookTask, type BookTotals, type LedgerEvent } from "@/lib/ledger/book";
import { blocksMissing, scanBack } from "@/lib/logscan";
import { headBlock, logReader, type RawLog } from "@/lib/server/chainread";

/*
 * The ledger's whole event history, scanned from its deployment block to the head (lib/logscan rules: windows the node accepts,
 * gaps reported, never skip a rate limit). One scan at a time; a complete scan is kept for 15 s; a scan that stopped early is
 * returned but never cached, so the next request tries again.
 */
export type LedgerView =
  | { deployed: false }
  | { deployed: true; address: string; tasks: BookTask[]; totals: BookTotals; scanned: { fromBlock: number; toBlock: number; gaps: [number, number][]; blocksMissing: number; stopped: boolean }; readAt: number };

let cache: { at: number; value: LedgerView } | null = null;
let flying: Promise<LedgerView> | null = null;
const TTL = 15_000;

function decode(l: RawLog): LedgerEvent | null {
  try {
    const d = decodeEventLog({ abi: LEDGER_ABI, data: l.data as `0x${string}`, topics: l.topics as [`0x${string}`, ...`0x${string}`[]] });
    return { name: String(d.eventName), args: d.args, block: Number(BigInt(l.blockNumber)), tx: l.transactionHash, logIndex: Number(BigInt(l.logIndex)) } as unknown as LedgerEvent;
  } catch {
    return null;
  }
}

async function scan(): Promise<LedgerView> {
  if (!ledgerLive()) return { deployed: false };
  const head = await headBlock();
  const from = Math.max(0, CONTRACTS.block || 0);
  const r = await scanBack(logReader({ address: CONTRACTS.ledger, topics: [] }), from, head, { maxCalls: 40 });
  const events = r.logs.map(decode).filter((e): e is LedgerEvent => e !== null);
  const book = buildBook(events);
  return {
    deployed: true,
    address: CONTRACTS.ledger,
    tasks: book.tasks,
    totals: book.totals,
    scanned: { fromBlock: from, toBlock: head, gaps: r.gaps, blocksMissing: blocksMissing(r.gaps), stopped: r.stopped },
    readAt: Date.now(),
  };
}

export async function ledgerView(): Promise<LedgerView> {
  if (cache && Date.now() - cache.at < TTL) return cache.value;
  flying ??= scan()
    .then((v) => {
      if (!v.deployed || !v.scanned.stopped) cache = { at: Date.now(), value: v };
      return v;
    })
    .finally(() => {
      flying = null;
    });
  return flying;
}
