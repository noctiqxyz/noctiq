import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { Reveal } from "@/components/site/Reveal";
import { CHAIN } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/sdk",
  title: "SDK and CLI for agents | Noctiq",
  description: "Use the same task budget from an agent outside the browser: a single-file Node CLI and a viem snippet for NoctiqRetryBudget on Robinhood Chain, with signed runner reports.",
});

const ADDR = ledgerLive() ? CONTRACTS.ledger : "<NoctiqRetryBudget address, not deployed yet>";

const CLI = `# Node 18+ and viem
curl -O https://noctiq.xyz/noctiq-runner.mjs && npm i viem

export NOCTIQ_LEDGER=${ADDR}
export NOCTIQ_KEY=<0x private key of the wallet that sends>   # your own shell only
# optional: export NOCTIQ_RPC_URL=https://rpc.mainnet.chain.robinhood.com

node noctiq-runner.mjs open --budget 60 --price 0 --label "nightly csv clean"   # manager
node noctiq-runner.mjs run  --task 1 --script clean.py                           # runner: start, run, report
node noctiq-runner.mjs bill --task 1                                             # anyone
node noctiq-runner.mjs close --task 1                                            # manager
node noctiq-runner.mjs withdraw                                                  # whoever is owed ETH`;

const SNIPPET = `import { createPublicClient, createWalletClient, http, keccak256, toBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const ledger = "${ADDR}";
const abi = (await (await fetch("https://noctiq.xyz/api/abi")).json()).abi;
const rpc = http("https://rpc.mainnet.chain.robinhood.com");
const chain = { id: ${CHAIN.id}, name: "${CHAIN.name}", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } } };
const pub = createPublicClient({ chain, transport: rpc });
const runner = createWalletClient({ account: privateKeyToAccount(process.env.RUNNER_KEY), chain, transport: rpc });

// 1. reserve what is left of task 1's budget
const script = "print(6 * 7)";
const { request } = await pub.simulateContract({ address: ledger, abi, functionName: "startAttempt", args: [1n, keccak256(toBytes(script))], account: runner.account });
const started = await pub.waitForTransactionReceipt({ hash: await runner.writeContract(request) });
const task = await pub.readContract({ address: ledger, abi, functionName: "getTask", args: [1n] });
const n = task.attempts;                                    // the attempt that just started
const { allowanceMs } = await pub.readContract({ address: ledger, abi, functionName: "getAttempt", args: [1n, n] });

// 2. run your agent step with allowanceMs as a hard timeout, measure it, hash the output file
const durationMs = 1234n;                                   // what you measured, capped by the contract anyway
const file = JSON.stringify({ v: 1, status: "succeeded", stdout: "42\\n", stderr: "" });

// 3. report: status 2 failed, 3 succeeded, 4 stopped at the cap
await runner.writeContract({ address: ledger, abi, functionName: "finishAttempt", args: [1n, n, durationMs, 3, keccak256(toBytes(file))] });`;

const TYPED = `// A runner key with no ETH signs; any wallet submits with startAttemptWithSig / finishAttemptWithSig.
domain  = { name: "NoctiqRetryBudget", version: "1", chainId: ${CHAIN.id}, verifyingContract: ledger }
Start   = [taskId uint256, attempt uint32, scriptHash bytes32, deadline uint64]
Finish  = [taskId uint256, attempt uint32, durationMs uint64, status uint8, outputHash bytes32]

const sig = await runnerAccount.signTypedData({ domain, types: { Finish }, primaryType: "Finish", message });
await relayer.writeContract({ address: ledger, abi, functionName: "finishAttemptWithSig", args: [taskId, attempt, durationMs, status, outputHash, sig] });
# CLI: NOCTIQ_KEY=<runner key> NOCTIQ_RELAY_KEY=<wallet that pays gas> node noctiq-runner.mjs sign-run --task 1 --script clean.py`;

export default function SdkPage() {
  return (
    <>
      <PageHead
        kicker="SDK · CLI · for agents outside the browser"
        title={["The same budget,", "from any agent."]}
        lead="An agent that runs on a server or a laptop uses the same ledger: start an attempt to reserve what is left, run with that as a hard timeout, report what happened. Everything below talks to NoctiqRetryBudget directly; nothing goes through this site."
      >
        <a className="nq-btn g" href="/noctiq-runner.mjs" download data-testid="cli-download">
          Download noctiq-runner.mjs
        </a>
        <a className="nq-btn" href="/api/abi">
          ABI (JSON)
        </a>
      </PageHead>
      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap grid gap-5">
          {!ledgerLive() ? (
            <p className="note warn m-0" data-testid="sdk-undeployed">
              NoctiqRetryBudget is not deployed yet. The commands and the snippet are final; they need the address, which appears here (and in /api/abi) once the contract is deployed.
            </p>
          ) : null}
          <Reveal className="card pad grid gap-3">
            <h2 className="h3 m-0">CLI</h2>
            <p className="muted m-0 text-[14px]">
              One file, needs Node 18+ and viem. It sends explicit gas and EIP-1559 fees from its own estimate and checks every call with the contract&apos;s check…() views first. The script runs as a python3 process on your machine and is killed at
              the allowance; it is not a sandbox. Keys are read from your shell environment only.
            </p>
            <pre className="pre" data-testid="sdk-cli">
              {CLI}
            </pre>
          </Reveal>
          <Reveal className="card pad grid gap-3">
            <h2 className="h3 m-0">viem snippet</h2>
            <pre className="pre">{SNIPPET}</pre>
          </Reveal>
          <Reveal className="card pad grid gap-3">
            <h2 className="h3 m-0">Signed reports (EIP-712)</h2>
            <p className="muted m-0 text-[14px]">The runner&apos;s signature is bound to the task, the attempt number and every reported field; a start signature also carries a deadline. Replays fail because the attempt has moved on.</p>
            <pre className="pre">{TYPED}</pre>
          </Reveal>
          <Reveal className="card pad grid gap-3">
            <h2 className="h3 m-0">Read-only endpoints</h2>
            <dl className="dl">
              <dt>/api/tasks</dt>
              <dd>every task from the ledger&apos;s events, newest first, with totals and the scanned block range</dd>
              <dt>/api/tasks?id=N</dt>
              <dd>one task with each attempt and the transaction of every step</dd>
              <dt>/api/abi</dt>
              <dd>contract name, chain id, address, ABI</dd>
              <dt>/api/proof</dt>
              <dd>chain id from the RPC, head block, ledger address and code, event counts, the private deploy commit (not a public commit id)</dd>
              <dt>/api/health</dt>
              <dd>short liveness answer</dd>
            </dl>
            <p className="faint m-0 text-[13px]">All endpoints are rate limited per network; agents should read the chain directly for anything frequent.</p>
          </Reveal>
        </div>
      </section>
    </>
  );
}
