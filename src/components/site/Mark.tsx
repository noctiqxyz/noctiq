/*
 * Noctiq mark: the owner's artwork (public/brand/mark.webp, written by referensi/tools/apply-owner-assets.mjs) drawn as a CSS
 * mask filled with the site green, so it stays one crisp colour on every dark surface. The ?v= is the file's sha256 prefix.
 */
const MARK_URL = "url(/brand/mark.webp?v=b513270f)";

export function MarkGlyph({ size = 28 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      data-testid="brand-mark"
      style={{
        display: "inline-block",
        flex: "none",
        width: size,
        height: size,
        backgroundColor: "var(--g)",
        WebkitMaskImage: MARK_URL,
        maskImage: MARK_URL,
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskPosition: "center",
      }}
    />
  );
}

export function Mark({ size = 28, word = true }: { size?: number; word?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <MarkGlyph size={size} />
      {word ? <span className="label" style={{ fontSize: 15, letterSpacing: "0.04em" }}>Noctiq</span> : null}
    </span>
  );
}
