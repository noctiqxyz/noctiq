import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBook, type LedgerEvent } from "./book";

const ev = (name: LedgerEvent["name"], block: number, args: Record<string, unknown>, logIndex = 0) => ({ name, block, logIndex, tx: `0x${block.toString(16).padStart(64, "0")}`, args }) as LedgerEvent;
const M = "0x00000000000000000000000000000000000000aa";
const R = "0x00000000000000000000000000000000000000bb";

test("events become a bill: attempts, costs, final attempt and refund", () => {
  const events = [
    ev("TaskOpened", 10, { taskId: 1n, manager: M, runner: R, budgetMs: 60_000n, priceWeiPerSecond: 1000n, heldWei: 60_000n, specHash: "0x01", label: "csv" }),
    ev("AttemptStarted", 11, { taskId: 1n, attempt: 1, runner: R, allowanceMs: 60_000n, scriptHash: "0x02" }),
    ev("AttemptFinished", 12, { taskId: 1n, attempt: 1, state: 2, durationMs: 25_000n, reportedMs: 25_000n, costWei: 25_000n, outputHash: "0x03", remainingMs: 35_000n }),
    ev("AttemptStarted", 13, { taskId: 1n, attempt: 2, runner: R, allowanceMs: 35_000n, scriptHash: "0x04" }),
    ev("AttemptFinished", 14, { taskId: 1n, attempt: 2, state: 3, durationMs: 1_000n, reportedMs: 1_000n, costWei: 1_000n, outputHash: "0x05", remainingMs: 34_000n }, 0),
    ev("TaskEnded", 14, { taskId: 1n, state: 2, usedMs: 26_000n, finalAttempt: 2, refundWei: 34_000n }, 1),
    ev("Withdrawn", 15, { account: R, amount: 26_000n }),
  ];
  // order of arrival must not matter
  const { tasks, totals } = buildBook([...events].reverse());
  assert.equal(tasks.length, 1);
  const t = tasks[0];
  assert.equal(t.usedMs, "26000");
  assert.equal(t.paidWei, "26000");
  assert.equal(t.state, 2);
  assert.equal(t.finalAttempt, 2);
  assert.equal(t.refundWei, "34000");
  assert.equal(t.heldWei, "0");
  assert.equal(t.attempts[0].state, 2);
  assert.equal(t.attempts[0].finishTx, events[2].tx);
  assert.deepEqual(totals, { tasks: 1, attempts: 2, msRecorded: "26000", weiPaid: "26000", withdrawals: 1 });
});

test("a running attempt stays running and unknown tasks are ignored", () => {
  const { tasks } = buildBook([
    ev("TaskOpened", 1, { taskId: 2n, manager: M, runner: R, budgetMs: 5_000n, priceWeiPerSecond: 0n, heldWei: 0n, specHash: "0x", label: "" }),
    ev("AttemptStarted", 2, { taskId: 2n, attempt: 1, runner: R, allowanceMs: 5_000n, scriptHash: "0x" }),
    ev("AttemptStarted", 3, { taskId: 9n, attempt: 1, runner: R, allowanceMs: 5_000n, scriptHash: "0x" }),
  ]);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].attempts[0].state, 1);
  assert.equal(tasks[0].attempts[0].durationMs, null);
});
