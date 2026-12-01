// Checks behind `npm run verify-deployment` (pure: the caller passes the RPC function, so the rules are unit tested).
//
// How it decides that an address runs this repository's NoctiqRetryBudget:
//   - The contract has no constructor arguments. Its runtime code must equal this build's runtime byte for byte everywhere except
//     the two immutables, and those must hold exactly what this build writes there at deployment: the chain id (4663) and the
//     EIP-712 domain separator for that chain and that address.
//   - The creation transaction's input must equal this build's creation code byte for byte.
//   - The contract must answer taskCount() and domainSeparator() (it behaves, not only looks right).
import { encodeAbiParameters, keccak256, toHex } from "viem";

export const NAME = "NoctiqRetryBudget";
export const CHAIN_ID = 4663;
const SEL_TASK_COUNT = "0xb6cb58a5"; // taskCount()
const SEL_DOMAIN = "0xf698da25"; // domainSeparator()

const isAddr = (a) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
const isTx = (h) => typeof h === "string" && /^0x[0-9a-fA-F]{64}$/.test(h);
const isHex = (h) => typeof h === "string" && /^0x[0-9a-fA-F]*$/.test(h);
const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();

/** EIP-712 domain separator this build computes for `address` on `chainId`. */
export function expectedDomain(address, chainId = CHAIN_ID) {
  const h = (s) => keccak256(toHex(s));
  return keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }, { type: "address" }],
      [h("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"), h(NAME), h("1"), BigInt(chainId), address],
    ),
  ).toLowerCase();
}

/** The runtime this build produces at `address` on `chainId` (immutables filled in). */
export function expectedRuntime(ART, address, chainId = CHAIN_ID) {
  const art = ART[NAME];
  let code = art.runtime.toLowerCase().slice(2);
  const values = { _cachedChainId: BigInt(chainId).toString(16).padStart(64, "0"), _cachedDomain: expectedDomain(address, chainId).slice(2) };
  for (const r of art.immutables) {
    const v = values[r.name];
    if (!v || r.length !== 32) throw new Error(`unexpected immutable ${r.name}`);
    code = code.slice(0, r.start * 2) + v + code.slice((r.start + r.length) * 2);
  }
  return `0x${code}`;
}

/** input: { ledger, ledgerTx, rpc, ART }. Returns { ok, lines }. */
export async function verifyDeployment({ ledger, ledgerTx, rpc, ART }) {
  const lines = [];
  let failed = false;
  const ok = (m) => lines.push(`OK   ${m}`);
  const fail = (m) => {
    failed = true;
    lines.push(`FAIL ${m}`);
  };
  const done = () => ({ ok: !failed, lines });

  let chainId = CHAIN_ID;
  try {
    const id = await rpc("eth_chainId", []);
    chainId = Number(BigInt(id));
    if (chainId !== CHAIN_ID) {
      fail(`chain id ${id}, expected ${CHAIN_ID}`);
      return done();
    }
    ok(`chain id ${CHAIN_ID} (Robinhood Chain)`);
  } catch (e) {
    fail(`chain id unreadable: ${e.message}`);
    return done();
  }
  if (!isAddr(ledger)) {
    fail("give --ledger <address>");
    return done();
  }
  try {
    const c = await rpc("eth_getCode", [ledger, "latest"]);
    if (!isHex(c) || c.length <= 2) throw new Error(`no code at ${ledger}`);
    if (String(c).toLowerCase() === expectedRuntime(ART, ledger, chainId)) ok(`${NAME} at ${ledger}: runtime matches this build byte for byte (immutables = chain ${chainId} + its EIP-712 domain)`);
    else fail(`${NAME} at ${ledger}: runtime differs from this build`);
  } catch (e) {
    fail(`${NAME}: ${e.message}`);
  }
  try {
    const [n, d] = await Promise.all([rpc("eth_call", [{ to: ledger, data: SEL_TASK_COUNT }, "latest"]), rpc("eth_call", [{ to: ledger, data: SEL_DOMAIN }, "latest"])]);
    if (isHex(n) && n.length === 66 && same(d, expectedDomain(ledger, chainId))) ok(`taskCount() = ${BigInt(n)}, domainSeparator() as expected`);
    else fail("taskCount() / domainSeparator() did not answer as expected");
  } catch (e) {
    fail(`views unreadable: ${e.message}`);
  }
  if (!isTx(ledgerTx)) {
    fail(`${NAME}: no valid creation tx given; runtime alone is not a full match`);
    return done();
  }
  try {
    const [t, rc] = await Promise.all([rpc("eth_getTransactionByHash", [ledgerTx]), rpc("eth_getTransactionReceipt", [ledgerTx])]);
    const want = ART[NAME].creation.toLowerCase();
    if (!t || !rc) fail(`${NAME}: creation tx ${ledgerTx} not found`);
    else if (rc.status !== "0x1") fail(`${NAME}: creation tx failed`);
    else if (!same(rc.contractAddress, ledger)) fail(`${NAME}: tx created ${rc.contractAddress}, not ${ledger}`);
    else if (t.to) fail(`${NAME}: tx has a recipient, not a deployment`);
    else if (String(t.input).toLowerCase() === want) ok(`${NAME}: creation input is exactly this build's creation code (no constructor arguments)`);
    else fail(`${NAME}: creation input differs from this build`);
  } catch (e) {
    fail(`${NAME}: creation tx unreadable: ${e.message}`);
  }
  return done();
}
