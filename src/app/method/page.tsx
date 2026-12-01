import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { Reveal } from "@/components/site/Reveal";
import { CHAIN } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";
import { REASONS } from "@/lib/ledger/reasons";

export const metadata: Metadata = pageMeta({
  path: "/method",
  title: "Rules, roles and limits | Noctiq",
  description: "How one task budget is shared by every attempt, who may do what on NoctiqRetryBudget, every enforced limit, how time is measured and what is not claimed.",
});

const LIMITS = [
  ["Budget per task", "0.1 s to 7 days (100 to 604,800,000 ms); the manager may add more, never take it back"],
  ["Price", "0 to 1 ETH per second, fixed when the task opens"],
  ["ETH held", "holdFor = budget × price ÷ 1000, rounded up; exactly this value must be sent"],
  ["Cost of an attempt", "billed ms × price ÷ 1000, rounded down (so the costs always fit in what was held)"],
  ["Attempts", "one at a time, up to 1,000 per task"],
  ["Allowance of an attempt", "everything left when it starts; a report above it is cut to it and ends the task"],
  ["Grace before a manager may close over a running attempt", "the attempt's allowance (rounded up to seconds) + 1 hour"],
  ["Label", "up to 64 bytes, kept in the TaskOpened event only"],
  ["Signed reports", "EIP-712, domain NoctiqRetryBudget / 1 / chain id / contract; EOA keys, low-s only; a start signature carries a deadline"],
];

export default function MethodPage() {
  return (
    <>
      <PageHead kicker="Rules" title={["How one budget is shared,", "and who can touch it."]} lead="Everything on this page is enforced by NoctiqRetryBudget or by the runner code on this site. Where something is a measurement and not a proof, it says so." />
      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap grid gap-5">
          <Reveal className="card pad grid gap-3">
            <h2 className="h3 m-0">The rule in one example</h2>
            <p className="muted m-0">
              A task has a 60 s budget. Attempt 1 starts with an allowance of 60 s and fails after 25 s. Attempt 2 starts with 35 s and fails after 20 s. Attempt 3 starts with 15 s. If it is still running at 15 s it is stopped and the task
              ends with its whole budget used; if it succeeds earlier, the task ends there and what was held for the unused seconds goes back to the manager. Per-session caps would have allowed 60 + 60 + 60 s.
            </p>
            <p className="faint m-0 text-[13px]">This is the arithmetic of the rule; forge test test_SharedBudget_60s_25_20_then15 runs exactly these numbers against the contract.</p>
          </Reveal>

          <Reveal className="card pad grid gap-4">
            <h2 className="h3 m-0">How time is measured</h2>
            <ul className="muted m-0 grid list-disc gap-2 pl-5">
              <li>
                In this browser: Pyodide (CPython compiled to WebAssembly, served by this site) runs in a Web Worker. The clock starts when the script is handed to the loaded interpreter and stops when it ends; loading the interpreter is not
                counted. A timer equal to the allowance terminates the worker: that is the hard stop. It is wall-clock time on your device.
              </li>
              <li>With the CLI: the script runs as a python3 process on the agent&apos;s machine, killed at the allowance. Time runs from spawning the process to its exit, so Python&apos;s start-up is included. That machine is not a sandbox.</li>
              <li>On chain: the contract cannot observe either. It records what the named runner reports, cuts anything above the allowance, and keeps the order and the totals. A runner you do not trust can over-report up to the allowance; the cap is the most it can ever bill.</li>
            </ul>
          </Reveal>

          <Reveal className="card pad grid gap-4">
            <h2 className="h3 m-0">Roles and every power they have</h2>
            <div className="scroll-x">
              <table className="table">
                <thead>
                  <tr>
                    <th>Who</th>
                    <th>Can</th>
                    <th>Cannot</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Manager (opens the task)</td>
                    <td>set budget, price and runner at opening; change the runner or add budget while nothing runs; close the task (over a running attempt only after allowance + 1 h); withdraw refunds</td>
                    <td>lower the budget or price, take back what a finished attempt cost, report attempts (unless it named itself runner)</td>
                  </tr>
                  <tr>
                    <td>Runner (named by the manager)</td>
                    <td>start the next attempt, report its duration, status and output hash, sign those reports for anyone to submit, withdraw earnings</td>
                    <td>bill more than the allowance, report twice, change budget, price or runner, touch held ETH</td>
                  </tr>
                  <tr>
                    <td>Anyone</td>
                    <td>read every task, attempt and balance; submit a runner&apos;s signed report; re-hash an output file</td>
                    <td>anything else</td>
                  </tr>
                  <tr>
                    <td>Owner / admin</td>
                    <td>does not exist: no owner, admin, fee, pause or upgrade</td>
                    <td>—</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Reveal>

          <Reveal className="card pad grid gap-4">
            <h2 className="h3 m-0">Limits the contract enforces</h2>
            <dl className="dl">
              {LIMITS.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </Reveal>

          <Reveal className="card pad grid gap-4">
            <h2 className="h3 m-0">Refusal reasons</h2>
            <p className="muted m-0 text-[14px]">Every refusal is Rejected(bits). The check…() views return the same bits before anything is signed; the site shows them in plain words.</p>
            <div className="scroll-x">
              <table className="table">
                <thead>
                  <tr>
                    <th className="num">Bit</th>
                    <th>Name</th>
                    <th>Meaning</th>
                  </tr>
                </thead>
                <tbody>
                  {REASONS.map((r) => (
                    <tr key={r.name}>
                      <td className="num">{r.bit}</td>
                      <td className="mono text-[12.5px]">{r.name}</td>
                      <td>{r.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>

          <Reveal className="card pad grid gap-3">
            <h2 className="h3 m-0">Money</h2>
            <p className="muted m-0">
              Native ETH only, and only when the price is above 0. Held ETH sits in the contract per task. A finished attempt moves its cost to the runner&apos;s balance; when the task ends (success, budget used up, or closed) the rest moves to
              the manager&apos;s balance. Balances leave only through withdraw(), to the account they belong to, guarded against re-entry. A balance that cannot be received (a contract that refuses ETH) stays claimable. Plain ETH transfers to
              the contract are refused.
            </p>
          </Reveal>

          <Reveal className="card pad grid gap-3">
            <h2 className="h3 m-0">The contract</h2>
            <p className="m-0">
              NoctiqRetryBudget on {CHAIN.name}:{" "}
              {ledgerLive() ? (
                <a className="mono underline" href={`${CHAIN.explorer}/address/${CONTRACTS.ledger}?tab=contract`} target="_blank" rel="noreferrer">
                  {CONTRACTS.ledger}
                </a>
              ) : (
                <span className="chip warn">not deployed yet</span>
              )}
              . Check that an address runs this exact build with <span className="mono">npm run verify-deployment</span>. Machine-readable: <a className="underline" href="/api/proof">/api/proof</a>, <a className="underline" href="/api/abi">/api/abi</a>. Agents: <Link className="underline" href="/sdk">SDK and CLI</Link>.
            </p>
          </Reveal>
        </div>
      </section>
    </>
  );
}
