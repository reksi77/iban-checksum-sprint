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
// The body accumulator is reduced mod 97 only when it passes 10^7, so the
// next step (x100 + 35 at most) stays under 2^30: every intermediate is a
// small integer (a V8 SMI), never a double, and there are only a handful
// of mod operations per line instead of one per character. Digit runs are
// consumed four at a time when possible (the usual group-of-four layout),
// falling back to pairs and singles; a four-digit step reduces first at a
// lower threshold so its x10000 also stays a small integer. As soon as a
// line is known to be invalid (bad leading letters, a letter among the
// check digits, a stray character, or length past 34) the rest of the line
// is skipped by a tight scan for the newline. Answers are written into a
// preallocated output buffer that doubles only if a test full of empty
// lines needs it.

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
  const v0 = VAL[b];
  if (v0 < 10 || v0 === 255) {
    out[o++] = 88; out[o++] = 88; out[o++] = 32;
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    while (i < n && buf[i++] !== 10) {}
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
    while (i < n && buf[i++] !== 10) {}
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
      while (i < n && buf[i++] !== 10) {}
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
      const d = b - 48;
      if ((d >>> 0) <= 9) {
        // Digit: try to take four at once, then two, then one.
        if (i + 2 < n) {
          const d2 = buf[i] - 48;
          if ((d2 >>> 0) <= 9) {
            const d3 = buf[i + 1] - 48;
            const d4 = buf[i + 2] - 48;
            if ((d3 >>> 0) <= 9 && (d4 >>> 0) <= 9) {
              i += 3;
              len += 4;
              if (len > 34) {
                bad = true;
                while (i < n && buf[i++] !== 10) {}
                break;
              }
              if (acc > 100000) acc %= 97;
              acc = acc * 10000 + ((d * 10 + d2) * 10 + d3) * 10 + d4;
              continue;
            }
            i++;
            len += 2;
            if (len > 34) {
              bad = true;
              while (i < n && buf[i++] !== 10) {}
              break;
            }
            if (acc > 10000000) acc %= 97;
            acc = acc * 100 + d * 10 + d2;
            continue;
          }
        } else if (i < n) {
          const d2 = buf[i] - 48;
          if ((d2 >>> 0) <= 9) {
            i++;
            len += 2;
            if (len > 34) {
              bad = true;
              while (i < n && buf[i++] !== 10) {}
              break;
            }
            if (acc > 10000000) acc %= 97;
            acc = acc * 100 + d * 10 + d2;
            continue;
          }
        }
        if (++len > 34) {
          bad = true;
          while (i < n && buf[i++] !== 10) {}
          break;
        }
        if (acc > 10000000) acc %= 97;
        acc = acc * 10 + d;
        continue;
      }
      if (b === 32) continue;
      if (b === 10) break;
      const v = VAL[b];
      if (v === 255 || ++len > 34) {
        bad = true;
        while (i < n && buf[i++] !== 10) {}
        break;
      }
      if (acc > 10000000) acc %= 97;
      acc = acc * 100 + v;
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
