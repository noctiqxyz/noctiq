/*
 * Builds the public book of tasks from NoctiqRetryBudget's events (pure, unit tested). Events are the record of who did what
 * and in which transaction; the contract's views (getTask/getAttempts) are read separately for the live remaining budget.
 */
export type LedgerEvent =
  | { name: "TaskOpened"; block: number; tx: string; logIndex: number; args: { taskId: bigint; manager: string; runner: string; budgetMs: bigint; priceWeiPerSecond: bigint; heldWei: bigint; specHash: string; label: string } }
  | { name: "RunnerChanged"; block: number; tx: string; logIndex: number; args: { taskId: bigint; previousRunner: string; newRunner: string } }
  | { name: "BudgetAdded"; block: number; tx: string; logIndex: number; args: { taskId: bigint; addedMs: bigint; budgetMs: bigint; addedWei: bigint } }
  | { name: "AttemptStarted"; block: number; tx: string; logIndex: number; args: { taskId: bigint; attempt: number; runner: string; allowanceMs: bigint; scriptHash: string } }
  | { name: "AttemptFinished"; block: number; tx: string; logIndex: number; args: { taskId: bigint; attempt: number; state: number; durationMs: bigint; reportedMs: bigint; costWei: bigint; outputHash: string; remainingMs: bigint } }
  | { name: "TaskEnded"; block: number; tx: string; logIndex: number; args: { taskId: bigint; state: number; usedMs: bigint; finalAttempt: number; refundWei: bigint } }
  | { name: "Withdrawn"; block: number; tx: string; logIndex: number; args: { account: string; amount: bigint } };

export type BookAttempt = {
  n: number;
  allowanceMs: string;
  durationMs: string | null;
  reportedMs: string | null;
  costWei: string | null;
  state: number; // 1 running until a finish event arrives
  scriptHash: string;
  outputHash: string | null;
  runner: string;
  startTx: string;
  startBlock: number;
  finishTx: string | null;
  finishBlock: number | null;
};

export type BookTask = {
  id: string;
  label: string;
  manager: string;
  runner: string;
  budgetMs: string;
  priceWeiPerSecond: string;
  heldWei: string;
  specHash: string;
  openTx: string;
  openBlock: number;
  usedMs: string;
  paidWei: string;
  state: number; // 1 open, 2 succeeded, 3 exhausted, 4 closed
  finalAttempt: number;
  refundWei: string;
  endTx: string | null;
  attempts: BookAttempt[];
  changes: { kind: "runner" | "budget"; tx: string; block: number; detail: string }[];
};

export type BookTotals = { tasks: number; attempts: number; msRecorded: string; weiPaid: string; withdrawals: number };

export function buildBook(events: LedgerEvent[]): { tasks: BookTask[]; totals: BookTotals } {
  const sorted = [...events].sort((a, b) => a.block - b.block || a.logIndex - b.logIndex);
  const tasks = new Map<string, BookTask>();
  let withdrawals = 0;
  for (const e of sorted) {
    if (e.name === "Withdrawn") {
      withdrawals++;
      continue;
    }
    const id = e.args.taskId.toString();
    if (e.name === "TaskOpened") {
      tasks.set(id, {
        id,
        label: e.args.label,
        manager: e.args.manager,
        runner: e.args.runner,
        budgetMs: e.args.budgetMs.toString(),
        priceWeiPerSecond: e.args.priceWeiPerSecond.toString(),
        heldWei: e.args.heldWei.toString(),
        specHash: e.args.specHash,
        openTx: e.tx,
        openBlock: e.block,
        usedMs: "0",
        paidWei: "0",
        state: 1,
        finalAttempt: 0,
        refundWei: "0",
        endTx: null,
        attempts: [],
        changes: [],
      });
      continue;
    }
    const t = tasks.get(id);
    if (!t) continue; // opened before the scanned range
    if (e.name === "RunnerChanged") {
      t.runner = e.args.newRunner;
      t.changes.push({ kind: "runner", tx: e.tx, block: e.block, detail: `${e.args.previousRunner} -> ${e.args.newRunner}` });
    } else if (e.name === "BudgetAdded") {
      t.budgetMs = e.args.budgetMs.toString();
      t.heldWei = (BigInt(t.heldWei) + e.args.addedWei).toString();
      t.changes.push({ kind: "budget", tx: e.tx, block: e.block, detail: `+${e.args.addedMs} ms` });
    } else if (e.name === "AttemptStarted") {
      t.attempts.push({
        n: e.args.attempt,
        allowanceMs: e.args.allowanceMs.toString(),
        durationMs: null,
        reportedMs: null,
        costWei: null,
        state: 1,
        scriptHash: e.args.scriptHash,
        outputHash: null,
        runner: e.args.runner,
        startTx: e.tx,
        startBlock: e.block,
        finishTx: null,
        finishBlock: null,
      });
    } else if (e.name === "AttemptFinished") {
      const a = t.attempts.find((x) => x.n === e.args.attempt);
      if (!a) continue;
      a.state = e.args.state;
      a.durationMs = e.args.durationMs.toString();
      a.reportedMs = e.args.reportedMs.toString();
      a.costWei = e.args.costWei.toString();
      a.outputHash = e.args.outputHash;
      a.finishTx = e.tx;
      a.finishBlock = e.block;
      t.usedMs = (BigInt(t.usedMs) + e.args.durationMs).toString();
      t.paidWei = (BigInt(t.paidWei) + e.args.costWei).toString();
      t.heldWei = (BigInt(t.heldWei) - e.args.costWei).toString();
    } else if (e.name === "TaskEnded") {
      t.state = e.args.state;
      t.finalAttempt = e.args.finalAttempt;
      t.refundWei = e.args.refundWei.toString();
      t.heldWei = "0";
      t.endTx = e.tx;
    }
  }
  const list = [...tasks.values()].sort((a, b) => Number(BigInt(b.id) - BigInt(a.id)));
  const totals: BookTotals = {
    tasks: list.length,
    attempts: list.reduce((n, t) => n + t.attempts.length, 0),
    msRecorded: list.reduce((n, t) => n + BigInt(t.usedMs), 0n).toString(),
    weiPaid: list.reduce((n, t) => n + BigInt(t.paidWei), 0n).toString(),
    withdrawals,
  };
  return { tasks: list, totals };
}
