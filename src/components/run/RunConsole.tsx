"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CHAIN, explorerTx, isAddress, shortAddress } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { EXAMPLES, exampleById } from "@/lib/runner/examples";
import { runPython, type RunResult } from "@/lib/runner/pyRunner";
import { costWei, record, remainingMs, taskState, usedMs, type LocalTask } from "@/lib/runner/budget";
import { STATUS_CODE, outputFile, outputHash, scriptHash, type AttemptStatus } from "@/lib/ledger/hash";
import { MAX_BUDGET_MS, MIN_BUDGET_MS, costOf, formatMs, formatWei, holdFor, parseEthPerSecond } from "@/lib/ledger/math";
import { reasonsOf } from "@/lib/ledger/reasons";
import { ATTEMPT_STATE, TASK_STATE, type Attempt, type Task } from "@/lib/ledger/types";
import { SLOW_TEXT, encode, labelBytes, readAttempts, readBits, readTask, sendAndWait } from "@/lib/ledger/tx";
import { explain } from "@/lib/client";
import { storageKey } from "@/config/storage";
import { DryRun, type DryCall } from "@/components/run/DryRun";

type Out = { stdout: string; stderr: string; file: string; hash: string; status: AttemptStatus; loadMs: number; version: string; error: string | null };
type ChainTask = { id: bigint; task: Task; attempts: Attempt[]; txs: Record<string, string> };

const STATUS_CLASS: Record<string, string> = { failed: "st-failed", succeeded: "st-succeeded", stopped: "st-stopped" };
const SEG_CLASS: Record<number, string> = { 2: "failed", 3: "succeeded", 4: "stopped", 5: "stopped" };

function saveOutput(key: string, out: Out) {
  try {
    localStorage.setItem(storageKey("out", key), JSON.stringify(out));
  } catch {
    // storage full or blocked: the output stays on screen and can be downloaded
  }
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function RunConsole() {
  const params = useSearchParams();
  const wallet = useWallet();
  const { open: openWallet } = useWalletModal();

  const [exampleId, setExampleId] = useState(() => exampleById(params.get("example") ?? "csv").id);
  const example = exampleById(exampleId);
  const [version, setVersion] = useState(0);
  const [code, setCode] = useState(example.versions[0].code);
  const [budgetText, setBudgetText] = useState(String(example.budgetSeconds));
  const initialPrice = params.get("price");
  const [priceText, setPriceText] = useState(initialPrice && parseEthPerSecond(initialPrice) !== null ? initialPrice : "0");
  const [mode, setMode] = useState<"local" | "chain">(initialPrice !== null || params.get("task") ? "chain" : "local");
  const [runnerText, setRunnerText] = useState("");

  const [local, setLocal] = useState<LocalTask | null>(null);
  const [outs, setOuts] = useState<Record<string, Out>>({});
  const [shown, setShown] = useState<string | null>(null);
  const [phase, setPhase] = useState<string | null>(null);
  const [live, setLive] = useState<{ t0: number; allowance: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [streamOut, setStreamOut] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [hit, setHit] = useState(false);

  const [chain, setChain] = useState<ChainTask | null>(null);
  const [pending, setPending] = useState<{ id: bigint; n: number; durationMs: number; status: AttemptStatus; hash: string } | null>(null);
  const deployed = ledgerLive();

  const budgetMs = Math.round(Number(budgetText) * 1000);
  const budgetOk = Number.isFinite(budgetMs) && BigInt(Math.max(0, budgetMs)) >= MIN_BUDGET_MS && BigInt(Math.max(0, budgetMs)) <= MAX_BUDGET_MS;
  const priceWei = parseEthPerSecond(priceText);
  const sHash = useMemo(() => scriptHash(code), [code]);
  const runner = isAddress(runnerText.trim()) ? runnerText.trim() : wallet.address ?? "";

  // switch example
  const pick = (id: string) => {
    const e = exampleById(id);
    setExampleId(e.id);
    setVersion(0);
    setCode(e.versions[0].code);
    setBudgetText(String(e.budgetSeconds));
    setLocal(null);
    setChain(null);
    setShown(null);
    setStreamOut("");
    setError(null);
  };
  const pickVersion = (i: number) => {
    setVersion(i);
    setCode(example.versions[i].code);
  };

  // live progress of the running attempt
  useEffect(() => {
    if (!live) return;
    let raf = 0;
    const tick = () => {
      setElapsed(Math.min(live.allowance, performance.now() - live.t0));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [live]);

  // resume a chain task from ?task=
  const refreshChain = useCallback(async (id: bigint, txs: Record<string, string> = {}) => {
    const task = await readTask(id);
    if (task.state === 0) throw new Error(`Task #${id} does not exist on this ledger.`);
    const attempts = await readAttempts(id, task.attempts);
    setChain((c) => ({ id, task, attempts, txs: { ...(c?.id === id ? c.txs : {}), ...txs } }));
    return { task, attempts };
  }, []);
  useEffect(() => {
    const t = params.get("task");
    if (!deployed || !t || !/^\d{1,10}$/.test(t)) return;
    const timer = setTimeout(() => {
      refreshChain(BigInt(t))
        .then(({ task }) => setBudgetText(String(Number(task.budgetMs) / 1000)))
        .catch((e) => setError(explain(e)));
    }, 0);
    return () => clearTimeout(timer);
  }, [deployed, params, refreshChain]);

  async function execute(allowance: number): Promise<{ res: RunResult; out: Out }> {
    setStreamOut("");
    setHit(false);
    setPhase("Loading Python (Pyodide; the first visit downloads about 12 MB). Loading time is not counted.");
    const res = await runPython(code, allowance, (e) => {
      if (e.type === "started") {
        setPhase("Running");
        setLive({ t0: e.at, allowance });
      }
      if (e.type === "out") setStreamOut((s) => (s.length > 20_000 ? s : s + e.text));
    });
    setLive(null);
    if (res.stoppedAtCap) setHit(true);
    const file = outputFile({ status: res.status, stdout: res.stdout, stderr: res.stderr });
    const out: Out = { stdout: res.stdout, stderr: res.stderr, file, hash: outputHash(file), status: res.status, loadMs: res.loadMs, version: res.version, error: res.error };
    return { res, out };
  }

  // ------------------------------------------------------------------ local (this browser only)
  async function runLocal() {
    setError(null);
    const task = local ?? { budgetMs, attempts: [] };
    if (taskState(task) !== "open") return;
    try {
      const allowance = remainingMs(task);
      const { res, out } = await execute(allowance);
      const next = record(task, { durationMs: res.durationMs, status: res.status, scriptHash: sHash, outputHash: out.hash, error: res.error, at: Date.now() });
      const key = `local:${next.attempts.length}`;
      setOuts((o) => ({ ...o, [key]: out }));
      setShown(key);
      setLocal(next);
    } catch (e) {
      setError(explain(e));
    } finally {
      setPhase(null);
      setLive(null);
    }
  }

  // ------------------------------------------------------------------ on chain
  async function openOnChain() {
    if (!wallet.address || priceWei === null || !budgetOk) return;
    setError(null);
    setSlow(false);
    const label = `${example.title} ${example.versions[version].label}`.slice(0, 64);
    const hold = holdFor(BigInt(budgetMs), priceWei);
    try {
      setPhase("Checking with checkOpen()");
      const bits = await readBits("checkOpen", [runner, BigInt(budgetMs), priceWei, hold, BigInt(labelBytes(label))]);
      if (bits !== 0n) throw new Error(`The ledger would refuse: ${reasonsOf(bits).map((r) => r.text.toLowerCase()).join("; ")}.`);
      setPhase("Confirm openTask in your wallet");
      const { hash, events } = await sendAndWait(wallet.sendTransaction, { data: encode("openTask", [runner, BigInt(budgetMs), priceWei, sHash, label]), value: hold }, () => setSlow(true));
      const opened = events.find((e) => e.eventName === "TaskOpened");
      if (!opened) throw new Error("The receipt has no TaskOpened event.");
      const id = opened.args.taskId as bigint;
      await refreshChain(id, { open: hash });
      window.history.replaceState(null, "", `/run?task=${id}`);
      wallet.refreshBalance();
    } catch (e) {
      setError(explain(e));
    } finally {
      setPhase(null);
      setSlow(false);
    }
  }

  async function sendReport(p: { id: bigint; n: number; durationMs: number; status: AttemptStatus; hash: string }) {
    setPhase(`Confirm finishAttempt #${p.n} in your wallet`);
    const bits = await readBits("checkFinish", [p.id, wallet.address, p.n, STATUS_CODE[p.status]]);
    if (bits !== 0n) throw new Error(`The ledger would refuse the report: ${reasonsOf(bits).map((r) => r.text.toLowerCase()).join("; ")}.`);
    const { hash } = await sendAndWait(wallet.sendTransaction, { data: encode("finishAttempt", [p.id, p.n, BigInt(p.durationMs), STATUS_CODE[p.status], p.hash]) }, () => setSlow(true));
    setPending(null);
    await refreshChain(p.id, { [`finish:${p.n}`]: hash });
  }

  async function runOnChain() {
    if (!chain || !wallet.address) return;
    setError(null);
    setSlow(false);
    const id = chain.id;
    try {
      setPhase("Checking with checkStart()");
      const bits = await readBits("checkStart", [id, wallet.address]);
      if (bits !== 0n) throw new Error(`The ledger would refuse: ${reasonsOf(bits).map((r) => r.text.toLowerCase()).join("; ")}.`);
      setPhase("Confirm startAttempt in your wallet");
      const { hash, events } = await sendAndWait(wallet.sendTransaction, { data: encode("startAttempt", [id, sHash]) }, () => setSlow(true));
      setSlow(false);
      const started = events.find((e) => e.eventName === "AttemptStarted");
      if (!started) throw new Error("The receipt has no AttemptStarted event.");
      const n = Number(started.args.attempt);
      const allowance = Number(started.args.allowanceMs as bigint);
      await refreshChain(id, { [`start:${n}`]: hash });
      const { res, out } = await execute(allowance);
      const key = `${id}:${n}`;
      saveOutput(`${CONTRACTS.ledger.toLowerCase()}:${key}`, out);
      setOuts((o) => ({ ...o, [key]: out }));
      setShown(key);
      const p = { id, n, durationMs: res.durationMs, status: res.status, hash: out.hash };
      setPending(p);
      await sendReport(p);
      wallet.refreshBalance();
    } catch (e) {
      setError(explain(e));
    } finally {
      setPhase(null);
      setLive(null);
      setSlow(false);
    }
  }

  async function retryReport() {
    if (!pending) return;
    setError(null);
    try {
      await sendReport(pending);
    } catch (e) {
      setError(explain(e));
    } finally {
      setPhase(null);
      setSlow(false);
    }
  }

  // ------------------------------------------------------------------ view model
  const busy = phase !== null;
  const view = useMemo(() => {
    if (mode === "chain" && chain) {
      const t = chain.task;
      const bud = Number(t.budgetMs);
      return {
        budget: bud,
        used: Number(t.usedMs),
        segs: chain.attempts.map((a, i) => ({ n: i + 1, ms: Number(a.durationMs), cls: SEG_CLASS[a.state] ?? "live" })),
        state: TASK_STATE[t.state] ?? String(t.state),
        open: t.state === 1,
        cost: t.attempts ? chain.attempts.reduce((s, a) => s + a.costWei, 0n) : 0n,
      };
    }
    const t = local ?? { budgetMs: budgetOk ? budgetMs : 0, attempts: [] };
    return {
      budget: t.budgetMs,
      used: usedMs(t),
      segs: t.attempts.map((a) => ({ n: a.n, ms: a.durationMs, cls: a.status })),
      state: taskState(t) === "open" ? (t.attempts.length ? "Open" : "Not started") : taskState(t) === "succeeded" ? "Succeeded" : "Budget used up",
      open: taskState(t) === "open",
      cost: priceWei !== null ? costWei(t, priceWei) : 0n,
    };
  }, [mode, chain, local, budgetMs, budgetOk, priceWei]);

  const remaining = Math.max(0, view.budget - view.used - (live ? elapsed : 0));
  const pct = (ms: number) => (view.budget > 0 ? `${Math.min(100, (ms / view.budget) * 100)}%` : "0%");
  const canEditTask = mode === "local" ? !local || local.attempts.length === 0 : !chain;
  const isRunner = Boolean(chain && wallet.address && chain.task.runner.toLowerCase() === wallet.address.toLowerCase());

  // dry run of the next write
  const dry: DryCall | null = useMemo(() => {
    const from = wallet.address ?? "0x0000000000000000000000000000000000000001";
    if (priceWei === null || !budgetOk) return null;
    if (mode === "chain" && chain) {
      const n = chain.task.attempts + (chain.task.inFlight ? 0 : 1);
      if (chain.task.inFlight)
        return { fn: "finishAttempt", args: [`taskId ${chain.id}`, `attempt ${n}`, "durationMs <measured>", "status <2|3|4>", "outputHash <keccak256 of the output file>"], data: encode("finishAttempt", [chain.id, n, 0n, 2, `0x${"00".repeat(32)}`]), check: { fn: "checkFinish", args: [chain.id, from, n, 2] }, from };
      return { fn: "startAttempt", args: [`taskId ${chain.id}`, `scriptHash ${sHash}`], data: encode("startAttempt", [chain.id, sHash]), check: { fn: "checkStart", args: [chain.id, from] }, from };
    }
    const label = `${example.title} ${example.versions[version].label}`.slice(0, 64);
    const r = runner || from;
    const hold = holdFor(BigInt(budgetMs), priceWei);
    return {
      fn: "openTask",
      args: [`runner ${r}`, `budgetMs ${budgetMs}`, `priceWeiPerSecond ${priceWei}`, `specHash ${sHash}`, `label "${label}"`, `value ${hold} wei (${formatWei(hold)})`],
      data: encode("openTask", [r, BigInt(budgetMs), priceWei, sHash, label]),
      value: hold,
      check: { fn: "checkOpen", args: [r, BigInt(budgetMs), priceWei, hold, BigInt(labelBytes(label))] },
      from,
    };
  }, [wallet.address, priceWei, budgetOk, mode, chain, sHash, example, version, runner, budgetMs]);

  // After the third browser attempt (or once the browser task has ended) the contract check is shown open and already asked.
  const askContract = mode === "local" && local !== null && (local.attempts.length >= 3 || taskState(local) !== "open");
  const shownOut = shown ? outs[shown] : null;
  const nextVersion = version + 1 < example.versions.length ? version + 1 : null;

  return (
    <div className="runner">
      {/* LEFT: the script */}
      <section className="card pad grid gap-5" aria-label="Script">
        <div className="tabs" role="tablist" aria-label="Example task">
          {EXAMPLES.map((e) => (
            <button key={e.id} type="button" role="tab" aria-selected={e.id === exampleId} className="tab" onClick={() => pick(e.id)} disabled={busy} data-testid={`example-${e.id}`}>
              {e.title}
            </button>
          ))}
        </div>
        <p className="muted m-0">{example.blurb}</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="label-sm mr-2">Script version</span>
          {example.versions.map((v, i) => (
            <button key={v.label} type="button" className="tab" aria-pressed={i === version} onClick={() => pickVersion(i)} disabled={busy} data-testid={`version-${v.label}`}>
              {v.label}
            </button>
          ))}
          {nextVersion !== null ? (
            <button type="button" className="nq-btn g ml-auto" onClick={() => pickVersion(nextVersion)} disabled={busy} data-testid="apply-fix">
              Apply the next fix ({example.versions[nextVersion].label})
            </button>
          ) : null}
        </div>
        <p className="m-0 text-[14px]">
          <span className="g mono text-[12.5px] uppercase">{example.versions[version].label}</span> · {example.versions[version].note}
        </p>
        <label className="grid gap-2">
          <span className="label-sm">Python (edit freely; every attempt runs exactly this text)</span>
          <textarea className="textarea" rows={18} value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} disabled={busy} data-testid="code" />
        </label>
        <p className="hash m-0" data-testid="script-hash">
          scriptHash = keccak256(script) = {sHash}
        </p>
      </section>

      {/* RIGHT: the budget */}
      <section className="grid gap-4" aria-label="Task budget">
        <div className="card pad grid gap-5">
          <div className="tabs" role="tablist" aria-label="Where attempts are recorded">
            <button type="button" role="tab" aria-selected={mode === "local"} className="tab" onClick={() => setMode("local")} disabled={busy} data-testid="mode-local">
              This browser only
            </button>
            <button type="button" role="tab" aria-selected={mode === "chain"} className="tab" onClick={() => setMode("chain")} disabled={busy} data-testid="mode-chain">
              Record on {CHAIN.name}
            </button>
          </div>
          <p className="m-0 text-[14px] muted">
            {mode === "local"
              ? "Attempts run for real here and draw on the budget below. Nothing is sent anywhere and nothing is recorded on chain; the bill exists only in this tab."
              : deployed
                ? "Each attempt is two transactions from your wallet: startAttempt reserves what is left, then finishAttempt records the measured time, status and output hash. Anyone can read the bill afterwards."
                : "NoctiqRetryBudget is not deployed yet, so nothing can be recorded on chain today. The dry run below shows the exact call that will be sent once it is."}
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2">
              <span className="label-sm">Task budget (seconds, all attempts)</span>
              <input className="input" inputMode="decimal" value={budgetText} onChange={(e) => setBudgetText(e.target.value)} disabled={!canEditTask || busy} data-testid="budget" />
            </label>
            <label className="grid gap-2">
              <span className="label-sm">Price (ETH per second, 0 = budget only)</span>
              <input className="input" inputMode="decimal" value={priceText} onChange={(e) => setPriceText(e.target.value)} disabled={!canEditTask || busy} data-testid="price" />
            </label>
          </div>
          {!budgetOk ? <p className="note warn m-0">Budget must be between 0.1 s and 7 days.</p> : null}
          {priceWei === null ? <p className="note warn m-0">Price must be a plain decimal number of ETH, up to 18 decimals.</p> : null}
          {mode === "chain" && !chain ? (
            <label className="grid gap-2">
              <span className="label-sm">Runner address (empty = your connected wallet)</span>
              <input className="input" placeholder={wallet.address ?? "0x…"} value={runnerText} onChange={(e) => setRunnerText(e.target.value)} disabled={busy} data-testid="runner" />
              <span className="text-[13px] faint">Only this address can start and report attempts. Name an agent&apos;s key here to let the CLI run for you.</span>
            </label>
          ) : null}

          {/* budget bar */}
          <div className="grid gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="label-sm">
                {mode === "chain" && chain ? `Task #${chain.id} · ` : ""}
                {view.state}
              </span>
              <span className="mono text-[13px]" data-testid="remaining">
                {formatMs(remaining)} left of {formatMs(view.budget)}
              </span>
            </div>
            <div className={`budget-bar ${hit ? "hit" : ""}`} data-testid="budget-bar">
              {view.segs.map((s) => (
                <span key={s.n} className={`seg ${s.cls}`} style={{ width: pct(s.ms) }} title={`Attempt ${s.n}: ${formatMs(s.ms)}`} />
              ))}
              {live ? <span className="seg live" style={{ width: pct(elapsed) }} /> : null}
            </div>
            <div className="legend">
              <span>
                <i style={{ background: "var(--warn)" }} />
                failed
              </span>
              <span>
                <i style={{ background: "var(--g)" }} />
                succeeded
              </span>
              <span>
                <i style={{ background: "var(--bad)" }} />
                stopped at the cap
              </span>
              {priceWei ? <span>cost so far {formatWei(view.cost)}</span> : null}
            </div>
          </div>

          {/* actions */}
          <div className="flex flex-wrap items-center gap-3">
            {mode === "local" ? (
              <>
                <button type="button" className="nq-btn g" disabled={busy || !budgetOk || !view.open || priceWei === null} onClick={runLocal} data-testid="run-local">
                  {local?.attempts.length ? `Run attempt ${local.attempts.length + 1}` : "Run attempt 1"}
                </button>
                {local ? (
                  <button type="button" className="nq-btn" disabled={busy} onClick={() => (setLocal(null), setShown(null), setStreamOut(""))} data-testid="new-local">
                    New task
                  </button>
                ) : null}
              </>
            ) : !deployed ? (
              <span className="chip warn">Ledger not deployed yet</span>
            ) : !wallet.address ? (
              <button type="button" className="nq-btn g" onClick={openWallet} data-testid="chain-connect">
                Connect a wallet to record
              </button>
            ) : !wallet.onChain ? (
              <button type="button" className="nq-btn g" onClick={wallet.switchNetwork}>
                Switch to {CHAIN.name}
              </button>
            ) : !chain ? (
              <button type="button" className="nq-btn g" disabled={busy || !budgetOk || priceWei === null} onClick={openOnChain} data-testid="open-task">
                Open the task on chain{priceWei ? ` (holds ${formatWei(holdFor(BigInt(budgetOk ? budgetMs : 0), priceWei))})` : ""}
              </button>
            ) : pending ? (
              <button type="button" className="nq-btn g" disabled={busy} onClick={retryReport} data-testid="retry-report">
                Send the report for attempt {pending.n} again
              </button>
            ) : !isRunner ? (
              <span className="chip warn">Only the runner {shortAddress(chain.task.runner)} can run attempts</span>
            ) : view.open && !chain.task.inFlight ? (
              <button type="button" className="nq-btn g" disabled={busy} onClick={runOnChain} data-testid="run-chain">
                Start and run attempt {chain.task.attempts + 1}
              </button>
            ) : chain.task.inFlight ? (
              <span className="chip warn">Attempt {chain.task.attempts} is running and has not been reported</span>
            ) : null}
            {mode === "chain" && chain ? (
              <>
                <Link className="nq-btn" href={`/tasks/${chain.id}`} data-testid="open-bill">
                  Open the bill
                </Link>
                <button type="button" className="nq-btn" disabled={busy} onClick={() => (setChain(null), setPending(null), window.history.replaceState(null, "", "/run"))}>
                  New task
                </button>
              </>
            ) : null}
          </div>
          {phase ? (
            <p className="note g m-0" role="status" data-testid="phase">
              {phase}
              {live ? ` · ${formatMs(elapsed)} of ${formatMs(live.allowance)} allowed` : ""}
            </p>
          ) : null}
          {slow ? <p className="note warn m-0">{SLOW_TEXT}</p> : null}
          {error ? (
            <p className="note bad m-0" role="alert" data-testid="run-error">
              {error}
            </p>
          ) : null}
        </div>

        {/* attempts */}
        <div className="card pad grid gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="h3 m-0">Attempts</h2>
            {mode === "chain" && chain ? (
              <a className="label-sm underline" href={`${CHAIN.explorer}/address/${CONTRACTS.ledger}?tab=logs`} target="_blank" rel="noreferrer">
                Ledger events
              </a>
            ) : (
              <span className="label-sm">{mode === "local" ? "this tab only" : "none on chain yet"}</span>
            )}
          </div>
          <div className="scroll-x">
            <table className="table" data-testid="attempts">
              <thead>
                <tr>
                  <th>#</th>
                  <th className="num">Allowed</th>
                  <th className="num">Used</th>
                  <th>Status</th>
                  <th className="num">Cost</th>
                  <th>Output</th>
                </tr>
              </thead>
              <tbody>
                {mode === "chain" && chain
                  ? chain.attempts.map((a, i) => {
                      const key = `${chain.id}:${i + 1}`;
                      const start = chain.txs[`start:${i + 1}`];
                      const fin = chain.txs[`finish:${i + 1}`];
                      return (
                        <tr key={key} className="fresh">
                          <td className="mono">{i + 1}</td>
                          <td className="num">{formatMs(a.allowanceMs)}</td>
                          <td className="num">{a.state === 1 ? "…" : formatMs(a.durationMs)}</td>
                          <td className={a.state === 2 ? "st-failed" : a.state === 3 ? "st-succeeded" : a.state === 1 ? "st-running" : "st-stopped"}>
                            {ATTEMPT_STATE[a.state]}
                            <span className="block text-[12px] faint">
                              {start ? (
                                <a className="underline" href={explorerTx(start)} target="_blank" rel="noreferrer">
                                  start tx
                                </a>
                              ) : null}
                              {fin ? (
                                <>
                                  {" · "}
                                  <a className="underline" href={explorerTx(fin)} target="_blank" rel="noreferrer">
                                    report tx
                                  </a>
                                </>
                              ) : null}
                            </span>
                          </td>
                          <td className="num">{formatWei(a.costWei)}</td>
                          <td>
                            {outs[key] ? (
                              <button type="button" className="underline" onClick={() => setShown(key)}>
                                show
                              </button>
                            ) : (
                              <span className="hash">{a.outputHash.slice(0, 10)}…</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  : (mode === "local" ? (local?.attempts ?? []) : []).map((a) => {
                      const key = `local:${a.n}`;
                      return (
                        <tr key={key} className="fresh">
                          <td className="mono">{a.n}</td>
                          <td className="num">{formatMs(a.allowanceMs)}</td>
                          <td className="num">{formatMs(a.durationMs)}</td>
                          <td className={STATUS_CLASS[a.status]}>
                            {a.status === "stopped" ? "Stopped at the cap" : a.status === "failed" ? "Failed" : "Succeeded"}
                            {a.error ? <span className="block max-w-[260px] truncate text-[12px] faint">{a.error}</span> : null}
                          </td>
                          <td className="num">{priceWei ? formatWei(costOf(BigInt(a.durationMs), priceWei)) : "0 ETH"}</td>
                          <td>
                            <button type="button" className="underline" onClick={() => setShown(key)}>
                              show
                            </button>
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
          {(mode === "local" ? !local?.attempts.length : !chain?.attempts.length) ? <p className="faint m-0 text-[14px]">No attempts yet. Press run: the first one gets the whole budget.</p> : null}
        </div>

        {/* output */}
        <div className="card pad grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="h3 m-0">Output</h2>
            {shownOut ? (
              <button type="button" className="nq-btn" onClick={() => download(`noctiq-output-${shown?.replace(":", "-")}.json`, shownOut.file)} data-testid="download-output">
                Download output file
              </button>
            ) : null}
          </div>
          <pre className="pre" style={{ maxHeight: 320 }} data-testid="output">
            {live || (busy && !shownOut) ? streamOut || "…" : shownOut ? (
              <>
                {shownOut.stdout}
                {shownOut.stderr ? <span className="err">{shownOut.stderr}</span> : null}
                {!shownOut.stdout && !shownOut.stderr ? "(no output)" : null}
              </>
            ) : (
              "Nothing has run yet."
            )}
          </pre>
          {shownOut ? (
            <p className="hash m-0" data-testid="output-hash">
              outputHash = keccak256(output file) = {shownOut.hash} · Pyodide {shownOut.version} · interpreter loaded in {formatMs(shownOut.loadMs)} (not counted)
            </p>
          ) : null}
        </div>

        <DryRun
          call={dry}
          deployed={deployed}
          ask={askContract && deployed}
          lead={askContract && deployed ? "Recording this task on chain starts with the openTask call below. Before any wallet is involved, the live contract has been asked whether it would accept it:" : undefined}
        />
      </section>
    </div>
  );
}
