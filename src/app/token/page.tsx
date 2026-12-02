import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { CaBox } from "@/components/site/CaCopy";
import { Reveal } from "@/components/site/Reveal";
import { BRAND, CHAIN, LAUNCHPAD, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol} | ${BRAND.name}`,
  description: `${BRAND.symbol} is the ${BRAND.name} token on ${CHAIN.name}. Running tasks and recording attempts work without it; token features are a Concept.`,
});

export default function TokenPage() {
  const chart = chartUrl(BRAND.ca);
  return (
    <>
      <PageHead kicker="Token" title={[`${BRAND.symbol},`, "the project token."]} lead={`Token name ${BRAND.tokenName}, ticker ${BRAND.symbol}, on ${CHAIN.name} (gas ETH). Launchpad: ${TOKEN.isLive ? LAUNCHPAD.name : "TBA"}.`} />
      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap grid max-w-[980px] gap-5">
          <Reveal className="card pad grid gap-4">
            <div className="flex items-center gap-4">
              <img src="/brand/mark-tile.webp?v=740b6d8d" alt={`${BRAND.symbol} token logo`} width={56} height={56} className="rounded-[4px]" data-testid="token-logo" />
              <div>
                <p className="m-0 text-[20px]">{BRAND.tokenName}</p>
                <p className="label-sm m-0">{BRAND.symbol}</p>
              </div>
            </div>
            <p className="label-sm m-0">Contract address</p>
            <CaBox testid="token-ca" />
            <p className="muted m-0 text-[14px]">
              {TOKEN.isLive ? "This is the only address of the token. Anything else using the name is not it." : "Not published yet. Until it is, any address claiming to be the token is not it."} {BRAND.name} never sends direct messages first.
            </p>
            <div className="flex flex-wrap gap-3">
              <a className="nq-btn g" href={buyUrl()} target="_blank" rel="noreferrer">
                {TOKEN.isLive ? "Open on the launchpad" : "At launch"}
              </a>
              {chart ? (
                <a className="nq-btn" href={chart} target="_blank" rel="noreferrer">
                  Chart on DEXTools
                </a>
              ) : null}
            </div>
          </Reveal>
          <Reveal className="card pad" delay={120}>
            <p className="m-0 flex items-center gap-3">
              <span className="h3">Token features</span> <span className="chip warn">Concept</span>
            </p>
            <ul className="muted mt-4 grid list-disc gap-2 pl-5">
              <li>Buy compute credits with {BRAND.symbol}: a task&apos;s budget paid in the token instead of ETH per second.</li>
            </ul>
            <p className="muted mt-4 mb-0 text-[14px]">
              Not built. It comes only after the metering and the cap have proven themselves in use. Today a task is priced in ETH per second or at 0 (budget only), and running Python, recording attempts and reading bills work without{" "}
              {BRAND.symbol}. {BRAND.symbol} is the project's token; nothing here is a promise of price, returns or any payout, and nothing here is advice.
            </p>
          </Reveal>
        </div>
      </section>
    </>
  );
}
