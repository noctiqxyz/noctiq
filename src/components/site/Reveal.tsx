/* Motion wrappers driven by components/site/Motion.tsx. Without JavaScript or with reduced motion everything is simply visible. */
import type { CSSProperties, ElementType, ReactNode } from "react";

export function Reveal({ children, className = "", delay = 0, as: Tag = "div", style }: { children: ReactNode; className?: string; delay?: number; as?: ElementType; style?: CSSProperties }) {
  return (
    <Tag data-reveal="" className={className} style={{ ...(delay ? { "--delay": `${delay}ms` } : {}), ...style } as CSSProperties}>
      {children}
    </Tag>
  );
}

/** A heading whose lines rise and straighten one after another. Pass the lines yourself so wrapping stays intentional. */
export function Lines({ lines, as: Tag = "h2", className = "" }: { lines: string[]; as?: ElementType; className?: string }) {
  return (
    <Tag data-lines="" className={className}>
      {lines.map((l, i) => (
        <span key={i}>
          <span className="ln">{l}</span>
          {i < lines.length - 1 ? " " : ""}
        </span>
      ))}
    </Tag>
  );
}

/** A paragraph lit letter by letter as it scrolls through the view (aria-label keeps it one string for screen readers). */
export function Scrub({ text, className = "" }: { text: string; className?: string }) {
  return (
    <p className={`scrub ${className}`} aria-label={text}>
      {text.split(" ").map((word, w) => (
        <span key={w} aria-hidden="true" style={{ display: "inline-block", whiteSpace: "pre" }}>
          {[...word].map((ch, i) => (
            <span key={i} className="l">
              {ch}
            </span>
          ))}
          {" "}
        </span>
      ))}
    </p>
  );
}
