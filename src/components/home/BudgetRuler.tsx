"use client";

import { useEffect, useState } from "react";

/*
 * The product's signature motion (M2): one 20-tick budget ruler spent by three attempts in a loop: attempt 1 (green) and
 * attempt 2 (amber) fail, attempt 3 runs into the cap (red). It illustrates the rule, it is not a reading of any task: the caption
 * says so. Static (all ticks shown) with reduced motion.
 */
const TICKS = 20;
const PLAN = [
  { n: 1, ticks: 8, cls: "a1" },
  { n: 2, ticks: 7, cls: "a2" },
  { n: 3, ticks: 5, cls: "cap" },
];

export function BudgetRuler() {
  const [t, setT] = useState(TICKS);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let n = 0;
    const id = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      n = (n + 1) % (TICKS + 6);
      setT(Math.min(n, TICKS));
    }, 260);
    return () => window.clearInterval(id);
  }, []);
  const cls: string[] = [];
  for (const p of PLAN) for (let i = 0; i < p.ticks; i++) cls.push(p.cls);
  let acc = 0;
  let attempt = 3;
  for (const p of PLAN) {
    acc += p.ticks;
    if (t <= acc) {
      attempt = p.n;
      break;
    }
  }
  return (
    <div className="hero-ruler" role="img" aria-label="Illustration: a 20 second budget shared by three attempts">
      <div className="ruler">
        <span>0 s</span>
        <span className="ticks">
          {Array.from({ length: TICKS }, (_, i) => (
            <i key={i} className={i < t ? cls[i] : ""} />
          ))}
          <span className="head" style={{ left: `${(t / TICKS) * 100}%` }} />
        </span>
        <span>20 s</span>
      </div>
      <div className="label-sm flex justify-between gap-3">
        <span>{t >= TICKS ? "Cap reached · stopped" : `Attempt ${attempt} · ${t} s used`}</span>
        <span>Illustration</span>
      </div>
    </div>
  );
}
