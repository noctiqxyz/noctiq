"use client";

import Link from "next/link";
import { CHAIN, shortAddress } from "@/config/brand";
import { useJson } from "@/lib/useJson";
import { formatMs, formatWei } from "@/lib/ledger/math";
import { TASK_STATE } from "@/lib/ledger/types";
import type { BookTask, BookTotals } from "@/lib/ledger/book";
import { CountUp } from "@/components/site/CountUp";

type Resp =
  | { deployed: false; status: string }
  | { deployed: true; address: string; totals: BookTotals; tasks: (Omit<BookTask, "changes"> & { changes: number })[]; scanned: { fromBlock: number; toBlock: number; gaps: [number, number][]; blocksMissing: number; stopped: boolean }; readAt: number };

/* Every task in NoctiqRetryBudget, from its events (GET /api/tasks), newest first. */
export function TasksIndex() {
  const { data, error, loading } = useJson<Resp>("/api/tasks", 30_000);
  if (!data) return <p className={error ? "note bad" : "muted"}>{error ?? (loading ? "Reading the ledger's events…" : "")}</p>;
  if (!data.deployed)
    return (
      <div className="card pad grid max-w-[760px] gap-4" data-testid="tasks-undeployed">
        <span className="chip warn w-fit">Ledger not deployed yet</span>
        <p className="m-0">NoctiqRetryBudget has no address on {CHAIN.name} yet, so there are no bills to read. Python already runs on the runner page; recording starts the day the contract is deployed, and this page then lists every task from its events.</p>
        <Link className="ulink w-fit" href="/run">
          →| Run a task in this browser
        </Link>
      </div>
    );
  return (
    <div className="grid gap-6" data-testid="tasks-list">
      <div className="stats" style={{ maxWidth: "none", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}>
        <div>
          <span className="label-sm">Tasks</span>
          <span className="n">
            <CountUp value={data.totals.tasks} />
          </span>
        </div>
        <div>
          <span className="label-sm">Attempts</span>
          <span className="n">
            <CountUp value={data.totals.attempts} />
          </span>
        </div>
        <div>
          <span className="label-sm">Time billed</span>
          <span className="n">{formatMs(BigInt(data.totals.msRecorded))}</span>
        </div>
        <div>
          <span className="label-sm">ETH paid to runners</span>
          <span className="n">{formatWei(BigInt(data.totals.weiPaid))}</span>
        </div>
      </div>
      <p className="faint m-0 text-[13px]">
        Scanned blocks {data.scanned.fromBlock.toLocaleString("en-US")}–{data.scanned.toBlock.toLocaleString("en-US")} of{" "}
        <a className="underline" href={`${CHAIN.explorer}/address/${data.address}?tab=logs`} target="_blank" rel="noreferrer">
          the ledger&apos;s events
        </a>
        {data.scanned.blocksMissing ? ` · ${data.scanned.blocksMissing.toLocaleString("en-US")} blocks could not be read (listed in /api/tasks)` : " · no gaps"}.
      </p>
      {data.tasks.length === 0 ? (
        <p className="note m-0">No task has been opened yet. Open the first one from the runner.</p>
      ) : (
        <div className="card scroll-x">
          <table className="table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Label</th>
                <th>Manager / runner</th>
                <th className="num">Budget</th>
                <th className="num">Used</th>
                <th className="num">Attempts</th>
                <th>State</th>
                <th className="num">Paid</th>
              </tr>
            </thead>
            <tbody>
              {data.tasks.map((t) => (
                <tr key={t.id}>
                  <td className="mono">
                    <Link className="underline" href={`/tasks/${t.id}`}>
                      #{t.id}
                    </Link>
                  </td>
                  <td className="max-w-[240px] truncate">{t.label || <span className="faint">(no label)</span>}</td>
                  <td className="mono text-[12.5px]">
                    {shortAddress(t.manager)}
                    <span className="faint block">{shortAddress(t.runner)}</span>
                  </td>
                  <td className="num">{formatMs(BigInt(t.budgetMs))}</td>
                  <td className="num">{formatMs(BigInt(t.usedMs))}</td>
                  <td className="num">{t.attempts.length}</td>
                  <td className={t.state === 2 ? "st-succeeded" : t.state === 1 ? "" : "st-stopped"}>{TASK_STATE[t.state]}</td>
                  <td className="num">{formatWei(BigInt(t.paidWei))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
