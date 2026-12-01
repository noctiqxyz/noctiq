import type { ReactNode } from "react";
import { Reveal } from "@/components/site/Reveal";

/** The reference's section top row: hairline, kicker with an accent icon on the left, a short tag on the right. */
export function SecTop({ icon, kicker, right }: { icon: ReactNode; kicker: string; right?: ReactNode }) {
  return (
    <Reveal className="sec-top">
      <span className="k label">
        {icon}
        {kicker}
      </span>
      <span className="h label-sm">{right ?? "Robinhood Chain · 4663"}</span>
    </Reveal>
  );
}
