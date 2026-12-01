import { keccak256, toBytes } from "viem";

/*
 * Hashes Noctiq records on chain. Both are keccak256 over UTF-8 bytes, so anyone can recompute them with any keccak tool:
 *   scriptHash = keccak256(the exact script text)
 *   outputHash = keccak256(the exact output file text), where the output file is canonical JSON with this key order:
 *                {"v":1,"status":"failed|succeeded|stopped","stdout":"…","stderr":"…"}
 * The site offers that file for download after each attempt, so a bill can be checked against what actually ran.
 */
export type AttemptStatus = "failed" | "succeeded" | "stopped";

export const scriptHash = (source: string) => keccak256(toBytes(source));

export function outputFile(o: { status: AttemptStatus; stdout: string; stderr: string }): string {
  return JSON.stringify({ v: 1, status: o.status, stdout: o.stdout, stderr: o.stderr });
}

export const outputHash = (file: string) => keccak256(toBytes(file));

/** Status code the contract stores: failed 2, succeeded 3, stopped 4. */
export const STATUS_CODE: Record<AttemptStatus, number> = { failed: 2, succeeded: 3, stopped: 4 };
