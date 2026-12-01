"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/*
 * Site-wide scroll motion (referensi/recon-ui/MOTION.txt), own code, no animation library:
 *   [data-reveal]  rises 50 px and fades in once in view (.in); --delay staggers siblings          (M4, M11, M12)
 *   [data-lines]   each .ln line rotates 5 deg -> 0 and rises, 80 ms apart                          (M5)
 *   [data-slide]   slides in from --from (left or right) once in view                               (M10)
 *   .scrub .l      letters light up one by one as the paragraph travels through the view (scrubbed) (M6)
 *   [data-drift]   a strip moves sideways with the scroll position (direction from the attribute)   (M7)
 *   .stack-card    the card underneath scales to 0.92 as the next one covers it                      (M9)
 * Hidden start states apply only under html.motion (set before paint by MOTION_BOOT, removed again if this never runs).
 * With prefers-reduced-motion nothing moves. A hidden tab shows everything at once.
 */

const SEL = "[data-reveal],[data-lines],[data-slide]";

export function Motion() {
  const path = usePathname();

  useEffect(() => {
    (window as unknown as { __nqMotion?: boolean }).__nqMotion = true;
    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const showAll = () => {
      document.querySelectorAll<HTMLElement>(SEL).forEach((el) => el.classList.add("in"));
      document.querySelectorAll<HTMLElement>(".scrub .l").forEach((w) => w.classList.add("on"));
    };
    if (reduced) {
      root.classList.remove("motion");
      showAll();
      return;
    }
    if (document.visibilityState !== "hidden") root.classList.add("motion");

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          io.unobserve(e.target);
          e.target.classList.add("in");
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    const watched = new WeakSet<Element>();
    const observe = (scope: ParentNode) => {
      scope.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (watched.has(el)) return;
        watched.add(el);
        el.querySelectorAll<HTMLElement>(".ln").forEach((c, i) => c.style.setProperty("--i", String(i)));
        io.observe(el);
      });
    };
    observe(document);
    const mo = new MutationObserver((list) => {
      for (const m of list) m.addedNodes.forEach((n) => n instanceof HTMLElement && observe(n.parentNode ?? n));
    });
    mo.observe(document.body, { childList: true, subtree: true });

    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const vh = window.innerHeight || 800;
        for (const s of document.querySelectorAll<HTMLElement>(".scrub")) {
          const r = s.getBoundingClientRect();
          if (r.bottom < -100 || r.top > vh + 100) continue;
          const k = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (vh * 0.6)));
          const letters = s.querySelectorAll<HTMLElement>(".l");
          const lit = Math.round(k * letters.length);
          letters.forEach((w, i) => w.classList.toggle("on", i < lit));
        }
        for (const d of document.querySelectorAll<HTMLElement>("[data-drift]")) {
          const r = d.getBoundingClientRect();
          if (r.bottom < 0 || r.top > vh) continue;
          const k = (vh - r.top) / (vh + r.height);
          const dir = d.dataset.drift === "right" ? 1 : -1;
          d.style.transform = `translateX(${(dir * (k - 0.5) * 320).toFixed(1)}px)`;
        }
        const cards = [...document.querySelectorAll<HTMLElement>(".stack-card")];
        cards.forEach((c, i) => {
          const next = cards[i + 1];
          if (!next || window.innerWidth <= 900) {
            c.style.transform = "";
            return;
          }
          const a = c.getBoundingClientRect();
          const b = next.getBoundingClientRect();
          const k = Math.min(1, Math.max(0, 1 - (b.top - a.top) / Math.max(1, a.height)));
          c.style.transform = `scale(${(1 - 0.08 * k).toFixed(4)})`;
        });
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    onScroll();

    // A hidden tab may never deliver intersection callbacks: show everything when the page is hidden.
    const onHide = () => {
      if (document.visibilityState === "hidden") showAll();
    };
    document.addEventListener("visibilitychange", onHide);
    onHide();
    return () => {
      io.disconnect();
      mo.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [path]);

  return null;
}
