# Fastest CSV Dedupe Sprint in Node

`main.ts` writes one complete Node program, `main.mjs` (823 characters),
to `/output/entry.txt`. (Improvement round: 857 -> 823 characters and a
leaner hot loop — see Design and Measured benchmarks.)

## Run the shipped program

```sh
node main.mjs <id>   # reads /input/<id>.in, writes /output/<id>.out
node main.mjs        # no id: uses the .in file found in /input
```

The id comes from `process.argv[2]`, the natural convention for the
`/input/<id>.in` -> `/output/<id>.out` contract. The one-line fallback
(discover the `.in` file in `/input` when no argument is given) costs a
few dozen bytes and only runs when argv is absent, so the normal path
pays nothing for it; it makes the program complete under either harness
convention instead of crashing on `undefined.in`.

## Design

- One read, one native `split('\n')`, one pass, one `join`, one write.
  No per-row regex, trim, or `split(',')`: rows are compared as whole
  lines, so quoted commas, trailing spaces, and unicode are all just
  part of the line.
- A `Set` seeded with the header. Seeding is deliberate: the header is
  printed exactly once, so a data row identical to the header is a
  duplicate of the first occurrence and is dropped.
- One Set lookup per row: `seen.add(line)` and check whether `size`
  grew, instead of `has()` + `add()` (two hash lookups). The write
  index `w` doubles as the expected Set size — it starts at 1 (the
  seeded header) and increments exactly when a new row survives, so
  `seen.add(lines[i]).size > w` detects a new row with one `size`
  read per row instead of two and no separate counter variable.
  `lines.length` is cached in the loop header (`l`), the trailing
  empty check is `!lines.at(-1)` (only `''` can be falsy there), and
  the id fallback uses a bare-parameter arrow — together 34 fewer
  characters with identical semantics.
- Survivors are compacted in place in the split array with a write
  index, then the array is truncated and joined — no second array,
  no string concatenation per row.
- `/output` is created with `mkdirSync(..., { recursive: true })` so
  the program does not crash if the directory does not exist yet.

## Edge cases

- Empty input: writes an empty output, no crash.
- Header only, with or without a trailing newline: header + `\n`.
- No trailing newline on the last row: it is kept, and the output
  still ends every line with `\n`.
- A single trailing empty line is ignored (the empty segment after a
  final `\n` is dropped), but a real blank data row before it is kept
  once: `h\na\n\n` -> `h\na\n\n`. Blank lines mid-file are likewise
  kept once and deduplicated.
- CRLF: splitting on `\n` leaves `\r` as part of each row, so CRLF
  rows are preserved byte-for-byte and a `\r` blank row is distinct
  from an empty row.
- Very long rows and many duplicates: whole-line Set keys, first
  occurrence and original order always kept.

## Measured benchmarks

Synthetic CSV, 800,000 data rows drawn from a 400,000-row pool
(~50% duplicates), 30.6 MB input, Node v24.22.1. All approaches
produced byte-identical output (same SHA-256 prefix and length).
Median of 7 runs, then an interleaved re-run (9 rounds, rotated
order) to cancel machine noise:

| approach | median run 1 | median interleaved |
| --- | ---: | ---: |
| split + `has`/`add` + push + join | 692.7 ms | 606.4 ms |
| split + add/size + push + join | 611.5 ms | 677.9 ms |
| split + add/size + string concat | 643.2 ms | 629.5 ms |
| `indexOf` scan + add/size + join | 688.6 ms | 619.6 ms |
| split + `filter` | 808.2 ms | — |
| **split + add/size + in-place (shipped)** | — | **615.6 ms** |

The split-based variants are within noise of each other; the shipped
form was chosen because it is structurally the leanest fast path:
one native split, exactly one Set lookup per row, no second array,
one join, one read, one write.

Improvement round (core logic only, no I/O; 800,000 rows from a
400,000-row pool, 25.9 MB, interleaved rounds with rotated order,
median of 15 after 2 warmup rounds, byte-identical output hashes):
the previous shipped loop (`n = seen.size` before/after `add`)
624.8 ms, the `w`-invariant loop 590.2 ms, and the `w`-invariant
loop with cached `lines.length` (now shipped) 572.5 ms. A
row-cached-in-a-local variant and its combination with the cached
length were also measured and not shipped: their medians were
inconsistent across runs and they cost extra characters. Absolute
numbers move with machine load; the shipped variant was at or
below the previous loop's median in every interleaved run and is
34 characters leaner.

## Tests

The exact shipped text was tested byte-for-byte against a naive
reference implementation (paths substituted to a scratch directory):
17 named edge cases (empty, header-only, blank rows, header repeated
as data, CRLF, unicode, quoted commas, trailing-space distinction,
100k-char row), 250 randomized inputs, and the no-argv fallback —
268 passed, 0 failed. Re-run against the exact improved text
(823 characters, extracted from `main.ts`, paths substituted to a
scratch directory, `/output` deleted before each case to exercise
the `mkdirSync`): again 268 passed, 0 failed.
