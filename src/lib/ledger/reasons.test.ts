import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { REASONS, reasonsOf } from "./reasons";

test("reason bits match the contract source", () => {
  const sol = readFileSync(new URL("../../../contracts/src/NoctiqRetryBudget.sol", import.meta.url), "utf8");
  const found = [...sol.matchAll(/uint256 public constant (R_[A-Z_]+) = 1 << (\d+);/g)].map((m) => ({ name: m[1], bit: Number(m[2]) }));
  assert.equal(found.length, REASONS.length);
  for (const f of found) assert.deepEqual(REASONS.find((r) => r.name === f.name)?.bit, f.bit, f.name);
});

test("bits decode to plain words", () => {
  assert.deepEqual(reasonsOf((1n << 2n) | (1n << 4n)).map((r) => r.name), ["R_NOT_RUNNER", "R_IN_FLIGHT"]);
  assert.equal(reasonsOf(0n).length, 0);
});
