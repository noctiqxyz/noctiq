"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NAV } from "@/config/nav";
import { MarkGlyph } from "@/components/site/Mark";
import { CaBox } from "@/components/site/CaCopy";
import { NavWallet } from "@/components/wallet/WalletButton";
import { ArrowUpRight } from "@/components/site/Icons";

/*
 * The reference's header: a centred floating bar (logo, a mono line, a menu button) and, on wide screens, two chips on the right
 * (the connect button and the contract address). The menu opens under the bar. Below 1100 px the chips move into the bar/menu.
 */
export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const current = NAV.find((n) => path === n.href || path.startsWith(`${n.href}/`));

  // Close the menu when the route changes (derived during render, not in an effect).
  const [menuPath, setMenuPath] = useState(path);
  if (menuPath !== path) {
    setMenuPath(path);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="hdr">
      <div className="wrap">
        <div className="hdr-bar">
          <Link href="/" aria-label="Noctiq home" className="flex flex-none items-center">
            <MarkGlyph size={30} />
          </Link>
          <span className="hdr-mid label" data-testid="hdr-label">
            {current ? current.label : "Cap · Track · Check"}
          </span>
          <span className="flex flex-none items-center gap-2">
            <span className="hdr-mobile-only">
              <NavWallet compact />
            </span>
            <button type="button" className="hdr-burger" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen((v) => !v)} data-testid="menu-button">
              <span>
                <span />
                <span />
                <span />
              </span>
            </button>
          </span>
        </div>
        <div className="hdr-side">
          <NavWallet />
          <div className="hdr-ca">
            <CaBox compact testid="ca-header" />
          </div>
        </div>
        {open ? (
          <nav id="site-menu" ref={menu} className="hdr-menu" aria-label="Main">
            <Link href="/" aria-current={path === "/" ? "page" : undefined}>
              Home <ArrowUpRight size={14} />
            </Link>
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}>
                {n.label} <ArrowUpRight size={14} />
              </Link>
            ))}
            <div className="mt-2 border-t border-[var(--line)] px-2.5 pt-3 pb-1">
              <CaBox compact testid="ca-menu" />
            </div>
          </nav>
        ) : null}
      </div>
    </header>
  );
}
