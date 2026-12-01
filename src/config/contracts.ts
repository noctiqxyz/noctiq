import { isAddress } from "@/config/brand";

/*
 * Noctiq's own contract on Robinhood Chain (chain 4663).
 *   ledger  NoctiqRetryBudget (+ internal library NoctiqAttemptMath, inlined): one compute budget per task shared by every
 *           attempt. The manager opens a task (budget in ms, price in wei per second, may be 0, one named runner); the runner
 *           starts an attempt (reserves what is left) and finishes it (duration capped at that reserve, status, output hash);
 *           ETH held for a priced task moves to the runner per attempt and the rest back to the manager, both by withdraw().
 *           No owner, no admin, no fee, no upgrade.
 * NOT DEPLOYED YET: the owner deploys it from the local /deploy page, then pastes the address, block and tx here.
 * Python runs in the browser without it; recording attempts and reading bills need it.
 */
const DEPLOYED = {
  ledger: "",
  /** Block of the deployment transaction (log scans start here). */
  block: 0,
  /** Creation transaction. */
  tx: "",
};

/**
 * Local tests only: NEXT_PUBLIC_NOCTIQ_TEST_CONTRACTS='{"ledger":"0x…","block":1}' at build time points a second build at a
 * contract on an anvil chain. Never set it on Vercel.
 */
function testOverride(): typeof DEPLOYED | null {
  const raw = process.env.NEXT_PUBLIC_NOCTIQ_TEST_CONTRACTS;
  if (!raw) return null;
  try {
    const v = { ...DEPLOYED, ...(JSON.parse(raw) as Partial<typeof DEPLOYED>) };
    return isAddress(v.ledger) ? v : null;
  } catch {
    return null;
  }
}

export const CONTRACTS = testOverride() ?? DEPLOYED;
export const ledgerLive = () => isAddress(CONTRACTS.ledger);
export const CONTRACT_NAME = "NoctiqRetryBudget" as const;
