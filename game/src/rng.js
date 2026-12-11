// rng.js — seeded randomness. Every random choice the game makes (world generation, monster
// behaviour, combat rolls) draws from one of these streams, so a seed always builds the same
// pass and the same run. Nothing in the game calls Math.random.

/** Hash a seed string ("MOUNTAIN-7", a number, anything) to a 32-bit integer. */
export function hashSeed(text) {
  const s = String(text);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A mulberry32 stream: tiny, fast, and good enough for a mountain pass. */
export function makeRng(seedText) {
  let state = hashSeed(seedText) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** Integer in [lo, hi], both ends included. */
    int(lo, hi) {
      return lo + Math.floor(next() * (hi - lo + 1));
    },
    /** True with probability p. */
    chance(p) {
      return next() < p;
    },
    /** One element of a non-empty array. */
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    /** A shuffled copy; the original is left alone. */
    shuffled(list) {
      const copy = list.slice();
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
  };
}

/** A short pronounceable seed for a fresh run, e.g. "PINE-483". Drawn from a stream, never the clock. */
export function freshSeed(rng) {
  const words = ['PINE', 'WOLF', 'RIDGE', 'FORD', 'ICE', 'STORM', 'RELIC', 'PEAK', 'CROW', 'ASH'];
  return `${rng.pick(words)}-${rng.int(100, 999)}`;
}
