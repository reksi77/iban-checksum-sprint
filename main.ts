import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// Fast bulk IBAN checksum validator.
//
// One pass over the input bytes. Spaces are skipped wherever they appear and
// a-z is folded to A-Z through a 256-entry value table (digits 0-9, letters
// 10-35, everything else 255), so non-ASCII bytes and punctuation can never
// match. The first four characters (two letters + two check digits) always
// expand to exactly six decimal digits, so they are kept aside as a small
// head value; the body (everything after them) is accumulated left to right
// as it is read and the two parts are combined at the end of the line:
//   total mod 97 = (body mod 97) * (10^6 mod 97) + head  (mod 97)
//                = (body mod 97) * 27 + head             (mod 97)
// The body accumulator is only reduced when it grows past 8e13, so the next
// step (x100 + 35 at most) stays below 2^53 and every integer is exact;
// that is a handful of mod operations per line instead of one per character.
// As soon as a line is known to be invalid (bad leading letters, a letter
// among the check digits, a stray character, or length past 34) the rest of
// the line is skipped with Buffer.indexOf, a native memchr, instead of
// walking it byte by byte in JS. Answers are written into a preallocated
// output buffer that doubles only if a test full of empty lines needs it.

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

const VAL = new Uint8Array(256).fill(255);
for (let d = 0; d < 10; d++) VAL[48 + d] = d;
for (let c = 0; c < 26; c++) {
  VAL[65 + c] = 10 + c;
  VAL[97 + c] = 10 + c;
}

let out = Buffer.allocUnsafe(n > 8192 ? n >> 1 : 4096);
let o = 0;
let i = 0;

while (i < n) {
  if (o + 11 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger);
    out = bigger;
  }

  // First non-space character.
  let b = buf[i++];
  while (b === 32 && i < n) b = buf[i++];
  if (b === 32 || b === 10) {
    // Empty or spaces-only line.
    out[o++] = 88; out[o++] = 88; out[o++] = 32;
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    continue;
  }
  let v0 = VAL[b];
  if (v0 < 10 || v0 === 255) {
    out[o++] = 88; out[o++] = 88; out[o++] = 32;
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    const j = buf.indexOf(10, i);
    i = j < 0 ? n : j + 1;
    continue;
  }
  const cc0 = b >= 97 ? b - 32 : b;

  // Second non-space character.
  if (i >= n) {
    out[o++] = 88; out[o++] = 88; out[o++] = 32;
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    break;
  }
  b = buf[i++];
  while (b === 32 && i < n) b = buf[i++];
  if (b === 32 || b === 10) {
    out[o++] = 88; out[o++] = 88; out[o++] = 32;
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    continue;
  }
  const v1 = VAL[b];
  if (v1 < 10 || v1 === 255) {
    out[o++] = 88; out[o++] = 88; out[o++] = 32;
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    const j = buf.indexOf(10, i);
    i = j < 0 ? n : j + 1;
    continue;
  }
  const cc1 = b >= 97 ? b - 32 : b;

  // Two check digits.
  let head = v0 * 10000 + v1 * 100;
  let ok = true;
  for (let k = 0; k < 2; k++) {
    if (i >= n) { ok = false; break; }
    b = buf[i++];
    while (b === 32 && i < n) b = buf[i++];
    if (b === 32 || b === 10) { ok = false; break; }
    const d = VAL[b];
    if (d > 9) {
      ok = false;
      const j = buf.indexOf(10, i);
      i = j < 0 ? n : j + 1;
      break;
    }
    head += k === 0 ? d * 10 : d;
  }

  let valid = false;
  if (ok) {
    let acc = 0;
    let len = 4;
    let bad = false;
    while (i < n) {
      b = buf[i++];
      if (b === 10) break;
      if (b === 32) continue;
      const v = VAL[b];
      if (v === 255 || ++len > 34) {
        bad = true;
        const j = buf.indexOf(10, i);
        i = j < 0 ? n : j + 1;
        break;
      }
      if (acc > 80000000000000) acc %= 97;
      acc = acc * (v > 9 ? 100 : 10) + v;
    }
    valid = !bad && len >= 15 && ((acc % 97) * 27 + head) % 97 === 1;
  }

  out[o++] = cc0; out[o++] = cc1; out[o++] = 32;
  if (valid) {
    out[o++] = 86; out[o++] = 65; out[o++] = 76; out[o++] = 73;
    out[o++] = 68; out[o++] = 10;
  } else {
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
  }
}

const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync(outDir + '/' + outName, out.subarray(0, o));
