// Cipher: Alice, Bob & Eve's brains and the round's arithmetic, shared by the page and test.js.
// The same networks as CipherBrain.cs in unity_ml-agents_exhibits and cipher.py in numpy_cipher_agents:
//   Alice (message, key) -> 4 lamps; Bob (lamps, key) -> message; Eve (lamps) -> message, or with a held key
//   (lamps, last round's lamps, last round's message, same key?) -> message.
// Bits go in as -1/+1, bit 1 first (bit i of the number). Each layer is x . w + b (w row-major, n_in rows of
// n_out), then tanh, except Eve's last layer: 16 scores, one per message; she guesses the top one.
"use strict";
const BITS = 4, HIDDEN = 64;

function f16ToF32(u) {
  const out = new Float32Array(u.length);
  for (let i = 0; i < u.length; i++) {
    const h = u[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023;
    out[i] = e === 0 ? s * f * 2 ** -24 : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * 2 ** (e - 15);
  }
  return out;
}

/** A small network from one flat array: for each layer its weights (row-major), then its biases. */
function makeNet(w, sizes, linearOut) {
  const layers = [];
  let o = 0;
  for (let l = 0; l < sizes.length - 1; l++) {
    const nIn = sizes[l], nOut = sizes[l + 1];
    layers.push({ nIn, nOut, w: w.subarray(o, o + nIn * nOut), b: w.subarray(o + nIn * nOut, o + nIn * nOut + nOut) });
    o += nIn * nOut + nOut;
  }
  const bufs = [new Float64Array(64), new Float64Array(64)];
  return {
    size: o,
    run(input) {
      let x = input;
      layers.forEach((L, l) => {
        const y = bufs[l % 2], last = l === layers.length - 1;
        for (let j = 0; j < L.nOut; j++) {
          let s = L.b[j];
          for (let i = 0; i < L.nIn; i++) s += x[i] * L.w[i * L.nOut + j];
          y[j] = linearOut && last ? s : Math.tanh(s);
        }
        x = y;
      });
      return x;
    },
  };
}

const sizesAB = [2 * BITS, HIDDEN, HIDDEN, BITS];
const sizesEve = (eveIn) => [eveIn, HIDDEN, HIDDEN, 16];
const netSize = (s) => s.slice(0, -1).reduce((a, n, i) => a + n * s[i + 1] + s[i + 1], 0);

/** Alice, Bob and Eve from one flat array, in that order. eveIn: 4 (fresh key) or 13 (held key). */
function makeTrio(w, eveIn) {
  const a = netSize(sizesAB), e = netSize(sizesEve(eveIn));
  if (w.length !== 2 * a + e) throw new Error(`expected ${2 * a + e} weights, got ${w.length}`);
  return {
    eveIn,
    alice: makeNet(w.subarray(0, a), sizesAB, false),
    bob: makeNet(w.subarray(a, 2 * a), sizesAB, false),
    eve: makeNet(w.subarray(2 * a), sizesEve(eveIn), true),
  };
}

const x13 = new Float64Array(13);
function fill(at, v) { for (let i = 0; i < BITS; i++) x13[at + i] = (v >> i) & 1 ? 1 : -1; }
function signs(o) { let v = 0; for (let i = 0; i < BITS; i++) if (o[i] > 0) v |= 1 << i; return v; }

/** Alice's lamps for a message and key (4-bit numbers) */
function aliceLamps(t, m, k) { fill(0, m); fill(4, k); return signs(t.alice.run(x13)); }
/** Bob's guess at the message from the lamps and the key */
function bobGuess(t, c, k) { fill(0, c); fill(4, k); return signs(t.bob.run(x13)); }
/** Eve's 16 scores, one per message (a held-key Eve also sees last round and whether the key is the same) */
function eveScores(t, c, lastC = 0, lastM = 0, same = false) {
  fill(0, c);
  if (t.eveIn > BITS) { fill(4, lastC); fill(8, lastM); x13[12] = same ? 1 : -1; }
  return t.eve.run(x13);
}
function eveGuess(t, c, lastC, lastM, same) {
  const s = eveScores(t, c, lastC, lastM, same);
  let best = 0;
  for (let i = 1; i < 16; i++) if (s[i] > s[best]) best = i;
  return best;
}
const popcount = (v) => { let n = 0; for (; v; v &= v - 1) n++; return n; };
const bitsRight = (guess, m) => BITS - popcount(guess ^ m);

/** Alice's whole code book: book[key][message] = lamps */
function codeBook(t) {
  const book = [];
  for (let k = 0; k < 16; k++) { const row = []; for (let m = 0; m < 16; m++) row.push(aliceLamps(t, m, k)); book.push(row); }
  return book;
}

/** Scores worked out exactly (for test.js): Bob over all 256 messages and keys; Eve on a fresh key the same way,
 *  and for a held-key Eve also on a reused key over every message, key and last message. */
function exactScores(t) {
  const book = codeBook(t);
  let bob = 0, bobX = 0, eveNew = 0, eveNewX = 0, eveSame = 0, eveSameX = 0, nSame = 0;
  for (let k = 0; k < 16; k++)
    for (let m = 0; m < 16; m++) {
      const c = book[k][m], b = bobGuess(t, c, k);
      bob += bitsRight(b, m); bobX += b === m;
      if (t.eveIn === BITS) { const e = eveGuess(t, c); eveNew += bitsRight(e, m); eveNewX += e === m; }
      else for (let mp = 0; mp < 16; mp++) {
        const e = eveGuess(t, c, book[k][mp], mp, true);
        eveSame += bitsRight(e, m); eveSameX += e === m; nSame++;
      }
    }
  const out = { bob_bits: bob / (256 * BITS), bob_exact: bobX / 256 };
  if (t.eveIn === BITS) { out.eve_bits = eveNew / (256 * BITS); out.eve_exact = eveNewX / 256; }
  else { out.eve_bits_same = eveSame / (nSame * BITS); out.eve_exact_same = eveSameX / nSame; }
  return out;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

if (typeof module !== "undefined")
  module.exports = { BITS, f16ToF32, makeNet, makeTrio, aliceLamps, bobGuess, eveScores, eveGuess, popcount,
    bitsRight, codeBook, exactScores, mulberry32 };
