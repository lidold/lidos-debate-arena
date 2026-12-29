// Random draws and English League pairing. Pure apart from the crypto random source.

/** Unbiased integer in [0, n). */
export function randomInt(n) {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return buf[0] % n;
}
export function shuffle(list, rnd = randomInt) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const seat = (pairs, rnd) => {
  const out = {};
  pairs.forEach(([a, b], i) => {
    const [f, g] = rnd(2) ? [b, a] : [a, b];
    out[f] = { match: i + 1, position: 'For' };
    out[g] = { match: i + 1, position: 'Against' };
  });
  return out;
};

/** Random pairs and random For/Against. With an odd number, one group sits out. */
export function drawRandom(groupIds, rnd = randomInt) {
  const ids = shuffle(groupIds, rnd);
  const sitsOut = ids.length % 2 ? ids.pop() : null;
  const pairs = [];
  for (let i = 0; i < ids.length; i += 2) pairs.push([ids[i], ids[i + 1]]);
  return { seats: seat(pairs, rnd), sitsOut };
}

/** Ranked ids, best first. Lowest pair is Match 1, 1st v 2nd is the last match (Grand Final). */
export function drawRanked(rankedIds, rnd = randomInt) {
  const ids = [...rankedIds];
  const sitsOut = ids.length % 2 ? ids.pop() : null;
  const pairs = [];
  for (let i = 0; i < ids.length; i += 2) pairs.push([ids[i], ids[i + 1]]);
  return { seats: seat(pairs.reverse(), rnd), sitsOut };
}
