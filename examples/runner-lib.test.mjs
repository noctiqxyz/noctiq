import { test } from "node:test";
import assert from "node:assert/strict";
import { hashTypedData } from "viem";
import { holdFor, outputFile, outputHash, parseEth, scriptHash, statusOf, typedFinish, typedStart } from "./runner-lib.mjs";

test("same file format and hashes as the website", () => {
  const f = outputFile({ status: "failed", stdout: "a\n", stderr: "b" });
  assert.equal(f, '{"v":1,"status":"failed","stdout":"a\\n","stderr":"b"}');
  assert.equal(outputHash(f), scriptHash(f));
  assert.equal(scriptHash(""), "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
});

test("process outcome -> attempt status", () => {
  assert.equal(statusOf({ code: 0, killedAtCap: false }), "succeeded");
  assert.equal(statusOf({ code: 1, killedAtCap: false }), "failed");
  assert.equal(statusOf({ code: null, killedAtCap: true }), "stopped");
});

test("typed data hashes are stable and field-sensitive", () => {
  const base = { chainId: 4663, ledger: "0x00000000000000000000000000000000000000aa", taskId: 1, attempt: 2 };
  const s = hashTypedData(typedStart({ ...base, scriptHash: `0x${"11".repeat(32)}`, deadline: 100 }));
  const s2 = hashTypedData(typedStart({ ...base, scriptHash: `0x${"11".repeat(32)}`, deadline: 101 }));
  assert.notEqual(s, s2);
  const f = hashTypedData(typedFinish({ ...base, durationMs: 1500, status: 2, outputHash: `0x${"22".repeat(32)}` }));
  const f2 = hashTypedData(typedFinish({ ...base, chainId: 1, durationMs: 1500, status: 2, outputHash: `0x${"22".repeat(32)}` }));
  assert.notEqual(f, f2);
});

test("ETH parsing and hold match the contract's rounding", () => {
  assert.equal(parseEth("0.000001"), 1_000_000_000_000n);
  assert.equal(parseEth("1e-6"), null);
  assert.equal(holdFor(1001n, 7n), 8n);
  assert.equal(holdFor(0n, 7n), 0n);
});
