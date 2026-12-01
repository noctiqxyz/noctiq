/* Shapes of NoctiqRetryBudget's views, as the site uses them (numbers as bigint where they can exceed 2^53). */
export type Task = {
  manager: string;
  budgetMs: bigint;
  usedMs: bigint;
  attempts: number;
  finalAttempt: number;
  state: number;
  inFlight: boolean;
  runner: string;
  openedAt: bigint;
  closedAt: bigint;
  priceWeiPerSecond: bigint;
  heldWei: bigint;
  specHash: string;
};

export type Attempt = {
  allowanceMs: bigint;
  durationMs: bigint;
  reportedMs: bigint;
  startedAt: bigint;
  finishedAt: bigint;
  state: number;
  costWei: bigint;
  scriptHash: string;
  outputHash: string;
};

export const TASK_STATE: Record<number, string> = { 0: "None", 1: "Open", 2: "Succeeded", 3: "Budget used up", 4: "Closed by manager" };
export const ATTEMPT_STATE: Record<number, string> = { 0: "None", 1: "Running", 2: "Failed", 3: "Succeeded", 4: "Stopped at the cap", 5: "Abandoned" };
