import Link from "next/link";
import { BRAND } from "@/config/brand";
import { EXAMPLES } from "@/lib/runner/examples";
import { FAQ } from "@/lib/faq";
import { faqLd, appLd, pageMeta, HOME_DESCRIPTION, HOME_TITLE } from "@/lib/seo";
import { JsonLd } from "@/components/JsonLd";
import { HeroField } from "@/components/home/HeroField";
import { BudgetRuler } from "@/components/home/BudgetRuler";
import { LiveStats } from "@/components/home/LiveStats";
import { EthUsd } from "@/components/home/ModePrice";
import { SecTop } from "@/components/site/SecTop";
import { Btn } from "@/components/site/Btn";
import { Lines, Reveal, Scrub } from "@/components/site/Reveal";
import { BlockChip } from "@/components/site/BlockChip";
import { CheckIcon, ClockIcon, CodeIcon, KeyIcon, ListIcon, PlusIcon, ReceiptIcon, ShieldIcon, UsersIcon, BoltIcon } from "@/components/site/Icons";
import { formatWei, holdFor } from "@/lib/ledger/math";

export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

const RUNS_ON = [
  ["Pyodide 314", "CPython in WebAssembly"],
  ["Web Worker", "terminated at the cap"],
  ["Robinhood Chain", "chain id 4663"],
  ["Solidity 0.8.28", "NoctiqRetryBudget"],
  ["EIP-712", "signed runner reports"],
  ["viem 2.57", "browser and CLI"],
  ["Foundry", "unit, fuzz, invariant, fork"],
  ["Chainlink ETH/USD", "USD next to ETH"],
  ["Next.js 16", "this site"],
  ["Node 18+", "the runner CLI"],
];

const STEPS = [
  {
    no: "01.",
    title: "Set the cap",
    text: "The manager opens a task with one budget in milliseconds, a price per second (0 means budget only) and the one runner allowed to report.",
    items: ["openTask(runner, budget, price, spec, label)", "ETH held = budget × price", "label up to 64 bytes", "budget 0.1 s to 7 days"],
  },
  {
    no: "02.",
    title: "Run an attempt",
    text: "startAttempt reserves everything that is left. The script runs; the moment that reserve is used up, the run is stopped.",
    items: ["one attempt at a time", "allowance = budget − used", "worker terminated at 0", "load time not counted"],
  },
  {
    no: "03.",
    title: "Retry from what is left",
    text: "A 60 s task whose first two tries used 25 s and 20 s gives the third try 15 s. Failed tries keep their cost on the bill.",
    items: ["no reset per session", "report above reserve = cut", "cut report ends the task", "success ends the task"],
  },
  {
    no: "04.",
    title: "Check the bill",
    text: "Every attempt's reserve, duration, cost, status, script hash and output hash is public, with the transaction of each step.",
    items: ["read by anyone", "output file re-hashable", "verify-deployment script", "events = the history"],
  },
];

export default function Home() {
  const price = 1_000_000_000_000n; // 0.000001 ETH per second
  const hold = holdFor(60_000n, price);
  return (
    <>
      <JsonLd data={[appLd, faqLd(FAQ)]} />
      {/* HERO */}
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-static" aria-hidden="true" />
        <HeroField />
        <div className="dots" aria-hidden="true" />
        <div className="wrap hero-inner">
          <div className="hero-top">
            <div>
              <h1 id="hero-title">{BRAND.slogan}</h1>
              <p className="tag m-0">{BRAND.tagline}</p>
              <div className="mt-8 flex flex-wrap items-center gap-6">
                <Link href="/run" className="ulink" data-testid="hero-run">
                  Run a Python task here ⌝
                </Link>
                <Link href="/tasks" className="ulink muted">
                  Read the bills
                </Link>
              </div>
            </div>
            <span aria-hidden="true" />
            <BudgetRuler />
          </div>
          <div className="hero-plus" aria-hidden="true">
            <span>+</span>
            <span>+</span>
            <span>+</span>
            <span>+</span>
          </div>
          <div className="hero-bottom">
            <span className="wordmark" aria-hidden="true">
              NOCTIQ
            </span>
            <ul className="hero-list label m-0 list-none p-0">
              <li>Python in your browser</li>
              <li>One budget per task</li>
              <li>Hard stop at the cap</li>
              <li>Bill on Robinhood Chain</li>
              <li>CLI for agents</li>
            </ul>
          </div>
        </div>
      </section>

      {/* RUNS ON (the reference's partner strips, filled with the parts this product really uses) */}
      <section className="sec" style={{ paddingBottom: 40 }}>
        <div className="wrap">
          <SecTop icon={<BoltIcon size={16} />} kicker="What it runs on" right="No partners, just parts" />
        </div>
        <div className="strips">
          <div className="strip" data-drift="right">
            {[...RUNS_ON, ...RUNS_ON].slice(0, 12).map(([b, s], i) => (
              <div className="tile" key={i}>
                <span>
                  <b>{b}</b>
                  <small>{s}</small>
                </span>
              </div>
            ))}
          </div>
          <div className="strip" data-drift="left" style={{ marginLeft: -120 }}>
            {[...RUNS_ON.slice(5), ...RUNS_ON, ...RUNS_ON.slice(0, 2)].map(([b, s], i) => (
              <div className="tile" key={i}>
                <span>
                  <b>{b}</b>
                  <small>{s}</small>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* THE PROBLEM (about) */}
      <section className="sec" style={{ paddingTop: 80 }}>
        <div className="wrap">
          <SecTop icon={<ClockIcon size={16} />} kicker="The problem" right="Per-session caps leak" />
          <Scrub text="An agent task can take three tries. If the limit sits on each session, every try can stay under it while the task as a whole runs past what you meant to spend. Noctiq puts one budget on the task, and every retry draws from what is left." />
          <div className="mt-14 grid gap-10 lg:grid-cols-[1fr_640px] lg:items-end">
            <Reveal>
              <Btn href="/run?example=csv" tone="dark" testid="about-run">
                Run the CSV example
              </Btn>
            </Reveal>
            <Reveal delay={120}>
              <LiveStats />
            </Reveal>
          </div>
        </div>
      </section>

      {/* MARQUEE */}
      <div className="band" aria-hidden="true">
        <div className="band-track">
          {[0, 1].map((k) => (
            <span key={k}>
              {["Cap", "Run", "Retry", "Record", "Check"].map((w) => (
                <span key={w} style={{ padding: 0, fontSize: "inherit" }}>
                  <em>+</em> {w}
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      {/* EXAMPLE TASKS (the reference's sticky project stack) */}
      <section className="sec black">
        <div className="wrap">
          <SecTop icon={<CodeIcon size={16} />} kicker="Example tasks" right="Real scripts, real runs" />
          <div className="mb-14 flex flex-wrap items-end justify-between gap-6">
            <Lines className="h2 max-w-[760px]" lines={["Three scripts that", "really run in your browser"]} />
            <Reveal>
              <Btn href="/run" tone="dark">
                Open the runner
              </Btn>
            </Reveal>
          </div>
          <div className="stack">
            {EXAMPLES.map((e) => (
              <article className="stack-card" key={e.id}>
                <div className="side">
                  <div className="flex items-center justify-between gap-4">
                    <span className="inline-flex items-center gap-2 text-[20px]">
                      <ListIcon size={18} /> {e.title}
                    </span>
                    <span className="label-sm">{e.versions.length} version{e.versions.length > 1 ? "s" : ""}</span>
                  </div>
                  <p className="mt-6">{e.blurb}</p>
                  <dl className="rows mt-6 grow">
                    <div className="kv">
                      <dt>Budget</dt>
                      <dd>{e.budgetSeconds} s for every attempt together</dd>
                    </div>
                    <div className="kv">
                      <dt>Versions</dt>
                      <dd>{e.versions.map((v) => `${v.label}: ${v.note}`).join(" ")}</dd>
                    </div>
                  </dl>
                  <Link className="ulink mt-6 self-start" href={`/run?example=${e.id}`}>
                    →| Open in the runner
                  </Link>
                </div>
                <div className="code" aria-label={`${e.title}, first lines of ${e.versions[0].label}`}>
                  <pre>{e.versions[0].code.split("\n").slice(0, 22).join("\n")}</pre>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* HOW ONE BUDGET WORKS (services) */}
      <section className="sec">
        <div className="wrap">
          <SecTop icon={<ReceiptIcon size={16} />} kicker="How one budget works" right="NoctiqRetryBudget" />
          <div className="mb-14 grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
            <Lines className="h2 max-w-[820px]" lines={["Every attempt of a task", "draws from one shared budget;", "open it on chain to keep the bill."]} />
            <Reveal>
              <Btn href="/method" tone="dark">
                Read the rules
              </Btn>
            </Reveal>
          </div>
          <div className="steps">
            {STEPS.map((s, i) => (
              <article className="step" key={s.no} data-slide="" style={{ "--from": i % 2 ? "120px" : "-120px" } as React.CSSProperties}>
                <span className="no">{s.no}</span>
                <div>
                  <h3 className="h3">{s.title}</h3>
                  <p className="muted mt-2 mb-0">{s.text}</p>
                </div>
                <ul>
                  {s.items.map((it) => (
                    <li key={it}>{it}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* TWO WAYS TO PRICE A TASK (pricing) */}
      <section className="sec panel-bg">
        <div className="wrap">
          <SecTop icon={<BoltIcon size={16} />} kicker="Two ways to price a task" right="Set by the manager" />
          <Lines className="h2 mx-auto mb-14 max-w-[720px] text-center" lines={["A budget with no money,", "or a budget that pays per second."]} />
          <div className="modes">
            <Reveal className="mode">
              <div>
                <ClockIcon size={20} />
                <h3 className="h3 mt-4">Budget only</h3>
                <p className="muted mt-2">Price 0. The ledger caps and records time; no ETH is held and nothing is paid.</p>
                <span className="big">0 ETH</span>
                <span className="label-sm">held for any budget</span>
                <div className="mt-8">
                  <Btn href="/run?price=0" tone="dark" size="sm">
                    Open a budget-only task
                  </Btn>
                </div>
              </div>
              <ul>
                {["One shared budget", "Hard stop at the cap", "Every attempt on the bill", "Output hash per attempt", "Only your gas"].map((x) => (
                  <li key={x}>
                    <CheckIcon size={14} /> {x}
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal className="mode" delay={120}>
              <div>
                <BoltIcon size={20} />
                <h3 className="h3 mt-4">Paid per second</h3>
                <p className="muted mt-2">Example: 60 s at 0.000001 ETH per second. The contract holds it; the runner earns per attempt; the rest comes back.</p>
                <span className="big">{formatWei(hold)}</span>
                <span className="label-sm block">
                  held for 60 s · <EthUsd wei={hold} />
                </span>
                <div className="mt-8">
                  <Btn href="/run?price=0.000001" size="sm">
                    Open a paid task
                  </Btn>
                </div>
              </div>
              <ul>
                {["Cost = ms × price ÷ 1000", "Hold rounds up, cost rounds down", "Runner withdraws earnings", "Manager withdraws the rest", "No fee, no admin"].map((x) => (
                  <li key={x}>
                    <CheckIcon size={14} /> {x}
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </div>
      </section>

      {/* WHO CAN DO WHAT (why-choose bento) */}
      <section className="sec">
        <div className="wrap">
          <SecTop icon={<UsersIcon size={16} />} kicker="Who can do what" right="Every power, listed" />
          <Lines className="h2 mb-14 max-w-[820px]" lines={["Three roles, and nothing", "anyone can switch off for you."]} />
          <div className="bento">
            <Reveal className="cell">
              <KeyIcon size={20} />
              <h3 className="h3 mt-4">Manager</h3>
              <ul>
                <li>opens the task, sets budget and price</li>
                <li>names or changes the runner (not mid-attempt)</li>
                <li>adds budget, never removes it</li>
                <li>closes the task; a running attempt first gets its allowance plus 1 hour</li>
              </ul>
            </Reveal>
            <Reveal className="cell" delay={100}>
              <BoltIcon size={20} />
              <h3 className="h3 mt-4">Runner</h3>
              <ul>
                <li>starts the next attempt, which reserves what is left</li>
                <li>reports duration, status and output hash</li>
                <li>may sign reports so anyone can submit them</li>
                <li>cannot change budget, price or payee</li>
              </ul>
            </Reveal>
            <Reveal className="cell g" delay={200}>
              <ShieldIcon size={20} />
              <h3 className="h3 mt-4">Nobody</h3>
              <p className="muted mt-2 mb-0">There is no owner, admin, fee, pause or upgrade in NoctiqRetryBudget. ETH leaves only through withdraw(), to the account it is owed to.</p>
            </Reveal>
            <Reveal className="cell wide" delay={100}>
              <ListIcon size={20} />
              <h3 className="h3 mt-4">Anyone</h3>
              <p className="muted mt-2">Reads every task and attempt, re-hashes an output file against the bill, and checks with npm run verify-deployment that the address runs this exact build.</p>
              <div className="ticker mt-4" aria-hidden="true">
                <div className="ticker-track">
                  {[0, 1].map((k) => (
                    <div key={k}>
                      {["getTask(id) → budget, used, state, runner", "getAttempts(id, 1, n) → each attempt", "remainingMs(id) → what is left", "checkStart(id, who) → reason bits", "costOf(ms, price) → wei", "holdFor(budget, price) → wei"].map((x) => (
                        <p key={x}>{x}</p>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>
            <Reveal className="cell" delay={200}>
              <PlusIcon size={20} />
              <h3 className="h3 mt-4">What is not claimed</h3>
              <p className="muted mt-2 mb-0">The chain does not watch code run. Durations are the runner&apos;s report, capped by the contract. In this browser the manager and the runner are usually the same wallet.</p>
            </Reveal>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="sec black">
        <div className="wrap">
          <SecTop icon={<ListIcon size={16} />} kicker="Quick answers" right={`${FAQ.length} questions`} />
          <div className="faq">
            <Lines className="h2" lines={["Before you run", "anything, read this"]} />
            <div>
              {FAQ.map((f, i) => (
                <details key={f.q} open={i === 0}>
                  <summary>
                    {f.q}
                    <PlusIcon size={16} />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="cta">
        <div className="wrap">
          <SecTop icon={<BoltIcon size={16} />} kicker="Start" right={<BlockChip />} />
          <div className="grid gap-10 lg:grid-cols-[1fr_auto] lg:items-end">
            <Lines className="h1 max-w-[860px]" lines={["Give the next task", "one budget."]} />
            <Reveal className="flex flex-wrap gap-3">
              <Btn href="/run" testid="cta-run">
                Run a task
              </Btn>
              <Btn href="/sdk" tone="ghost">
                Use the CLI
              </Btn>
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}
