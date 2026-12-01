import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/site/PageHead";
import { TaskReport } from "@/components/tasks/TaskReport";
import { pageMeta } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return pageMeta({ path: `/tasks/${id}`, title: `Task #${id}: the bill | Noctiq`, description: `Budget, attempts, time, cost, status and output hashes of task #${id} on NoctiqRetryBudget, read from Robinhood Chain.` });
}

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,9}$/.test(id)) notFound();
  return (
    <>
      <PageHead kicker={`Bill · task #${id}`} title={[`Task #${id}`]} lead="Read from the contract now: what was allowed, what each attempt reported and was billed, what is left, and the transaction of every step." />
      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap">
          <TaskReport id={id} />
        </div>
      </section>
    </>
  );
}
