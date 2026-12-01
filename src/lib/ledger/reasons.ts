/*
 * Reason bits of NoctiqRetryBudget (R_* constants in contracts/src/NoctiqRetryBudget.sol; reasons.test.ts reads the .sol and
 * fails when the two drift apart). The contract reverts with Rejected(bits) and offers check…() views that return the same bits,
 * so the site can say why before a wallet opens.
 */
export const REASONS = [
  { bit: 0, name: "R_NO_TASK", text: "No task with this number" },
  { bit: 1, name: "R_NOT_OPEN", text: "The task has ended" },
  { bit: 2, name: "R_NOT_RUNNER", text: "Only the task's named runner can report attempts" },
  { bit: 3, name: "R_NOT_MANAGER", text: "Only the task's manager can do this" },
  { bit: 4, name: "R_IN_FLIGHT", text: "An attempt is still running" },
  { bit: 5, name: "R_NO_BUDGET", text: "No budget left" },
  { bit: 6, name: "R_NOT_RUNNING", text: "That attempt is not the one running" },
  { bit: 7, name: "R_BAD_STATUS", text: "Status must be failed, succeeded or stopped" },
  { bit: 8, name: "R_ZERO_RUNNER", text: "A runner address is required" },
  { bit: 9, name: "R_BUDGET_RANGE", text: "Budget must be between 0.1 s and 7 days" },
  { bit: 10, name: "R_PRICE_HIGH", text: "Price above 1 ETH per second" },
  { bit: 11, name: "R_WRONG_VALUE", text: "The ETH sent must equal the amount to hold exactly" },
  { bit: 12, name: "R_LABEL_LONG", text: "Label longer than 64 bytes" },
  { bit: 13, name: "R_TOO_SOON", text: "The running attempt still has time to report" },
  { bit: 14, name: "R_EXPIRED", text: "The signed start has expired" },
  { bit: 15, name: "R_BAD_SIG", text: "The signature is not a valid runner signature" },
  { bit: 16, name: "R_TOO_MANY", text: "The task reached 1,000 attempts" },
  { bit: 17, name: "R_NOTHING_OWED", text: "Nothing to withdraw" },
] as const;

export type Reason = (typeof REASONS)[number];

export function reasonsOf(bits: bigint): Reason[] {
  return REASONS.filter((r) => (bits >> BigInt(r.bit)) & 1n);
}

export const bit = (name: Reason["name"]) => 1n << BigInt(REASONS.find((r) => r.name === name)!.bit);
