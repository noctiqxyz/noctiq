// Pure helpers shared by the Noctiq runner CLI (noctiq-runner.mjs) and its tests. Same formats as the website:
//   scriptHash = keccak256(script text), outputHash = keccak256(output file text),
//   output file = {"v":1,"status":"failed|succeeded|stopped","stdout":"…","stderr":"…"} (this key order, JSON.stringify).
import { keccak256, toBytes } from "viem";

export const STATUS_CODE = { failed: 2, succeeded: 3, stopped: 4 };

export const scriptHash = (text) => keccak256(toBytes(text));
export const outputFile = ({ status, stdout, stderr }) => JSON.stringify({ v: 1, status, stdout, stderr });
export const outputHash = (file) => keccak256(toBytes(file));

/** How a finished process maps to an attempt status: killed at the cap = stopped, exit 0 = succeeded, anything else = failed. */
export function statusOf({ code, killedAtCap }) {
  if (killedAtCap) return "stopped";
  return code === 0 ? "succeeded" : "failed";
}

/** EIP-712 typed data a runner key signs so that anyone can submit its reports (startAttemptWithSig / finishAttemptWithSig). */
export function typedStart({ chainId, ledger, taskId, attempt, scriptHash: sh, deadline }) {
  return {
    domain: { name: "NoctiqRetryBudget", version: "1", chainId, verifyingContract: ledger },
    types: { Start: [{ name: "taskId", type: "uint256" }, { name: "attempt", type: "uint32" }, { name: "scriptHash", type: "bytes32" }, { name: "deadline", type: "uint64" }] },
    primaryType: "Start",
    message: { taskId: BigInt(taskId), attempt: Number(attempt), scriptHash: sh, deadline: BigInt(deadline) },
  };
}

export function typedFinish({ chainId, ledger, taskId, attempt, durationMs, status, outputHash: oh }) {
  return {
    domain: { name: "NoctiqRetryBudget", version: "1", chainId, verifyingContract: ledger },
    types: { Finish: [{ name: "taskId", type: "uint256" }, { name: "attempt", type: "uint32" }, { name: "durationMs", type: "uint64" }, { name: "status", type: "uint8" }, { name: "outputHash", type: "bytes32" }] },
    primaryType: "Finish",
    message: { taskId: BigInt(taskId), attempt: Number(attempt), durationMs: BigInt(durationMs), status: Number(status), outputHash: oh },
  };
}

/** "0.000001" ETH per second -> wei per second (plain decimals, up to 18 places); null when invalid. */
export function parseEth(text) {
  const t = String(text).trim();
  if (!/^\d{1,6}(\.\d{1,18})?$/.test(t)) return null;
  const [w, f = ""] = t.split(".");
  return BigInt(w) * 10n ** 18n + BigInt((f + "0".repeat(18)).slice(0, 18));
}

export const holdFor = (budgetMs, price) => {
  const p = BigInt(budgetMs) * BigInt(price);
  return p === 0n ? 0n : (p - 1n) / 1000n + 1n;
};
