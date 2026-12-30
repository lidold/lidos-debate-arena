// Pure competition rules. Source: the official student brief. No DOM, no storage.

export const RUBRIC = [
  { key: 'analysis', label: 'Analytical reasoning', max: 30 },
  { key: 'evidence', label: 'Evidence & analytics application', max: 25 },
  { key: 'rebuttal', label: 'Rebuttal & cross-examination', max: 25 },
  { key: 'structure', label: 'Argument structure', max: 10 },
  { key: 'delivery', label: 'Delivery & professionalism', max: 10 },
];
// The brief: 85% lecturer score, 15% audience vote share, both on a 0-100 scale.
export const WEIGHTS = { lecturer: 0.85, audience: 0.15 };
export const TECH_PENALTY = 10;
// Codes used in the workbook and saved data. VN is Round 1, EN is Round 2.
export const LEAGUES = ['VN', 'EN'];

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
// Rounds half up at 2 decimals, like Excel's ROUND, after removing binary noise.
export const round2 = (v) => Math.round(Number((v * 100).toPrecision(12))) / 100;

export const emptyRecord = () => ({
  match: null, position: null,
  analysis: null, evidence: null, rebuttal: null, structure: null, delivery: null,
  penalty: null, votes: null, override: null, comments: '',
});

/** Lecturer Score, or null while any rubric component is blank (blank is never zero). */
export function lecturerScore(rec) {
  if (!rec || !RUBRIC.every((c) => isNum(rec[c.key]))) return null;
  const sum = RUBRIC.reduce((t, c) => t + rec[c.key], 0);
  return Math.max(0, round2(sum - (rec.penalty ?? 0)));
}

/** Vote share 0-100. Null unless both sides have a count and at least one vote was cast. */
export function voteShare(own, other) {
  if (!isNum(own) || !isNum(other) || own < 0 || other < 0 || own + other <= 0) return null;
  return round2((100 * own) / (own + other));
}

export function finalScore(lecturer, share) {
  if (!isNum(lecturer)) return null;
  if (!isNum(share)) return lecturer;
  return round2(WEIGHTS.lecturer * lecturer + WEIGHTS.audience * share);
}

/**
 * Computes every group in one league.
 * groups: [{id, name}], records: {groupId: record}
 * Returns {byGroup: {id: {...}}, matches: [{number, groups:[id,id], winner, tie, complete}]}
 */
export function computeLeague(groups, records = {}) {
  const byGroup = {};
  const buckets = new Map();
  for (const g of groups) {
    const rec = records[g.id] ?? emptyRecord();
    byGroup[g.id] = { ...rec, id: g.id, name: g.name, lecturer: lecturerScore(rec), share: null, final: null, result: null };
    if (isNum(rec.match)) {
      if (!buckets.has(rec.match)) buckets.set(rec.match, []);
      buckets.get(rec.match).push(g.id);
    }
  }
  const matches = [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([number, ids]) => {
    const m = { number, groups: ids, winner: null, tie: false, complete: false, valid: ids.length === 2 };
    // For always listed first when both positions are known.
    ids.sort((a, b) => (byGroup[b].position === 'For') - (byGroup[a].position === 'For'));
    if (m.valid) {
      const [a, b] = ids.map((id) => byGroup[id]);
      a.share = voteShare(a.votes, b.votes);
      b.share = voteShare(b.votes, a.votes);
    }
    return m;
  });
  for (const g of groups) byGroup[g.id].final = finalScore(byGroup[g.id].lecturer, byGroup[g.id].share);
  for (const m of matches) {
    if (!m.valid) continue;
    const [a, b] = m.groups.map((id) => byGroup[id]);
    if (a.final === null || b.final === null) continue;
    m.complete = true;
    let winner = null;
    if (a.final !== b.final) winner = a.final > b.final ? a : b;
    // The lecturer resolves a tie by giving both groups different rank overrides; lower wins.
    else if (isNum(a.override) && isNum(b.override) && a.override !== b.override) winner = a.override < b.override ? a : b;
    if (winner) {
      m.winner = winner.id;
      a.result = winner === a ? 'Win' : 'Lose';
      b.result = winner === b ? 'Win' : 'Lose';
    } else {
      m.tie = true;
      a.result = b.result = 'Tie';
    }
  }
  return { byGroup, matches };
}

/**
 * Leaderboard on Lecturer Score. An override pins a group to that place and the
 * remaining groups fill the free places in score order.
 */
export function leaderboard(groups, records = {}) {
  const { byGroup } = computeLeague(groups, records);
  const all = groups.map((g) => byGroup[g.id]);
  const scored = all.filter((g) => g.lecturer !== null);
  const unscored = all.filter((g) => g.lecturer === null);
  const problems = [];
  const slots = new Array(scored.length).fill(null);
  const free = [];
  for (const g of scored) {
    if (!isNum(g.override)) { free.push(g); continue; }
    if (g.override < 1 || g.override > scored.length) {
      // With scores still missing a high place is simply not reachable yet.
      if (!unscored.length) problems.push(`${g.name}: rank override ${g.override} is outside 1 to ${scored.length}.`);
      free.push(g);
    } else if (slots[g.override - 1]) {
      problems.push(`${g.name} and ${slots[g.override - 1].name} share rank override ${g.override}.`);
      free.push(g);
    } else slots[g.override - 1] = g;
  }
  free.sort((a, b) => b.lecturer - a.lecturer || a.name.localeCompare(b.name, undefined, { numeric: true }));
  let next = 0;
  for (let i = 0; i < slots.length; i++) if (!slots[i]) slots[i] = free[next++];

  const rows = slots.map((g, i) => ({ ...g, place: i + 1, tied: false }));
  const pinned = (r) => isNum(r.override) && r.place === r.override;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (!pinned(a) && !pinned(b) && a.lecturer === b.lecturer) {
      a.tied = b.tied = true;
      b.place = a.place;
    }
  }
  return {
    rows, unscored, problems,
    complete: unscored.length === 0 && scored.length > 0,
    hasTies: rows.some((r) => r.tied),
  };
}

/** Round 2 standings follow the bracket: Grand Final places first, then each lower match. */
export function bracketStandings(groups, records = {}) {
  const { byGroup, matches } = computeLeague(groups, records);
  const rows = [];
  const placed = new Set();
  let place = 1;
  for (const m of [...matches].filter((x) => x.valid).sort((a, b) => b.number - a.number)) {
    const ids = m.winner ? [m.winner, m.groups.find((g) => g !== m.winner)] : m.groups;
    ids.forEach((id, i) => {
      rows.push({ ...byGroup[id], place: m.complete ? place + (m.tie ? 0 : i) : null, tied: m.tie });
      placed.add(id);
    });
    place += 2;
  }
  return { rows, unscored: groups.filter((g) => !placed.has(g.id)).map((g) => byGroup[g.id]), complete: matches.length > 0 && matches.every((m) => m.complete) };
}

/** Grand Final is always the highest match number. */
export function matchName(league, number, total) {
  if (league !== 'EN') return `Match ${number}`;
  const fromTop = total - number;
  return ['Grand Final', 'Contender Match', 'Challenger Match'][fromTop] ?? `Match ${number}`;
}

export const AWARDS = [
  { key: 'champions', name: 'Debate Champions', kind: 'group', blurb: 'Winner of the Grand Final.' },
  { key: 'comeback', name: 'Comeback Team', kind: 'group', blurb: 'Largest improvement in lecturer scores between rounds.' },
  { key: 'analytical', name: 'Best Analytical Mind', kind: 'student', blurb: 'Strongest analytical reasoning.' },
  { key: 'challenger', name: 'Best Challenger', kind: 'student', blurb: 'Most effective cross-examination.' },
  { key: 'people', name: "People's Choice", kind: 'group', blurb: 'Audience favourite, based on voting.' },
  { key: 'speaker', name: 'Best Speaker', kind: 'student', blurb: 'Most persuasive communication.' },
];

/**
 * Suggestions for the three team awards only. Individual awards are never inferred.
 * Returns {key: {groups:[id], detail} | {groups:[], detail}}
 */
export function suggestTeamAwards(groups, results) {
  const vn = computeLeague(groups, results.VN), en = computeLeague(groups, results.EN);
  const name = (id) => en.byGroup[id].name;
  const out = {};

  const final = en.matches.at(-1);
  if (final?.winner && final.number === Math.floor(groups.length / 2)) out.champions = { groups: [final.winner], detail: `${name(final.winner)} won the Grand Final with ${en.byGroup[final.winner].final}.` };
  else out.champions = { groups: [], detail: final?.tie ? 'The Grand Final is tied. Set rank overrides to resolve it.' : 'Waiting for the Grand Final result.' };

  const pick = (scores, empty, describe) => {
    if (!scores.length) return { groups: [], detail: empty };
    const best = Math.max(...scores.map((s) => s.value));
    const top = scores.filter((s) => s.value === best);
    return { groups: top.map((s) => s.id), detail: describe(top, best) + (top.length > 1 ? ' Tied: you decide.' : '') };
  };
  const names = (top) => top.map((s) => name(s.id)).join(' and ');

  // A partial comparison could name the wrong team, so wait for every group.
  const diffs = groups.map((g) => ({ id: g.id, a: vn.byGroup[g.id].lecturer, b: en.byGroup[g.id].lecturer }));
  if (diffs.some((d) => d.a === null || d.b === null)) out.comeback = { groups: [], detail: 'Waiting for lecturer scores in both rounds.' };
  else out.comeback = pick(diffs.map((d) => ({ id: d.id, value: round2(d.b - d.a) })).filter((d) => d.value > 0),
    'No group improved between rounds.', (t, v) => `${names(t)} improved by ${v} points.`);

  const shares = groups.map((g) => {
    const s = [vn.byGroup[g.id].share, en.byGroup[g.id].share].filter(isNum);
    return { id: g.id, value: s.length ? round2(s.reduce((x, y) => x + y, 0) / s.length) : null };
  }).filter((s) => s.value !== null);
  out.people = pick(shares, 'No valid audience votes yet.', (t, v) => `${names(t)} averaged ${v}% of audience votes.`);
  return out;
}
