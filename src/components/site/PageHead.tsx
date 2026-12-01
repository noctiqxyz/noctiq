import type { ReactNode } from "react";
import { Lines, Reveal } from "@/components/site/Reveal";

/** Head of an app page: kicker row, a large title whose lines rise in, a lead paragraph, optional chips. */
export function PageHead({ kicker, title, lead, children }: { kicker: string; title: string[]; lead?: ReactNode; children?: ReactNode }) {
  return (
    <header className="phead">
      <div className="wrap">
        <Reveal className="label g">{kicker}</Reveal>
        <Lines as="h1" className="h1 mt-6 max-w-[980px]" lines={title} />
        {lead ? (
          <Reveal className="lead mt-6 max-w-[760px]" delay={120}>
            {lead}
          </Reveal>
        ) : null}
        {children ? (
          <Reveal className="mt-7 flex flex-wrap items-center gap-3" delay={200}>
            {children}
          </Reveal>
        ) : null}
      </div>
    </header>
  );
}
