# iban-checksum-sprint

[![make.fun · u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/reksi77/iban-checksum-sprint/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/reksi77/iban-checksum-sprint/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

A single-pass bulk IBAN checksum validator in Node.js, built for speed:
it answers `<CC> VALID` / `<CC> INVALID` (or `XX INVALID`) for every input
line, with spaces stripped and case folded, checking the ISO 13616 mod-97
rule with no country list.

How it stays fast:

- One pass over the raw input bytes; a 256-entry table maps each byte to
  its digit/letter value (0-9, 10-35) or "not allowed", so punctuation and
  non-ASCII bytes can never match and a-z folds to A-Z for free.
- The first four characters always expand to six decimal digits, so they
  are kept aside as a small head value while the body is accumulated left
  to right as read; the parts combine at line end via `10^6 mod 97 = 27`.
- The body accumulator is reduced mod 97 only when it passes 10^7, so
  every intermediate stays a small integer (below 2^30) with just a
  handful of mod operations per line; digit runs are consumed four at a
  time when possible, falling back to pairs and singles.
- A line known to be invalid is skipped to its newline with a tight scan
  instead of being validated byte by byte.
- Answers go into a preallocated output buffer; no per-line strings.

## Run

Node.js 22 or later, standard library only:

```sh
MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts
```

It reads the only file in the input directory (default `/input`) and writes
the same basename with a `.out` extension into the output directory
(default `/output`), one answer line per input line.
