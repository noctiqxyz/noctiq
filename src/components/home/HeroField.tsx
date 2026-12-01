"use client";

import { useEffect, useRef } from "react";

/*
 * M2 in MOTION.txt: the hero's moving background, drawn here instead of the reference's video. Soft green light drifts behind a
 * dot grid. 30 fps cap; pauses when the hero is off screen or the tab is hidden; a single still frame with reduced motion.
 */
export function HeroField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const blobs = [
      { x: 0.62, y: 0.36, r: 0.46, ax: 0.07, ay: 0.05, s: 0.00011, c: "204,255,0", a: 0.3 },
      { x: 0.32, y: 0.72, r: 0.34, ax: 0.09, ay: 0.06, s: 0.00008, c: "130,190,0", a: 0.22 },
      { x: 0.82, y: 0.78, r: 0.28, ax: 0.05, ay: 0.08, s: 0.00014, c: "230,255,120", a: 0.14 },
    ];
    const draw = (t: number) => {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      for (const b of blobs) {
        const x = (b.x + Math.sin(t * b.s * 6.28) * b.ax) * w;
        const y = (b.y + Math.cos(t * b.s * 5.1) * b.ay) * h;
        const r = b.r * Math.max(w, h);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${b.c},${b.a})`);
        g.addColorStop(1, `rgba(${b.c},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.globalCompositeOperation = "source-over";
    };
    draw(0);
    if (reduced) return;
    let raf = 0;
    let last = 0;
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(c);
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.visibilityState === "hidden" || t - last < 33) return;
      last = t;
      draw(t);
    };
    raf = requestAnimationFrame(loop);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" />;
}
