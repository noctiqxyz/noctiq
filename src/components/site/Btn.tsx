import Link from "next/link";
import type { ReactNode } from "react";

const Arrow = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M2 8h9M8 4.5L11.5 8 8 11.5M14 3v10" />
  </svg>
);

/** The reference's button: an icon block and a slanted label whose text rolls on hover. A link when href is given. */
export function Btn({ href, children, onClick, tone = "g", size, disabled, testid, type = "button", external }: { href?: string; children: ReactNode; onClick?: () => void; tone?: "g" | "dark" | "ghost"; size?: "sm"; disabled?: boolean; testid?: string; type?: "button" | "submit"; external?: boolean }) {
  const cls = `btn ${tone === "g" ? "" : tone} ${size ?? ""}`;
  const inner = (
    <>
      <span className="i">
        <Arrow />
      </span>
      <span className="t">
        <span>{children}</span>
        <span aria-hidden="true">{children}</span>
      </span>
    </>
  );
  if (href && !disabled)
    return external ? (
      <a className={cls} href={href} target="_blank" rel="noreferrer" data-testid={testid}>
        {inner}
      </a>
    ) : (
      <Link className={cls} href={href} data-testid={testid}>
        {inner}
      </Link>
    );
  return (
    <button type={type} className={cls} onClick={onClick} disabled={disabled} aria-disabled={disabled || undefined} data-testid={testid}>
      {inner}
    </button>
  );
}
