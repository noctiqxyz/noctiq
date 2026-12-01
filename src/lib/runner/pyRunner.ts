"use client";

import type { AttemptStatus } from "@/lib/ledger/hash";

/*
 * Runs one Python attempt in a fresh module Web Worker (public/runner/py-worker.mjs, Pyodide served by this site) and enforces
 * the hard stop: the worker is terminated the moment the attempt's allowance is used up. Interpreter start-up is NOT counted;
 * the clock starts when the script is handed to the ready interpreter and stops when it ends or is terminated. This is
 * wall-clock time in this browser tab, so it depends on this device.
 */
export type RunEvent = { type: "loading" } | { type: "ready"; loadMs: number; version: string } | { type: "started"; at: number } | { type: "out"; stream: "stdout" | "stderr"; text: string };

export type RunResult = {
  status: AttemptStatus;
  durationMs: number;
  stdout: string;
  stderr: string;
  error: string | null;
  loadMs: number;
  version: string;
  stoppedAtCap: boolean;
};

const LOAD_TIMEOUT_MS = 90_000;

/** Drops Pyodide's own frames from a traceback so the user's lines are what remains. */
export function cleanTraceback(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s+File "\/lib\/python[^"]*"/.test(l)) {
      // skip this frame and its source line(s)
      while (i + 1 < lines.length && /^\s{4,}/.test(lines[i + 1]) && !/^\s+File "/.test(lines[i + 1])) i++;
      continue;
    }
    out.push(l);
  }
  return out.join("\n");
}

export function runPython(code: string, allowanceMs: number, onEvent: (e: RunEvent) => void = () => {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker("/runner/py-worker.mjs", { type: "module" });
    } catch (e) {
      reject(new Error(`This browser could not start the Python worker: ${String((e as Error)?.message ?? e)}`));
      return;
    }
    let stdout = "";
    let stderr = "";
    let loadMs = 0;
    let version = "";
    let t0 = 0;
    let settled = false;
    let stopTimer: ReturnType<typeof setTimeout> | null = null;
    const loadTimer = setTimeout(() => finishError(new Error("Python did not load within 90 s, so nothing ran and nothing was counted.")), LOAD_TIMEOUT_MS);

    const end = () => {
      settled = true;
      clearTimeout(loadTimer);
      if (stopTimer) clearTimeout(stopTimer);
      worker.terminate();
    };
    const finishError = (e: Error) => {
      if (settled) return;
      end();
      reject(e);
    };
    const finish = (status: AttemptStatus, error: string | null, stoppedAtCap: boolean) => {
      if (settled) return;
      const measured = performance.now() - t0;
      end();
      resolve({
        status,
        durationMs: stoppedAtCap ? allowanceMs : Math.min(Math.round(measured), allowanceMs),
        stdout,
        stderr: cleanTraceback(stderr),
        error,
        loadMs,
        version,
        stoppedAtCap,
      });
    };

    onEvent({ type: "loading" });
    worker.onerror = (ev) => finishError(new Error(`The Python worker failed: ${ev.message || "unknown error"}`));
    worker.onmessage = (ev: MessageEvent) => {
      const m = ev.data as { type: string; loadMs?: number; version?: string; stream?: "stdout" | "stderr"; text?: string; status?: string; error?: string };
      if (m.type === "fatal") return finishError(new Error(`Python could not start: ${m.error ?? "unknown error"}`));
      if (m.type === "ready") {
        clearTimeout(loadTimer);
        loadMs = m.loadMs ?? 0;
        version = m.version ?? "";
        onEvent({ type: "ready", loadMs, version });
        if (allowanceMs <= 0) return finish("stopped", "No budget left", true);
        t0 = performance.now();
        // Hard stop: whatever the script is doing, the worker is terminated when the allowance is used up.
        stopTimer = setTimeout(() => finish("stopped", `Stopped at the cap (${allowanceMs} ms left in the task budget)`, true), allowanceMs);
        onEvent({ type: "started", at: t0 });
        worker.postMessage({ type: "run", code });
        return;
      }
      if (m.type === "out" && m.stream && typeof m.text === "string") {
        if (m.stream === "stdout") stdout += m.text;
        else stderr += m.text;
        onEvent({ type: "out", stream: m.stream, text: m.text });
        return;
      }
      if (m.type === "done") finish(m.status === "ok" ? "succeeded" : "failed", m.status === "ok" ? null : (m.error ?? "error"), false);
    };
  });
}
