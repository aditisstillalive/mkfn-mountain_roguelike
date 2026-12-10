// Seeded randomness. Every random draw in the game (pass generation and play) comes from a
// Mulberry32 stream whose whole state is one uint32 held in plain data, so a run can be cloned
// for the tactics forecast and the same seed always builds the same mountain.

/** A random stream as plain data: { s } is the whole state. */
export function createRng(seed) {
  return { s: (seed >>> 0) ^ 0x9e3779b9 };
}

/** Next float in [0, 1). */
export function rand(rng) {
  rng.s = (rng.s + 0x6d2b79f5) >>> 0;
  let t = rng.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Integer in [lo, hi] inclusive. */
export function randInt(rng, lo, hi) {
  return lo + Math.floor(rand(rng) * (hi - lo + 1));
}

export function chance(rng, p) {
  return rand(rng) < p;
}

export function pick(rng, list) {
  return list[Math.floor(rand(rng) * list.length)];
}

export function shuffle(rng, list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(rng) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Weighted pick from [[item, weight], ...]. */
export function weighted(rng, pairs) {
  let total = 0;
  for (const [, w] of pairs) total += w;
  let r = rand(rng) * total;
  for (const [item, w] of pairs) {
    r -= w;
    if (r < 0) return item;
  }
  return pairs[pairs.length - 1][0];
}

/** A child stream for one sub-system, so adding draws in one place never reshuffles another. */
export function fork(rng, salt) {
  return createRng(Math.floor(rand(rng) * 4294967296) ^ Math.imul(salt + 1, 0x85ebca6b));
}
