"use client";

import { useEffect, useRef, useState } from "react";
import { CONTRACTS } from "@/config/contracts";
import { reasonsOf } from "@/lib/ledger/reasons";
import { readBits } from "@/lib/ledger/tx";
import { explain, rpcCall } from "@/lib/client";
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
 * would revert with. Nothing is signed or sent. With `ask` set, the panel opens and asks the contract by itself (one eth_call
 * pinned to the head block it read first), so the answer is on screen without a click.
 */
export function DryRun({ call, deployed, ask = false, lead }: { call: DryCall | null; deployed: boolean; ask?: boolean; lead?: string }) {
  const [res, setRes] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef<string | null>(null);
  async function check() {
    if (!call) return;
    setBusy(true);
    setRes(null);
    try {
      const head = await rpcCall<string>("eth_blockNumber", []);
      const bits = await readBits(call.check.fn, call.check.args, head);
      const at = `Read from the live contract at block ${BigInt(head).toLocaleString("en-US")} with eth_call: no wallet, nothing signed or sent.`;
      setRes(bits === 0n ? `${call.check.fn}() = 0: the ledger would accept this call from ${call.from}. ${at}` : `${call.check.fn}() = ${bits}: ${reasonsOf(bits).map((r) => r.text).join("; ")}. ${at}`);
    } catch (e) {
      setRes(explain(e));
    } finally {
      setBusy(false);
    }
  }
  const key = call ? `${call.check.fn}:${call.data}:${call.from}` : null;
  useEffect(() => {
    if (!ask || !deployed || !key || asked.current === key) return;
    asked.current = key;
    const timer = setTimeout(() => void check(), 0);
    return () => clearTimeout(timer);
    // check() reads the current call; key changes whenever the call does
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, deployed, key]);
  if (!call) return null;
  return (
    <details className="card pad" data-testid="dry-run" open={ask || undefined}>
      <summary className="flex cursor-pointer items-center justify-between gap-3">
        <span className="h3">Dry run: {call.fn}</span>
        <span className="label-sm">no wallet needed</span>
      </summary>
      <div className="mt-4 grid gap-3">
        {lead ? (
          <p className="m-0 text-[14px]" data-testid="dry-lead">
            {lead}
          </p>
        ) : null}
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
