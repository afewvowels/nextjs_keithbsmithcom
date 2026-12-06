// Lightbulb: the round, the two brains and their language, shared by the page and test.js.
// The same game as LightbulbArea.cs / SpeakerAgent.cs / ListenerAgent.cs in unity_ml-agents_exhibits:
//   the Speaker sees the secret item and sets the bulb on or off for TICKS ticks;
//   the Listener sees which item is on each of its three pedestals and the blinks, then picks one.
// Items: 0 red cube, 1 green ball, 2 blue cylinder.
"use strict";
const ITEMS = 3, TICKS = 3;
const ITEM_NAMES = ["red cube", "green ball", "blue cylinder"];
const PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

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

/** Speaker observations (6): secret one-hot, tick one-hot. */
function speakerObs(secret, tick) {
  const o = new Float32Array(ITEMS + TICKS);
  o[secret] = 1; o[ITEMS + Math.min(tick, TICKS - 1)] = 1;
  return o;
}

/** Listener observations (12): for each pedestal, which item is on it (one-hot), then the 3 blinks (0/1). */
function listenerObs(order, bits) {
  const o = new Float32Array(ITEMS * ITEMS + TICKS);
  for (let p = 0; p < ITEMS; p++) o[p * ITEMS + order[p]] = 1;
  for (let t = 0; t < TICKS; t++) o[ITEMS * ITEMS + t] = bits[t] === 1 ? 1 : 0;
  return o;
}

// An ML-Agents PPO policy with one discrete branch: nIn -> 64 -> 64 (swish) -> nOut logits -> softmax.
// Unity's default inference samples from the softmax, and so does the page. Weights are one flat
// Float32Array in the order build.py writes them.
function makePolicy(w, nIn, nOut, H = 64) {
  let o = 0;
  const take = (n) => { const a = w.subarray(o, o + n); o += n; return a; };
  const W0 = take(H * nIn), b0 = take(H), W2 = take(H * H), b2 = take(H), B = take(nOut * H), c = take(nOut);
  const h1 = new Float64Array(H), h2 = new Float64Array(H), p = new Float64Array(nOut);
  const swish = (v) => v / (1 + Math.exp(-v));
  return {
    size: o,
    /** Probabilities of each choice */
    probs(x) {
      for (let j = 0; j < H; j++) { let s = b0[j]; for (let i = 0; i < nIn; i++) s += W0[j * nIn + i] * x[i]; h1[j] = swish(s); }
      for (let j = 0; j < H; j++) { let s = b2[j]; for (let i = 0; i < H; i++) s += W2[j * H + i] * h1[i]; h2[j] = swish(s); }
      let m = -Infinity;
      for (let k = 0; k < nOut; k++) { let s = c[k]; for (let i = 0; i < H; i++) s += B[k * H + i] * h2[i]; p[k] = s; if (s > m) m = s; }
      let z = 0;
      for (let k = 0; k < nOut; k++) { p[k] = Math.exp(p[k] - m); z += p[k]; }
      for (let k = 0; k < nOut; k++) p[k] /= z;
      return Array.from(p);
    },
  };
}

const SPEAKER_SIZE = 64 * 6 + 64 + 64 * 64 + 64 + 2 * 64 + 2;     // 4738
const LISTENER_SIZE = 64 * 12 + 64 + 64 * 64 + 64 + 3 * 64 + 3;  // 5187

/** A Speaker and a Listener from one flat array (speaker weights first). */
function makePair(w) {
  return {
    speaker: makePolicy(w.subarray(0, SPEAKER_SIZE), ITEMS + TICKS, 2),
    listener: makePolicy(w.subarray(SPEAKER_SIZE, SPEAKER_SIZE + LISTENER_SIZE), ITEMS * ITEMS + TICKS, ITEMS),
  };
}

function sample(p, rand) {
  let r = rand(), k = 0;
  for (; k < p.length - 1; k++) { r -= p[k]; if (r < 0) return k; }
  return k;
}

/** The pair's language, worked out exactly from the brains:
 *  says[item][tick] = chance the Speaker lights the bulb;
 *  hears[pattern] = what the Listener takes each of the 8 blink patterns to mean (item chances, averaged over shuffles);
 *  hit = chance a round goes right. Pattern index: bit t of the index is tick t. */
function language(pair) {
  const says = [];
  for (let k = 0; k < ITEMS; k++) {
    const row = [];
    for (let t = 0; t < TICKS; t++) row.push(pair.speaker.probs(speakerObs(k, t))[1]);
    says.push(row);
  }
  const hears = [];
  for (let pat = 0; pat < 1 << TICKS; pat++) {
    const bits = [0, 1, 2].map((t) => (pat >> t) & 1), d = [0, 0, 0];
    for (const order of PERMS) {
      const q = pair.listener.probs(listenerObs(order, bits));
      for (let p = 0; p < ITEMS; p++) d[order[p]] += q[p] / PERMS.length;
    }
    hears.push(d);
  }
  let hit = 0;
  for (let k = 0; k < ITEMS; k++)
    for (let pat = 0; pat < 1 << TICKS; pat++) {
      let pb = 1;
      for (let t = 0; t < TICKS; t++) pb *= (pat >> t) & 1 ? says[k][t] : 1 - says[k][t];
      hit += pb * hears[pat][k] / ITEMS;
    }
  return { says, hears, hit };
}

/** One round played straight through (for tests): returns whether the Listener got it. */
function playRound(pair, rand, secret) {
  if (secret == null) secret = Math.floor(rand() * ITEMS);
  const order = PERMS[Math.floor(rand() * PERMS.length)];
  const bits = [];
  for (let t = 0; t < TICKS; t++) bits.push(sample(pair.speaker.probs(speakerObs(secret, t)), rand));
  const pick = sample(pair.listener.probs(listenerObs(order, bits)), rand);
  return { secret, order, bits, pick, hit: order[pick] === secret };
}

function f16ToF32(u) {
  const out = new Float32Array(u.length);
  for (let i = 0; i < u.length; i++) {
    const h = u[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023;
    out[i] = e === 0 ? s * f * 2 ** -24 : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * 2 ** (e - 15);
  }
  return out;
}

if (typeof module !== "undefined")
  module.exports = { ITEMS, TICKS, ITEM_NAMES, PERMS, mulberry32, speakerObs, listenerObs, makePolicy, makePair,
    SPEAKER_SIZE, LISTENER_SIZE, sample, language, playRound, f16ToF32 };
