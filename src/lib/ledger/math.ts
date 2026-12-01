/*
 * The contract's budget arithmetic, mirrored for the browser (math.test.ts checks it against the same cases as the forge tests).
 * Durations are milliseconds, prices are wei per second.
 */
export const MIN_BUDGET_MS = 100n;
export const MAX_BUDGET_MS = 604_800_000n;
export const MAX_PRICE_WEI_PER_SECOND = 10n ** 18n;
export const GRACE_SECONDS = 3600n;

/** Cost of an attempt, rounded down. */
export const costOf = (durationMs: bigint, priceWeiPerSecond: bigint) => (durationMs * priceWeiPerSecond) / 1000n;

/** ETH held for a budget, rounded up (so every rounded-down cost fits). */
export function holdFor(budgetMs: bigint, priceWeiPerSecond: bigint) {
  const p = budgetMs * priceWeiPerSecond;
  return p === 0n ? 0n : (p - 1n) / 1000n + 1n;
}

/** What gets recorded for a report: never above the allowance. */
export function capDuration(reportedMs: bigint, allowanceMs: bigint): { recorded: bigint; capped: boolean } {
  return reportedMs > allowanceMs ? { recorded: allowanceMs, capped: true } : { recorded: reportedMs, capped: false };
}

/** Seconds with up to 3 decimals ("12.345 s"). */
export function formatMs(ms: number | bigint): string {
  const n = typeof ms === "bigint" ? Number(ms) : ms;
  if (!Number.isFinite(n)) return "—";
  if (n < 1000) return `${Math.round(n)} ms`;
  return `${(n / 1000).toFixed(n < 10_000 ? 3 : 2).replace(/\.?0+$/, "")} s`;
}

/** Wei as ETH with up to 8 significant decimals, exact for 0. */
export function formatWei(wei: bigint): string {
  if (wei === 0n) return "0 ETH";
  const neg = wei < 0n;
  const v = neg ? -wei : wei;
  const whole = v / 10n ** 18n;
  const frac = (v % 10n ** 18n).toString().padStart(18, "0");
  const lead = whole > 0n ? 0 : frac.match(/^0*/)![0].length;
  const f = frac.slice(0, Math.min(18, lead + 6)).replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${f ? `.${f}` : ""} ETH`;
}

/** "0.00001" ETH per second -> wei per second; null when it is not a valid amount (up to 18 decimals). */
export function parseEthPerSecond(text: string): bigint | null {
  const t = text.trim();
  if (!/^\d{1,6}(\.\d{1,18})?$/.test(t)) return null;
  const [w, f = ""] = t.split(".");
  return BigInt(w) * 10n ** 18n + BigInt((f + "0".repeat(18)).slice(0, 18));
}
