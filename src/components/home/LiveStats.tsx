"use client";

import { CountUp } from "@/components/site/CountUp";
import { useChain } from "@/components/site/useChain";
import { useJson } from "@/lib/useJson";

type Proof = { contracts: Record<string, { address: string | null }>; ledger: { totals: { tasks: number; attempts: number; msRecorded: string } } | null };

/* The reference's 2x2 stats, filled with numbers read now: the ledger's own totals (or "not deployed yet") and the chain head. */
export function LiveStats() {
  const { data: proof } = useJson<Proof>("/api/proof", 60_000);
  const { data: chain } = useChain();
  const deployed = Boolean(proof && Object.values(proof.contracts)[0]?.address);
  const totals = proof?.ledger?.totals ?? null;
  const pending = proof === null;
  const ledgerNote = pending ? "reading /api/proof" : deployed ? "from the ledger's events" : "ledger not deployed yet";
  return (
    <div className="stats" data-testid="live-stats">
      <div>
        <span className="label-sm">Tasks on chain</span>
        <span className="n">{deployed ? <CountUp value={totals?.tasks ?? null} /> : "—"}</span>
        <span className="s">{ledgerNote}</span>
      </div>
      <div>
        <span className="label-sm">Attempts recorded</span>
        <span className="n">{deployed ? <CountUp value={totals?.attempts ?? null} /> : "—"}</span>
        <span className="s">{ledgerNote}</span>
      </div>
      <div>
        <span className="label-sm">Seconds billed</span>
        <span className="n">{deployed && totals ? <CountUp value={Number(totals.msRecorded) / 1000} digits={1} /> : "—"}</span>
        <span className="s">{ledgerNote}</span>
      </div>
      <div>
        <span className="label-sm">Robinhood Chain block</span>
        <span className="n" data-testid="stat-block">
          <CountUp value={chain?.block ?? null} />
        </span>
        <span className="s">read now through /api/chain</span>
      </div>
    </div>
  );
}
