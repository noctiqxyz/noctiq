import Link from "next/link";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { CaBox } from "@/components/site/CaCopy";
import { Mark } from "@/components/site/Mark";
import { BlockChip } from "@/components/site/BlockChip";

const COLS = [
  { h: "Product", links: [{ href: "/run", t: "Run a task" }, { href: "/tasks", t: "Bills on chain" }, { href: "/sdk", t: "SDK and CLI" }, { href: "/method", t: "Rules and limits" }] },
  { h: "Proof", links: [{ href: "/api/proof", t: "/api/proof" }, { href: "/api/health", t: "/api/health" }, { href: "/api/tasks", t: "/api/tasks" }, { href: "/llms.txt", t: "llms.txt" }] },
  { h: "Token", links: [{ href: "/token", t: BRAND.symbol }] },
];

export function SiteFooter() {
  return (
    <footer className="ftr">
      <div className="wrap">
        <div className="ftr-grid">
          <div className="grid content-start gap-5">
            <Mark size={34} />
            <p className="muted m-0 max-w-[420px] text-[18px] leading-[26px]">
              {BRAND.slogan} {BRAND.tagline}
            </p>
            <div className="max-w-[460px]">
              <CaBox testid="ca-footer" />
            </div>
            <BlockChip />
          </div>
          {COLS.map((c) => (
            <div key={c.h}>
              <h3>{c.h}</h3>
              <ul>
                {c.links.map((l) => (
                  <li key={l.href}>{l.href.startsWith("/api") || l.href.endsWith(".txt") ? <a href={l.href}>{l.t}</a> : <Link href={l.href}>{l.t}</Link>}</li>
                ))}
                {c.h === "Proof" ? (
                  <li>
                    {ledgerLive() ? (
                      <a href={`${CHAIN.explorer}/address/${CONTRACTS.ledger}?tab=logs`} target="_blank" rel="noreferrer">
                        Ledger events
                      </a>
                    ) : (
                      <span className="faint">Ledger: not deployed yet</span>
                    )}
                  </li>
                ) : null}
                {c.h === "Token" && BRAND.hasX ? (
                  <li>
                    <a href={BRAND.x} target="_blank" rel="noreferrer">
                      X {BRAND.xHandle}
                    </a>
                  </li>
                ) : null}
                {c.h === "Token" && hasGithub ? (
                  <li>
                    <a href={BRAND.github} target="_blank" rel="noreferrer">
                      Source code
                    </a>
                  </li>
                ) : null}
              </ul>
            </div>
          ))}
        </div>
        <div className="ftr-base">
          <span>
            © 2026 {BRAND.name} · {CHAIN.name} ({CHAIN.id}) · gas ETH · Not affiliated with Robinhood.
          </span>
          <span>Durations are measured by the runner and capped by the contract. Not financial advice.</span>
        </div>
      </div>
    </footer>
  );
}
