import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { ledgerView } from "@/lib/server/ledger";
import { fail, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/tasks            every task in NoctiqRetryBudget, newest first (from its events), with totals and the scanned range.
 * GET /api/tasks?id=<n>     one task with its attempts and the transaction of each step.
 * Read-only; numbers are strings (wei and milliseconds can exceed 2^53).
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "tasks", 40, 1200))) return tooMany();
  const idText = new URL(request.url).searchParams.get("id");
  if (idText !== null && !/^[1-9]\d{0,9}$/.test(idText)) return NextResponse.json({ error: "id must be a task number." }, { status: 400 });
  try {
    const v = await ledgerView();
    if (!v.deployed) return ok({ deployed: false, status: "NoctiqRetryBudget is not deployed yet" }, 10);
    if (idText !== null) {
      const task = v.tasks.find((t) => t.id === idText) ?? null;
      return ok({ deployed: true, address: v.address, task, scanned: v.scanned, readAt: v.readAt }, 5);
    }
    return ok({ deployed: true, address: v.address, totals: v.totals, tasks: v.tasks.slice(0, 200).map(({ changes, ...t }) => ({ ...t, changes: changes.length })), scanned: v.scanned, readAt: v.readAt }, 10);
  } catch (e) {
    return fail(e);
  }
}
