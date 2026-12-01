/*
 * The shared budget of one task, as the browser keeps it while attempts run (pure, unit tested). The same rules hold on chain
 * (NoctiqRetryBudget): every attempt may use only what is left; a run that reaches the cap is stopped and counts the cap; the
 * task ends when an attempt succeeds or nothing is left.
 */
import type { AttemptStatus } from "@/lib/ledger/hash";

export type LocalAttempt = {
  n: number;
  allowanceMs: number;
  durationMs: number;
  status: AttemptStatus;
  scriptHash: string;
  outputHash: string;
  error: string | null;
  at: number;
};

export type LocalTask = { budgetMs: number; attempts: LocalAttempt[] };

export const usedMs = (t: LocalTask) => t.attempts.reduce((s, a) => s + a.durationMs, 0);
export const remainingMs = (t: LocalTask) => Math.max(0, t.budgetMs - usedMs(t));
export const succeeded = (t: LocalTask) => t.attempts.some((a) => a.status === "succeeded");

export function taskState(t: LocalTask): "open" | "succeeded" | "exhausted" {
  if (succeeded(t)) return "succeeded";
  return remainingMs(t) <= 0 ? "exhausted" : "open";
}

/** Adds a finished attempt the way the contract records it: duration capped at the allowance (a capped run is "stopped"). */
export function record(t: LocalTask, a: Omit<LocalAttempt, "n" | "allowanceMs">): LocalTask {
  if (taskState(t) !== "open") throw new Error("This task has ended.");
  const allowanceMs = remainingMs(t);
  const reported = Math.max(0, Math.round(a.durationMs));
  const capped = reported > allowanceMs;
  const durationMs = Math.min(reported, allowanceMs);
  const status: AttemptStatus = capped ? "stopped" : a.status;
  return { ...t, attempts: [...t.attempts, { ...a, n: t.attempts.length + 1, allowanceMs, durationMs, status }] };
}

/** Cost in wei of a task's attempts at a price in wei per second (each attempt rounded down, as on chain). */
export function costWei(t: LocalTask, priceWeiPerSecond: bigint): bigint {
  return t.attempts.reduce((s, a) => s + (BigInt(a.durationMs) * priceWeiPerSecond) / 1000n, 0n);
}
