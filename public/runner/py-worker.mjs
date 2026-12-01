// Noctiq Python runner (module Web Worker). Loads Pyodide from this site (/pyodide/, copied from the pyodide npm package at
// install time), then runs ONE script and reports what it printed and how it ended. The page that owns this worker measures the
// wall-clock time and terminates the worker the moment the task's remaining budget is used up: that is the hard stop. A
// terminated worker is never reused; every attempt gets a fresh interpreter.
//
// Messages in:  { type: "run", code: string }
// Messages out: { type: "ready", loadMs, version } | { type: "start" } | { type: "out", stream: "stdout"|"stderr", text }
//               | { type: "done", status: "ok"|"error", error?: string, runMs } | { type: "fatal", error }
import { loadPyodide } from "/pyodide/pyodide.mjs";

const MAX_OUT = 200_000; // characters kept per stream; the rest is counted, not sent
let py = null;
const sent = { stdout: 0, stderr: 0 };

function emit(stream, text) {
  const left = MAX_OUT - sent[stream];
  if (left <= 0) return;
  const piece = text.length > left ? text.slice(0, left) : text;
  sent[stream] += piece.length;
  self.postMessage({ type: "out", stream, text: piece });
}

async function boot() {
  const t0 = performance.now();
  try {
    py = await loadPyodide({ indexURL: "/pyodide/", fullStdLib: false });
    py.setStdout({ batched: (s) => emit("stdout", s + "\n") });
    py.setStderr({ batched: (s) => emit("stderr", s + "\n") });
    self.postMessage({ type: "ready", loadMs: Math.round(performance.now() - t0), version: py.version });
  } catch (e) {
    self.postMessage({ type: "fatal", error: String(e && e.message ? e.message : e) });
  }
}

self.onmessage = async (ev) => {
  const msg = ev.data || {};
  if (msg.type !== "run" || !py) return;
  self.postMessage({ type: "start" });
  const t0 = performance.now();
  try {
    await py.runPythonAsync(String(msg.code ?? ""));
    self.postMessage({ type: "done", status: "ok", runMs: performance.now() - t0 });
  } catch (e) {
    const text = String(e && e.message ? e.message : e);
    emit("stderr", text.endsWith("\n") ? text : text + "\n");
    self.postMessage({ type: "done", status: "error", error: text.split("\n").filter(Boolean).slice(-1)[0] || "error", runMs: performance.now() - t0 });
  }
};

boot();
