/*
 * Noctiq mark (placeholder until the owner's files arrive; referensi/tools/apply-owner-assets.mjs swaps it): three bars of
 * shrinking length, three attempts drawing on one budget, stopped by a vertical cap line. Drawn inline so it follows the theme.
 */
export function MarkGlyph({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="9" y="14" width="38" height="8" rx="1.5" fill="var(--g)" />
      <rect x="9" y="28" width="28" height="8" rx="1.5" fill="var(--g)" fillOpacity="0.72" />
      <rect x="9" y="42" width="38" height="8" rx="1.5" fill="#fff" fillOpacity="0.16" />
      <rect x="9" y="42" width="16" height="8" rx="1.5" fill="#fff" />
      <rect x="51" y="9" width="3.5" height="46" rx="1" fill="#fff" />
    </svg>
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
