import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { expectedDomain, expectedRuntime, verifyDeployment } from "./verify-lib.mjs";

const A = (n) => `0x${n.toString(16).padStart(40, "0")}`;
const LEDGER = A(0x1d3);
const TX1 = `0x${"ab".repeat(32)}`;
const ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts;
const R = ART.NoctiqRetryBudget;
const W = (n) => `0x${n.toString(16).padStart(64, "0")}`;

function chain(over = {}) {
  const codes = { [LEDGER]: expectedRuntime(ART, LEDGER), ...over.codes };
  const txs = { [TX1]: { input: over.input ?? R.creation, to: over.to ?? null, created: over.created ?? LEDGER, status: over.status ?? "0x1" } };
  return async (method, params) => {
    if (method === "eth_chainId") return over.chainId ?? "0x1237";
    if (method === "eth_getCode") return codes[params[0]] ?? "0x";
    if (method === "eth_call") return params[0].data === "0xf698da25" ? (over.domain ?? expectedDomain(LEDGER)) : W(3);
    if (method === "eth_getTransactionByHash") return txs[params[0]] ? { input: txs[params[0]].input, to: txs[params[0]].to } : null;
    if (method === "eth_getTransactionReceipt") return txs[params[0]] ? { status: txs[params[0]].status, contractAddress: txs[params[0]].created } : null;
    throw new Error(method);
  };
}

test("a deployment of this build matches", async () => {
  const r = await verifyDeployment({ ledger: LEDGER, ledgerTx: TX1, rpc: chain(), ART });
  assert.equal(r.ok, true, r.lines.join("\n"));
});

test("immutables are filled with chain 4663 and the domain of that address", () => {
  const code = expectedRuntime(ART, LEDGER);
  assert.ok(code.includes(expectedDomain(LEDGER).slice(2)));
  assert.ok(code.includes((4663).toString(16).padStart(64, "0")));
  assert.notEqual(expectedRuntime(ART, A(0x1d4)), code);
});

test("wrong chain, wrong code, wrong creation input and missing tx all fail", async () => {
  assert.equal((await verifyDeployment({ ledger: LEDGER, ledgerTx: TX1, rpc: chain({ chainId: "0x1" }), ART })).ok, false);
  const other = expectedRuntime(ART, A(0x999));
  assert.equal((await verifyDeployment({ ledger: LEDGER, ledgerTx: TX1, rpc: chain({ codes: { [LEDGER]: other } }), ART })).ok, false);
  assert.equal((await verifyDeployment({ ledger: LEDGER, ledgerTx: TX1, rpc: chain({ input: R.creation + "00" }), ART })).ok, false);
  assert.equal((await verifyDeployment({ ledger: LEDGER, ledgerTx: TX1, rpc: chain({ created: A(7) }), ART })).ok, false);
  assert.equal((await verifyDeployment({ ledger: LEDGER, ledgerTx: TX1, rpc: chain({ status: "0x0" }), ART })).ok, false);
  assert.equal((await verifyDeployment({ ledger: LEDGER, ledgerTx: TX1, rpc: chain({ domain: W(1) }), ART })).ok, false);
  assert.equal((await verifyDeployment({ ledger: LEDGER, ledgerTx: undefined, rpc: chain(), ART })).ok, false);
  assert.equal((await verifyDeployment({ ledger: "nope", ledgerTx: TX1, rpc: chain(), ART })).ok, false);
});
