"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CHAIN, explorerAddress, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { useJson } from "@/lib/useJson";
import { formatMs, formatWei, holdFor } from "@/lib/ledger/math";
import { outputHash } from "@/lib/ledger/hash";
import { reasonsOf } from "@/lib/ledger/reasons";
import { ATTEMPT_STATE, TASK_STATE, type Attempt, type Task } from "@/lib/ledger/types";
import { SLOW_TEXT, encode, readAttempts, readBits, readOwed, readTask, sendAndWait } from "@/lib/ledger/tx";
import type { BookTask } from "@/lib/ledger/book";
import { explain } from "@/lib/client";
import { storageKey } from "@/config/storage";
import { CopyChip } from "@/components/site/CaCopy";

type Resp = { deployed: false } | { deployed: true; task: BookTask | null; readAt: number };

const stCls = (s: number) => (s === 2 ? "st-failed" : s === 3 ? "st-succeeded" : s === 1 ? "st-running" : "st-stopped");

/*
 * The bill of one task. State and attempts are read from the contract now (getTask/getAttempts through the site's relay, so
 * "remaining" is live); the transaction of each step comes from the ledger's events (/api/tasks?id=). An output file can be
 * checked against the recorded hash in the browser.
 */
export function TaskReport({ id }: { id: string }) {
  const wallet = useWallet();
  const { open } = useWalletModal();
  const deployed = ledgerLive();
  const { data: events } = useJson<Resp>(deployed ? `/api/tasks?id=${id}` : null, 20_000);
  const [task, setTask] = useState<Task | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [readAt, setReadAt] = useState<number | null>(null);
  const [owed, setOwed] = useState<bigint | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [check, setCheck] = useState<{ hash: string; match: number | null } | null>(null);
  const [addText, setAddText] = useState("10");

  const load = useCallback(async () => {
    try {
      const t = await readTask(BigInt(id));
      setTask(t);
      setAttempts(t.state ? await readAttempts(BigInt(id), t.attempts) : []);
      setReadAt(Date.now());
      setErr(null);
    } catch (e) {
      setErr(explain(e));
    }
  }, [id]);

  useEffect(() => {
    if (!deployed) return;
    const first = window.setTimeout(load, 0);
    const t = window.setInterval(() => document.visibilityState === "visible" && load(), 15_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [deployed, load]);

  useEffect(() => {
    if (!deployed || !wallet.address) return;
    readOwed(wallet.address)
      .then(setOwed)
      .catch(() => setOwed(null));
  }, [deployed, wallet.address, task]);

  if (!deployed)
    return (
      <div className="card pad grid max-w-[760px] gap-4">
        <span className="chip warn w-fit">Ledger not deployed yet</span>
        <p className="m-0">NoctiqRetryBudget has no address on {CHAIN.name} yet, so task #{id} cannot exist. Attempts run in the browser on the runner page meanwhile.</p>
        <Link className="ulink w-fit" href="/run">
          →| Open the runner
        </Link>
      </div>
    );
  if (err && !task) return <p className="note bad">{err}</p>;
  if (!task) return <p className="muted">Reading task #{id} from the chain…</p>;
  if (task.state === 0)
    return (
      <div className="card pad grid max-w-[640px] gap-3" data-testid="task-missing">
        <p className="m-0">No task #{id} on this ledger (yet).</p>
        <Link className="ulink w-fit" href="/tasks">
          →| All tasks
        </Link>
      </div>
    );

  const book = events && events.deployed ? events.task : null;
  const remaining = task.state === 1 ? task.budgetMs - task.usedMs : 0n;
  const paid = attempts.reduce((s, a) => s + a.costWei, 0n);
  const me = wallet.address?.toLowerCase();
  const isManager = me === task.manager.toLowerCase();
  const addMs = BigInt(Math.max(0, Math.round(Number(addText) * 1000)) || 0);

  async function act(label: string, data: string, value?: bigint, pre?: () => Promise<bigint>) {
    setBusy(label);
    setMsg(null);
    setSlow(false);
    try {
      if (pre) {
        const bits = await pre();
        if (bits !== 0n) throw new Error(`The ledger would refuse: ${reasonsOf(bits).map((r) => r.text.toLowerCase()).join("; ")}.`);
      }
      const { hash } = await sendAndWait(wallet.sendTransaction, { data, value }, () => setSlow(true));
      setMsg(`${label}: done in ${hash.slice(0, 12)}….`);
      await load();
      wallet.refreshBalance();
    } catch (e) {
      setMsg(explain(e));
    } finally {
      setBusy(null);
      setSlow(false);
    }
  }

  async function checkFile(file: File) {
    const text = await file.text();
    const h = outputHash(text);
    const i = attempts.findIndex((a) => a.outputHash.toLowerCase() === h.toLowerCase());
    setCheck({ hash: h, match: i >= 0 ? i + 1 : null });
  }

  const stored = (n: number) => {
    try {
      return localStorage.getItem(storageKey("out", `${CONTRACTS.ledger.toLowerCase()}:${id}:${n}`));
    } catch {
      return null;
    }
  };

  return (
    <div className="grid gap-5" data-testid="task-report">
      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <section className="card pad">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="h3 m-0">{book?.label || `Task #${id}`}</h2>
            <span className={`chip ${task.state === 2 ? "g" : task.state === 1 ? "" : "bad"}`} data-testid="task-state">
              {TASK_STATE[task.state]}
            </span>
          </div>
          <dl className="dl mt-5">
            <dt>Budget</dt>
            <dd className="mono">{formatMs(task.budgetMs)}</dd>
            <dt>Used</dt>
            <dd className="mono">{formatMs(task.usedMs)}</dd>
            <dt>Remaining now</dt>
            <dd className="mono" data-testid="task-remaining">
              {task.inFlight ? `0 ms (attempt ${task.attempts} holds ${formatMs(task.budgetMs - task.usedMs)})` : formatMs(remaining)}
              <span className="faint"> · read {readAt ? new Date(readAt).toLocaleTimeString("en-GB") : "…"}</span>
            </dd>
            <dt>Attempts</dt>
            <dd className="mono">
              {task.attempts}
              {task.finalAttempt ? ` · final output from attempt ${task.finalAttempt}` : ""}
            </dd>
            <dt>Price</dt>
            <dd className="mono">{task.priceWeiPerSecond === 0n ? "0 (budget only)" : `${formatWei(task.priceWeiPerSecond)} per second`}</dd>
            <dt>Paid to runner</dt>
            <dd className="mono">{formatWei(paid)}</dd>
            <dt>Still held</dt>
            <dd className="mono">{formatWei(task.heldWei)}</dd>
            <dt>Manager</dt>
            <dd>
              <a className="mono underline" href={explorerAddress(task.manager)} target="_blank" rel="noreferrer">
                {shortAddress(task.manager, 8, 6)}
              </a>
            </dd>
            <dt>Runner</dt>
            <dd>
              <a className="mono underline" href={explorerAddress(task.runner)} target="_blank" rel="noreferrer">
                {shortAddress(task.runner, 8, 6)}
              </a>
            </dd>
            <dt>Spec hash</dt>
            <dd className="hash">{task.specHash}</dd>
            {book ? (
              <>
                <dt>Opened in</dt>
                <dd>
                  <a className="hash underline" href={explorerTx(book.openTx)} target="_blank" rel="noreferrer">
                    {book.openTx.slice(0, 18)}… (block {book.openBlock.toLocaleString("en-US")})
                  </a>
                </dd>
              </>
            ) : null}
          </dl>
        </section>

        <section className="card pad grid content-start gap-4">
          <h2 className="h3 m-0">Act on this task</h2>
          {!wallet.address ? (
            <>
              <p className="muted m-0 text-[14px]">Reading needs no wallet. The manager can close the task or add budget; anyone owed ETH (runner earnings, manager refunds) can withdraw it.</p>
              <button type="button" className="nq-btn g w-fit" onClick={open}>
                Connect wallet
              </button>
            </>
          ) : (
            <>
              <p className="m-0 text-[14px]">
                You are {isManager ? "the manager" : me === task.runner.toLowerCase() ? "the runner" : "neither manager nor runner"} of this task. Owed to you by the ledger:{" "}
                <span className="mono">{owed === null ? "…" : formatWei(owed)}</span>
              </p>
              {owed ? (
                <button type="button" className="nq-btn g w-fit" disabled={Boolean(busy)} onClick={() => act("Withdraw", encode("withdraw", []))} data-testid="withdraw">
                  Withdraw {formatWei(owed)}
                </button>
              ) : null}
              {isManager && task.state === 1 ? (
                <>
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="grid gap-2">
                      <span className="label-sm">Add budget (seconds)</span>
                      <input className="input w-[140px]" value={addText} onChange={(e) => setAddText(e.target.value)} />
                    </label>
                    <button
                      type="button"
                      className="nq-btn"
                      disabled={Boolean(busy) || addMs === 0n}
                      onClick={() => act("Add budget", encode("addBudget", [BigInt(id), addMs]), holdFor(addMs, task.priceWeiPerSecond))}
                      data-testid="add-budget"
                    >
                      Add {formatMs(addMs)} (holds {formatWei(holdFor(addMs, task.priceWeiPerSecond))})
                    </button>
                  </div>
                  <button
                    type="button"
                    className="nq-btn w-fit"
                    disabled={Boolean(busy)}
                    onClick={() => act("Close task", encode("closeTask", [BigInt(id)]), undefined, () => readBits("checkClose", [BigInt(id), wallet.address]))}
                    data-testid="close-task"
                  >
                    Close the task and return what is held
                  </button>
                </>
              ) : null}
              {busy ? <p className="note g m-0">{busy}: confirm in your wallet…</p> : null}
              {slow ? <p className="note warn m-0">{SLOW_TEXT}</p> : null}
              {msg ? <p className="note m-0">{msg}</p> : null}
            </>
          )}
          <hr className="border-[var(--line)]" />
          <h3 className="label-sm m-0">Check an output file</h3>
          <p className="muted m-0 text-[14px]">Pick a file downloaded from the runner. Its keccak256 is computed here and compared with every attempt&apos;s recorded output hash.</p>
          <input type="file" accept="application/json,.json" className="text-[13px]" onChange={(e) => e.target.files?.[0] && checkFile(e.target.files[0])} data-testid="check-file" />
          {check ? (
            <p className={`note m-0 ${check.match ? "g" : "bad"}`} data-testid="check-result">
              {check.match ? `Match: attempt ${check.match} recorded exactly this output (${check.hash.slice(0, 14)}…).` : `No attempt of this task recorded ${check.hash.slice(0, 14)}….`}
            </p>
          ) : null}
        </section>
      </div>

      <section className="card pad grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="h3 m-0">Attempts</h2>
          <a className="label-sm underline" href={`${CHAIN.explorer}/address/${CONTRACTS.ledger}?tab=logs`} target="_blank" rel="noreferrer">
            All ledger events
          </a>
        </div>
        <div className="scroll-x">
          <table className="table" data-testid="report-attempts">
            <thead>
              <tr>
                <th>#</th>
                <th className="num">Allowed</th>
                <th className="num">Reported</th>
                <th className="num">Billed</th>
                <th className="num">Cost</th>
                <th>Status</th>
                <th>Script / output hash</th>
                <th>Transactions</th>
              </tr>
            </thead>
            <tbody>
              {attempts.map((a, i) => {
                const n = i + 1;
                const b = book?.attempts.find((x) => x.n === n);
                const local = stored(n);
                return (
                  <tr key={n} className="fresh">
                    <td className="mono">{n}</td>
                    <td className="num">{formatMs(a.allowanceMs)}</td>
                    <td className="num">{a.state === 1 ? "…" : formatMs(a.reportedMs)}</td>
                    <td className="num">{a.state === 1 ? "…" : formatMs(a.durationMs)}</td>
                    <td className="num">{formatWei(a.costWei)}</td>
                    <td className={stCls(a.state)}>{ATTEMPT_STATE[a.state]}</td>
                    <td>
                      <CopyChip value={a.scriptHash} head={8} tail={4} />
                      <span className="block h-1" />
                      {a.state === 1 ? <span className="faint">…</span> : <CopyChip value={a.outputHash} head={8} tail={4} />}
                      {local ? <span className="block text-[12px] g">output file held by this browser</span> : null}
                    </td>
                    <td className="text-[13px]">
                      {b ? (
                        <>
                          <a className="underline" href={explorerTx(b.startTx)} target="_blank" rel="noreferrer">
                            start
                          </a>
                          {b.finishTx ? (
                            <>
                              {" · "}
                              <a className="underline" href={explorerTx(b.finishTx)} target="_blank" rel="noreferrer">
                                report
                              </a>
                            </>
                          ) : null}
                        </>
                      ) : (
                        <span className="faint">reading events…</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {attempts.length === 0 ? <p className="faint m-0 text-[14px]">No attempts yet.</p> : null}
        {err ? <p className="note bad m-0">{err}</p> : null}
      </section>
    </div>
  );
}
