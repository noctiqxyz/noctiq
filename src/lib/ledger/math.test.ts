import { test } from "node:test";
import assert from "node:assert/strict";
import { capDuration, costOf, formatMs, formatWei, holdFor, parseEthPerSecond } from "./math";
import { outputFile, outputHash, scriptHash } from "./hash";

test("same rounding as NoctiqAttemptMath (forge test_HoldRoundsUp)", () => {
  assert.equal(holdFor(1n, 1n), 1n);
  assert.equal(holdFor(1000n, 7n), 7n);
  assert.equal(holdFor(1001n, 7n), 8n);
  assert.equal(holdFor(0n, 7n), 0n);
  assert.equal(costOf(1001n, 7n), 7n);
});

test("costs of any split never exceed the hold", () => {
  let seed = 12345;
  const rnd = (max: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % max);
  for (let i = 0; i < 2000; i++) {
    const budget = BigInt(1 + rnd(604_800_000));
    const price = BigInt(rnd(1_000_000_000)) * BigInt(1 + rnd(1_000_000));
    const split = BigInt(rnd(Number(budget) + 1));
    assert.ok(costOf(split, price) + costOf(budget - split, price) <= holdFor(budget, price));
  }
});

test("reports above the allowance are capped", () => {
  assert.deepEqual(capDuration(40_000n, 15_000n), { recorded: 15_000n, capped: true });
  assert.deepEqual(capDuration(15_000n, 15_000n), { recorded: 15_000n, capped: false });
});

test("formatting and parsing", () => {
  assert.equal(formatMs(250), "250 ms");
  assert.equal(formatMs(1234), "1.234 s");
  assert.equal(formatMs(25_000), "25 s");
  assert.equal(formatWei(0n), "0 ETH");
  assert.equal(formatWei(10n ** 18n), "1 ETH");
  assert.equal(formatWei(12_345_678_900_000n), "0.0000123456 ETH");
  assert.equal(parseEthPerSecond("0.00001"), 10_000_000_000_000n);
  assert.equal(parseEthPerSecond("0"), 0n);
  assert.equal(parseEthPerSecond("-1"), null);
  assert.equal(parseEthPerSecond("1e-5"), null);
});

test("hashes are keccak256 of the exact text", () => {
  assert.equal(scriptHash(""), "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
  const f = outputFile({ status: "failed", stdout: "a\n", stderr: "b" });
  assert.equal(f, '{"v":1,"status":"failed","stdout":"a\\n","stderr":"b"}');
  assert.equal(outputHash(f), scriptHash(f));
});
