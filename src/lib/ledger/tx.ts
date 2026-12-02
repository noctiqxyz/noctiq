"use client";

import { decodeEventLog, encodeFunctionData, toBytes } from "viem";
import { LEDGER_ABI } from "@/lib/abi";
import { CONTRACTS } from "@/config/contracts";
import { read, waitForReceipt, type ReceiptLog } from "@/lib/client";
import type { Attempt, Task } from "@/lib/ledger/types";

/* Calldata builders, reads and receipt parsing for NoctiqRetryBudget, shared by the runner page, the bill page and the dry runs. */

export const encode = (fn: string, args: readonly unknown[]) => encodeFunctionData({ abi: LEDGER_ABI, functionName: fn, args } as never) as `0x${string}`;

export const labelBytes = (label: string) => toBytes(label).length;

export async function readTask(id: bigint): Promise<Task> {
  return read<Task>({ to: CONTRACTS.ledger, abi: LEDGER_ABI, fn: "getTask", args: [id] });
}

export async function readAttempts(id: bigint, count: number): Promise<Attempt[]> {
  if (count <= 0) return [];
  return read<Attempt[]>({ to: CONTRACTS.ledger, abi: LEDGER_ABI, fn: "getAttempts", args: [id, 1, count] });
}

export async function readBits(fn: "checkOpen" | "checkStart" | "checkFinish" | "checkClose" | "checkManage", args: readonly unknown[], block?: string): Promise<bigint> {
  return read<bigint>({ to: CONTRACTS.ledger, abi: LEDGER_ABI, fn, args }, block);
}

export async function readOwed(who: string): Promise<bigint> {
  return read<bigint>({ to: CONTRACTS.ledger, abi: LEDGER_ABI, fn: "owed", args: [who] });
}

/** Decodes the ledger's own logs from a receipt. */
export function ledgerEvents(logs: ReceiptLog[]) {
  const out: { eventName: string; args: Record<string, unknown> }[] = [];
  for (const l of logs) {
    if (l.address.toLowerCase() !== CONTRACTS.ledger.toLowerCase()) continue;
    try {
      const d = decodeEventLog({ abi: LEDGER_ABI, data: l.data as `0x${string}`, topics: l.topics as [`0x${string}`, ...`0x${string}`[]] });
      out.push({ eventName: String(d.eventName), args: d.args as unknown as Record<string, unknown> });
    } catch {
      // not one of ours
    }
  }
  return out;
}

/**
 * Sends one write through the connected wallet and waits for its receipt. `onSlow` fires once if 60 s pass without a hash or a
 * receipt (some wallets never broadcast after a failed simulation of their own).
 */
export async function sendAndWait(send: (tx: { to: string; data: string; value?: bigint }) => Promise<string>, tx: { data: string; value?: bigint }, onSlow: () => void) {
  const slow = setTimeout(onSlow, 60_000);
  try {
    const hash = await send({ to: CONTRACTS.ledger, ...tx });
    const receipt = await waitForReceipt(hash, 180_000);
    if (!receipt.ok) throw new Error(`The transaction ${hash.slice(0, 10)}… was included but reverted.`);
    return { hash, receipt, events: ledgerEvents(receipt.logs) };
  } finally {
    clearTimeout(slow);
  }
}

export const SLOW_TEXT =
  "No receipt after 60 s. The wallet may not have broadcast the transaction: open its activity list. If it shows nothing, set the wallet's Robinhood Chain RPC to https://rpc.mainnet.chain.robinhood.com and try again.";
