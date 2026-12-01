"use client";

import { useEffect, useState } from "react";
import { MarkGlyph } from "@/components/site/Mark";
import { storageKey } from "@/config/storage";

/*
 * M1 in MOTION.txt: four green corners, a traced edge, the mark and a typed line, then the cover lifts away (about 1.4 s).
 * Rendered only by JavaScript after hydration (never in the server HTML, so a page without JS is never covered), once per
 * browser session, only on the home page, and never with reduced motion or in a hidden tab.
 */
export function Preloader() {
  const [phase, setPhase] = useState<"off" | "on" | "lift">("off");
  useEffect(() => {
    try {
      if (window.location.pathname !== "/") return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.visibilityState === "hidden") return;
      if (sessionStorage.getItem(storageKey("intro"))) return;
      sessionStorage.setItem(storageKey("intro"), "1");
    } catch {
      return;
    }
    const s = setTimeout(() => setPhase("on"), 0);
    const a = setTimeout(() => setPhase("lift"), 1400);
    const b = setTimeout(() => setPhase("off"), 2050);
    return () => {
      clearTimeout(s);
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);
  if (phase === "off") return null;
  return (
    <div className={`preload ${phase === "lift" ? "lift" : ""}`} aria-hidden="true">
      <div className="box">
        <span className="pl">+</span>
        <span className="pl">+</span>
        <span className="pl">+</span>
        <span className="pl">+</span>
        <span className="edge" />
        <span className="mk">
          <MarkGlyph size={56} />
        </span>
        <span className="ln">CAP. TRACK. CHECK.</span>
      </div>
    </div>
  );
}
