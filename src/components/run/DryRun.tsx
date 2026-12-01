"use client";

import { useState } from "react";
import { CONTRACTS } from "@/config/contracts";
import { reasonsOf } from "@/lib/ledger/reasons";
import { readBits } from "@/lib/ledger/tx";
import { explain } from "@/lib/client";
import { formatWei } from "@/lib/ledger/math";

export type DryCall = {
  fn: string;
  args: string[];
  data: string;
  value?: bigint;
  check: { fn: "checkOpen" | "checkStart" | "checkFinish" | "checkClose" | "checkManage"; args: readonly unknown[] };
  from: string;
};

/*
 * Dry run of the next write, without a wallet: the exact function, arguments and calldata that would be sent, and (once the
 * ledger is deployed) the answer of the contract's own check…() view for that call, which returns the same reason bits the write
 * would revert with. Nothing is signed or sent.
 */
export function DryRun({ call, deployed }: { call: DryCall | null; deployed: boolean }) {
  const [res, setRes] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!call) return null;
  async function check() {
    if (!call) return;
    setBusy(true);
    setRes(null);
    try {
      const bits = await readBits(call.check.fn, call.check.args);
      setRes(bits === 0n ? `${call.check.fn}() = 0: the ledger would accept this call from ${call.from}.` : `${call.check.fn}() = ${bits}: ${reasonsOf(bits).map((r) => r.text).join("; ")}.`);
    } catch (e) {
      setRes(explain(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="card pad" data-testid="dry-run">
      <summary className="flex cursor-pointer items-center justify-between gap-3">
        <span className="h3">Dry run: {call.fn}</span>
        <span className="label-sm">no wallet needed</span>
      </summary>
      <div className="mt-4 grid gap-3">
        <dl className="dl">
          <dt>Contract</dt>
          <dd className="mono text-[13px]">{deployed ? CONTRACTS.ledger : "NoctiqRetryBudget (not deployed yet)"}</dd>
          <dt>Function</dt>
          <dd className="mono text-[13px]">{call.fn}</dd>
          <dt>Arguments</dt>
          <dd className="mono text-[13px]">
            {call.args.map((a) => (
              <span key={a} className="block">
                {a}
              </span>
            ))}
          </dd>
          {call.value !== undefined ? (
            <>
              <dt>Value</dt>
              <dd className="mono text-[13px]">{formatWei(call.value)}</dd>
            </>
          ) : null}
          <dt>Calldata</dt>
          <dd className="hash" data-testid="dry-calldata">
            {call.data}
          </dd>
        </dl>
        {deployed ? (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="nq-btn" onClick={check} disabled={busy} data-testid="dry-check">
              Ask the contract ({call.check.fn})
            </button>
            {res ? (
              <span className="text-[14px]" data-testid="dry-result">
                {res}
              </span>
            ) : null}
          </div>
        ) : (
          <p className="note m-0 text-[14px]">The contract is not deployed yet, so only the calldata can be shown; it is built by the same code that will send it.</p>
        )}
      </div>
    </details>
  );
}
