import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { TasksIndex } from "@/components/tasks/TasksIndex";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/tasks",
  title: "Bills: every task on the ledger | Noctiq",
  description: "Every task opened on NoctiqRetryBudget on Robinhood Chain, read from the contract's events: budget, time used, attempts, state and ETH paid.",
});

export default function TasksPage() {
  return (
    <>
      <PageHead kicker="Bills · read from the chain" title={["Every task,", "every attempt, in the open."]} lead="This list is rebuilt from NoctiqRetryBudget's events on Robinhood Chain. Open a task to see each attempt's reserve, time, cost, status and output hash, with the transaction of every step." />
      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap">
          <TasksIndex />
        </div>
      </section>
    </>
  );
}
