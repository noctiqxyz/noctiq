import type { Abi } from "viem";
import artifacts from "@/lib/contracts/artifacts.json";

/** ABI of NoctiqRetryBudget, from the same forge build that verify-deployment compares against. */
export const LEDGER_ABI = artifacts.contracts.NoctiqRetryBudget.abi as Abi;
