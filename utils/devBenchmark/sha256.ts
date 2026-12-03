const ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

const INITIAL_HASH = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
];

const BLOCK_BYTES = 64;
const LENGTH_BYTES = 8;
const BITS_PER_BYTE = 8;
const WORDS_PER_BLOCK = 16;
const SCHEDULE_WORDS = 64;
const HEX_WIDTH = 8;
const HEX_RADIX = 16;
const TWO_POW_32 = 2 ** 32;

const rotateRight = (value: number, bits: number): number =>
  (value >>> bits) | (value << (32 - bits));

export const utf8Bytes = (text: string): number[] => {
  const bytes: number[] = [];
  for (const symbol of text) {
    const code = symbol.codePointAt(0)!;
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return bytes;
};

const paddedBlocks = (bytes: number[]): number[] => {
  const padded = [...bytes, 0x80];
  while ((padded.length + LENGTH_BYTES) % BLOCK_BYTES !== 0) padded.push(0);
  const bits = bytes.length * BITS_PER_BYTE;
  const high = Math.floor(bits / TWO_POW_32);
  const low = bits >>> 0;
  for (const word of [high, low]) {
    padded.push(
      (word >>> 24) & 0xff,
      (word >>> 16) & 0xff,
      (word >>> 8) & 0xff,
      word & 0xff
    );
  }
  return padded;
};

const compress = (hash: number[], block: number[]): number[] => {
  const schedule = new Array<number>(SCHEDULE_WORDS).fill(0);
  for (let at = 0; at < WORDS_PER_BLOCK; at++) {
    schedule[at] =
      (block[at * 4]! << 24) |
      (block[at * 4 + 1]! << 16) |
      (block[at * 4 + 2]! << 8) |
      block[at * 4 + 3]!;
  }
  for (let at = WORDS_PER_BLOCK; at < SCHEDULE_WORDS; at++) {
    const early = schedule[at - 15]!;
    const late = schedule[at - 2]!;
    const sigma0 =
      rotateRight(early, 7) ^ rotateRight(early, 18) ^ (early >>> 3);
    const sigma1 =
      rotateRight(late, 17) ^ rotateRight(late, 19) ^ (late >>> 10);
    schedule[at] =
      (schedule[at - 16]! + sigma0 + schedule[at - 7]! + sigma1) | 0;
  }
  let [a, b, c, d, e, f, g, h] = hash as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  for (let at = 0; at < SCHEDULE_WORDS; at++) {
    const sum1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
    const choose = (e & f) ^ (~e & g);
    const first =
      (h + sum1 + choose + ROUND_CONSTANTS[at]! + schedule[at]!) | 0;
    const sum0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
    const majority = (a & b) ^ (a & c) ^ (b & c);
    const second = (sum0 + majority) | 0;
    h = g;
    g = f;
    f = e;
    e = (d + first) | 0;
    d = c;
    c = b;
    b = a;
    a = (first + second) | 0;
  }
  return [a, b, c, d, e, f, g, h].map((word, at) => (hash[at]! + word) | 0);
};

export const sha256Hex = (text: string): string => {
  const padded = paddedBlocks(utf8Bytes(text));
  let hash = [...INITIAL_HASH];
  for (let at = 0; at < padded.length; at += BLOCK_BYTES) {
    hash = compress(hash, padded.slice(at, at + BLOCK_BYTES));
  }
  return hash
    .map((word) => (word >>> 0).toString(HEX_RADIX).padStart(HEX_WIDTH, '0'))
    .join('');
};
