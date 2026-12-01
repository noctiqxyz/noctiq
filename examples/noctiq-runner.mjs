#!/usr/bin/env node
// Noctiq runner CLI: lets an agent outside the browser use the same task budget on NoctiqRetryBudget (Robinhood Chain).
//
//   node examples/noctiq-runner.mjs bill     --task <id>                                   read-only, no key
//   node examples/noctiq-runner.mjs open     --budget <seconds> [--price <ETH per second>] [--runner <address>] [--label <text>] [--spec <file>]
//   node examples/noctiq-runner.mjs run      --task <id> --script <file.py> [--python python3]
//   node examples/noctiq-runner.mjs sign-run --task <id> --script <file.py> [--python python3]  runner signs, the NOCTIQ_RELAY_KEY wallet submits
//   node examples/noctiq-runner.mjs close    --task <id>
//   node examples/noctiq-runner.mjs withdraw
//
// Environment (set in your own shell; nothing is read from files):
//   NOCTIQ_LEDGER     the NoctiqRetryBudget address (or --ledger)
//   NOCTIQ_RPC_URL    JSON-RPC endpoint, default https://rpc.mainnet.chain.robinhood.com
//   NOCTIQ_KEY        0x-prefixed private key of the wallet that sends (manager for open/close, runner for run)
//   NOCTIQ_RELAY_KEY  sign-run only: the wallet that submits the runner's signed reports and pays the gas
//
// `run` starts an attempt (which reserves what is left of the budget), runs the script with that reserve as a hard timeout
// (the process is killed when it is used up), then reports the measured wall-clock milliseconds, the status and the hash of the
// output file. Time is measured from spawning the process to its exit, so Python's own start-up is included. The script runs on
// this machine with your user's permissions: it is NOT a sandbox. Output files are written to ./noctiq-output-<task>-<n>.json.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { createPublicClient, createWalletClient, decodeEventLog, defineChain, http, isAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { STATUS_CODE, holdFor, outputFile, outputHash, parseEth, scriptHash, statusOf, typedFinish, typedStart } from "./runner-lib.mjs";

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const die = (m) => {
  console.error(`error: ${m}`);
  process.exit(1);
};

const ABI = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts.NoctiqRetryBudget.abi;
const ledger = opt("ledger", process.env.NOCTIQ_LEDGER);
if (!ledger || !isAddress(ledger)) die("set NOCTIQ_LEDGER (or --ledger) to the NoctiqRetryBudget address");
const rpcUrl = process.env.NOCTIQ_RPC_URL || "https://rpc.mainnet.chain.robinhood.com";
const pub = createPublicClient({ transport: http(rpcUrl) });
const chainId = await pub.getChainId();
const chain = defineChain({ id: chainId, name: chainId === 4663 ? "Robinhood Chain" : `chain ${chainId}`, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } });
const keyed = (envName) => {
  const k = process.env[envName];
  if (!k || !/^0x[0-9a-fA-F]{64}$/.test(k)) die(`set ${envName} to a 0x-prefixed private key in your shell`);
  return privateKeyToAccount(k);
};
const view = (functionName, a = []) => pub.readContract({ address: ledger, abi: ABI, functionName, args: a });
const REASONS = ["no task", "task ended", "not the runner", "not the manager", "attempt running", "no budget left", "not the running attempt", "bad status", "zero runner", "budget out of range", "price too high", "wrong ETH value", "label too long", "too soon", "expired", "bad signature", "too many attempts", "nothing owed"];
const why = (bits) => REASONS.filter((_, i) => (BigInt(bits) >> BigInt(i)) & 1n).join(", ");

async function send(account, functionName, a, value = 0n) {
  const wallet = createWalletClient({ account, chain, transport: http(rpcUrl) });
  // explicit gas and EIP-1559 fees from our own estimate (+30 %), like the website
  const gas = await pub.estimateContractGas({ address: ledger, abi: ABI, functionName, args: a, account, value });
  const block = await pub.getBlock();
  const base = block.baseFeePerGas ?? (await pub.getGasPrice());
  const tip = 1_000_000n;
  const maxFee = (base * 2n > 50_000_000n ? base * 2n : 50_000_000n) + tip;
  const hash = await wallet.writeContract({ address: ledger, abi: ABI, functionName, args: a, value, gas: gas + (gas * 30n + 99n) / 100n, maxFeePerGas: maxFee, maxPriorityFeePerGas: tip });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") die(`${functionName} reverted in ${hash}`);
  const events = receipt.logs.flatMap((l) => {
    try {
      return l.address.toLowerCase() === ledger.toLowerCase() ? [decodeEventLog({ abi: ABI, data: l.data, topics: l.topics })] : [];
    } catch {
      return [];
    }
  });
  console.log(`${functionName}: ${hash} (block ${receipt.blockNumber}, gas ${receipt.gasUsed})`);
  return { hash, events };
}

function runScript(file, python, allowanceMs) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let killedAtCap = false;
    const t0 = performance.now();
    const child = spawn(python, [file], { stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => {
      killedAtCap = true;
      child.kill("SIGKILL");
    }, allowanceMs);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => {
      stderr += String(e.message);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const measured = Math.round(performance.now() - t0);
      resolve({ code, killedAtCap, durationMs: killedAtCap ? allowanceMs : Math.min(measured, allowanceMs), stdout, stderr });
    });
  });
}

async function runAttempt(signed) {
  const taskId = BigInt(opt("task", "0"));
  const file = opt("script");
  if (!file) die("--script <file.py> is required");
  const python = opt("python", "python3");
  const code = readFileSync(file, "utf8");
  const sh = scriptHash(code);
  const runner = keyed("NOCTIQ_KEY");
  const relay = signed ? keyed("NOCTIQ_RELAY_KEY") : runner;
  const bits = await view("checkStart", [taskId, runner.address]);
  if (bits !== 0n) die(`the ledger would refuse to start: ${why(bits)}`);
  const task = await view("getTask", [taskId]);
  const n = task.attempts + 1;
  let started;
  if (signed) {
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
    const sig = await runner.signTypedData(typedStart({ chainId, ledger, taskId, attempt: n, scriptHash: sh, deadline }));
    started = await send(relay, "startAttemptWithSig", [taskId, n, sh, deadline, sig]);
  } else started = await send(runner, "startAttempt", [taskId, sh]);
  const ev = started.events.find((e) => e.eventName === "AttemptStarted");
  const allowanceMs = Number(ev.args.allowanceMs);
  console.log(`attempt ${n}: allowance ${allowanceMs} ms; running ${python} ${file}`);
  const r = await runScript(file, python, allowanceMs);
  const status = statusOf(r);
  const out = outputFile({ status, stdout: r.stdout, stderr: r.stderr });
  const oh = outputHash(out);
  const outName = `noctiq-output-${taskId}-${n}.json`;
  writeFileSync(outName, out);
  console.log(`attempt ${n}: ${status} after ${r.durationMs} ms; output ${outName} ${oh}`);
  if (signed) {
    const sig = await runner.signTypedData(typedFinish({ chainId, ledger, taskId, attempt: n, durationMs: r.durationMs, status: STATUS_CODE[status], outputHash: oh }));
    await send(relay, "finishAttemptWithSig", [taskId, n, BigInt(r.durationMs), STATUS_CODE[status], oh, sig]);
  } else await send(runner, "finishAttempt", [taskId, n, BigInt(r.durationMs), STATUS_CODE[status], oh]);
  await bill(taskId);
}

async function bill(taskId) {
  const t = await view("getTask", [taskId]);
  if (t.state === 0) die(`no task ${taskId}`);
  const states = ["", "open", "succeeded", "budget used up", "closed"];
  const astates = ["", "running", "failed", "succeeded", "stopped at the cap", "abandoned"];
  console.log(`task ${taskId}: ${states[t.state]} · budget ${t.budgetMs} ms · used ${t.usedMs} ms · left ${t.state === 1 && !t.inFlight ? t.budgetMs - t.usedMs : 0n} ms · price ${t.priceWeiPerSecond} wei/s · held ${t.heldWei} wei`);
  const list = t.attempts ? await view("getAttempts", [taskId, 1, t.attempts]) : [];
  list.forEach((a, i) => console.log(`  #${i + 1} allowed ${a.allowanceMs} ms · billed ${a.durationMs} ms (reported ${a.reportedMs}) · ${astates[a.state]} · cost ${a.costWei} wei · output ${a.outputHash}`));
}

if (cmd === "bill") await bill(BigInt(opt("task", "0")));
else if (cmd === "open") {
  const manager = keyed("NOCTIQ_KEY");
  const budgetMs = BigInt(Math.round(Number(opt("budget", "0")) * 1000));
  const price = parseEth(opt("price", "0"));
  if (price === null) die("--price must be a plain decimal number of ETH per second");
  const runner = opt("runner", manager.address);
  const label = opt("label", "cli task");
  const spec = opt("spec") ? scriptHash(readFileSync(opt("spec"), "utf8")) : `0x${"00".repeat(32)}`;
  const value = holdFor(budgetMs, price);
  const bits = await view("checkOpen", [runner, budgetMs, price, value, BigInt(Buffer.byteLength(label))]);
  if (bits !== 0n) die(`the ledger would refuse: ${why(bits)}`);
  const { events } = await send(manager, "openTask", [runner, budgetMs, price, spec, label], value);
  const id = events.find((e) => e.eventName === "TaskOpened").args.taskId;
  console.log(`task ${id} opened · runner ${runner} · holds ${value} wei`);
} else if (cmd === "run") await runAttempt(false);
else if (cmd === "sign-run") await runAttempt(true);
else if (cmd === "close") {
  const m = keyed("NOCTIQ_KEY");
  const taskId = BigInt(opt("task", "0"));
  const bits = await view("checkClose", [taskId, m.address]);
  if (bits !== 0n) die(`the ledger would refuse: ${why(bits)}`);
  await send(m, "closeTask", [taskId]);
} else if (cmd === "withdraw") {
  const w = keyed("NOCTIQ_KEY");
  const owed = await view("owed", [w.address]);
  if (owed === 0n) die("nothing owed to this address");
  await send(w, "withdraw", []);
  console.log(`withdrew ${owed} wei`);
} else {
  console.log("usage: node examples/noctiq-runner.mjs <bill|open|run|sign-run|close|withdraw> [options] (see the top of this file)");
  process.exit(2);
}
