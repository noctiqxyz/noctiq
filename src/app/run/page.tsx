import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { RunConsole } from "@/components/run/RunConsole";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/run",
  title: "Run a Python task with one budget | Noctiq",
  description: "Run real Python in your browser. Every attempt draws on one task budget and stops at the cap; record each attempt on Robinhood Chain if you want a public bill.",
});

export default function RunPage() {
  return (
    <>
      <PageHead
        kicker="Runner · Python in this browser"
        title={["One budget.", "Every retry draws on it."]}
        lead="Pick an example or paste your own script, set the task's budget, and run. Each attempt gets only what is left; when it is used up, the run is stopped. Record the attempts on Robinhood Chain to get a bill anyone can read."
      />
      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap">
          <Suspense fallback={<p className="muted">Loading the runner…</p>}>
            <RunConsole />
          </Suspense>
        </div>
      </section>
    </>
  );
}
