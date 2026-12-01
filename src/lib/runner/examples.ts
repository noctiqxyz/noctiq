/*
 * Example tasks. Every script really runs (Pyodide in a Web Worker); nothing here is a recording. The CSV task is the order's
 * example: version 1 fails on a malformed amount, version 2 fails on a short row, version 3 handles both and finishes.
 * The data is generated inside the script with a fixed seed, so every run reads the same 400,000 rows.
 */
export type Example = {
  id: string;
  title: string;
  blurb: string;
  budgetSeconds: number;
  versions: { label: string; note: string; code: string }[];
};

const CSV_DATA = `import csv, io, random

# A sales export with 400,000 rows, generated the same way on every run (seed 7).
random.seed(7)
REGIONS = ["north", "south", "east", "west"]
rows = ["order_id,region,amount"]
for i in range(1, 400_001):
    rows.append(f"{i},{random.choice(REGIONS)},{random.randint(100, 99_999) / 100}")
rows[250_000] = "250000,south,n/a"   # a malformed amount
rows[320_000] = "320000,east"        # a row with a missing column
text = "\\n".join(rows)
`;

export const EXAMPLES: Example[] = [
  {
    id: "csv",
    title: "Clean a sales CSV",
    blurb: "Sum 400,000 rows by region. The first version trips on a bad value, the second on a short row, the third finishes.",
    budgetSeconds: 20,
    versions: [
      {
        label: "v1",
        note: "Reads every amount as a number. Fails on the row that says n/a.",
        code: `${CSV_DATA}
total = 0.0
for line, row in enumerate(csv.DictReader(io.StringIO(text)), start=2):
    total += float(row["amount"])
print(f"rows read: {line - 1:,}  total: {total:,.2f}")
`,
      },
      {
        label: "v2",
        note: "Skips amounts that are not numbers. Still fails on the row with a missing column.",
        code: `${CSV_DATA}
total, skipped = 0.0, 0
for line, row in enumerate(csv.DictReader(io.StringIO(text)), start=2):
    try:
        total += float(row["amount"])
    except ValueError:
        skipped += 1
print(f"rows read: {line - 1:,}  skipped: {skipped}  total: {total:,.2f}")
`,
      },
      {
        label: "v3",
        note: "Skips bad amounts and short rows, then reports totals per region.",
        code: `${CSV_DATA}
totals, bad = {}, []
for line, row in enumerate(csv.DictReader(io.StringIO(text)), start=2):
    amount = row.get("amount")
    try:
        value = float(amount)
    except (TypeError, ValueError):
        bad.append(line)
        continue
    totals[row["region"]] = totals.get(row["region"], 0.0) + value
for region in sorted(totals):
    print(f"{region:<6} {totals[region]:>16,.2f}")
print(f"rows read: {line - 1:,}  rows skipped: {len(bad)} (lines {bad})")
`,
      },
    ],
  },
  {
    id: "primes",
    title: "Count primes",
    blurb: "A pure-Python sieve. Raise the limit and watch one attempt take a bigger share of the budget.",
    budgetSeconds: 15,
    versions: [
      {
        label: "v1",
        note: "Counts the primes below 3,000,000 with a plain sieve.",
        code: `LIMIT = 3_000_000
sieve = bytearray([1]) * LIMIT
sieve[0:2] = b"\\x00\\x00"
p = 2
while p * p < LIMIT:
    if sieve[p]:
        for m in range(p * p, LIMIT, p):
            sieve[m] = 0
    p += 1
count = sum(sieve)
print(f"primes below {LIMIT:,}: {count:,}")
`,
      },
    ],
  },
  {
    id: "loop",
    title: "A retry that never ends",
    blurb: "A loop with no exit. It runs until the task budget is used up, then the worker is terminated.",
    budgetSeconds: 6,
    versions: [
      {
        label: "v1",
        note: "Never finishes on its own: this is what the hard stop is for.",
        code: `steps = 0
while True:
    steps += 1
    if steps % 2_000_000 == 0:
        print(f"still running after {steps:,} steps")
`,
      },
    ],
  },
];

export const exampleById = (id: string) => EXAMPLES.find((e) => e.id === id) ?? EXAMPLES[0];
