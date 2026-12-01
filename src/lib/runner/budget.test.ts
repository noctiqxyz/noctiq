import { test } from "node:test";
import assert from "node:assert/strict";
import { costWei, record, remainingMs, taskState, type LocalTask } from "./budget";

const base = { scriptHash: "0x", outputHash: "0x", error: null, at: 0 };

test("the order's example: 60 s, attempts of 25 s and 20 s leave 15 s for the third", () => {
  let t: LocalTask = { budgetMs: 60_000, attempts: [] };
  t = record(t, { ...base, durationMs: 25_000, status: "failed" });
  t = record(t, { ...base, durationMs: 20_000, status: "failed" });
  assert.equal(remainingMs(t), 15_000);
  t = record(t, { ...base, durationMs: 15_000, status: "stopped" });
  assert.equal(t.attempts[2].allowanceMs, 15_000);
  assert.equal(taskState(t), "exhausted");
  assert.throws(() => record(t, { ...base, durationMs: 1, status: "failed" }));
});

test("a report above the allowance is capped and recorded as stopped", () => {
  let t: LocalTask = { budgetMs: 10_000, attempts: [] };
  t = record(t, { ...base, durationMs: 12_345, status: "succeeded" });
  assert.equal(t.attempts[0].durationMs, 10_000);
  assert.equal(t.attempts[0].status, "stopped");
  assert.equal(taskState(t), "exhausted");
});

test("success ends the task and failed costs stay counted", () => {
  let t: LocalTask = { budgetMs: 10_000, attempts: [] };
  t = record(t, { ...base, durationMs: 1_500, status: "failed" });
  t = record(t, { ...base, durationMs: 2_250, status: "succeeded" });
  assert.equal(taskState(t), "succeeded");
  assert.equal(costWei(t, 1_000_000n), 1_500_000n + 2_250_000n);
  assert.equal(costWei(t, 7n), (1_500n * 7n) / 1000n + (2_250n * 7n) / 1000n);
});
