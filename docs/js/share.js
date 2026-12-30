// Results link for students. Everything travels after the # in the address, which browsers never send to a server.
// Only the fields listed here leave the device: never student names, comments, votes, penalties, reasons or motions.
import { LEAGUES, AWARDS, computeLeague, leaderboard, bracketStandings, isNum } from './scoring.js';

const VERSION = 1, RESULTS = ['Win', 'Lose', 'Tie'];

/** What students may already see for this class, or null when nothing is revealed. */
export function shareData(state, cls, at = Date.now()) {
  const groups = cls.groups.slice(0, cls.groupCount), nameOf = (id) => groups.find((g) => g.id === id)?.name;
  const rounds = LEAGUES.filter((L) => cls.reveal[L]).map((L) => {
    const b = (L === 'VN' ? leaderboard : bracketStandings)(groups, cls.results[L]), { byGroup } = computeLeague(groups, cls.results[L]);
    return { L, name: state.settings.leagues[L].name, session: cls.sessions[L], rows: b.rows.map((r) => ({ place: r.place, tied: r.tied, group: r.name, lecturer: r.lecturer, final: L === 'EN' ? r.final : null, result: byGroup[r.id].result })) };
  }).filter((r) => r.rows.length);
  const awards = AWARDS.filter((a) => { const w = cls.awards[a.key]; return a.kind === 'group' && cls.reveal.awards && w.status === 'Confirmed' && w.revealed && nameOf(w.group); })
    .map((a) => ({ key: a.key, group: nameOf(cls.awards[a.key].group) }));
  return rounds.length || awards.length ? { code: cls.code, at, rounds, awards } : null;
}

export function encodeShare(d) {
  const packed = [VERSION, d.code, d.at, d.rounds.map((r) => [r.L, r.name, r.session, r.rows.map((x) => [x.place, x.tied ? 1 : 0, x.group, x.lecturer, x.final, RESULTS.indexOf(x.result)])]), d.awards.map((a) => [a.key, a.group])];
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(packed)))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Reads "#r=…". Returns null for anything damaged or unexpected, because anyone can type a link. */
export function decodeShare(hash) {
  try {
    const code = /^#r=([\w-]+)/.exec(hash)[1].replaceAll('-', '+').replaceAll('_', '/');
    const [v, cls, at, rounds, awards] = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(code), (c) => c.charCodeAt(0))));
    const str = (x, max) => { if (typeof x !== 'string' || !x || x.length > max) throw 0; return x; };
    const num = (x) => { if (x !== null && !(isNum(x) && x >= 0 && x <= 100)) throw 0; return x; };
    if (v !== VERSION || !isNum(at) || Number.isNaN(new Date(at).getTime()) || rounds.length > 2 || awards.length > AWARDS.length) return null;
    return {
      code: str(cls, 40), at,
      rounds: rounds.map(([L, name, session, rows]) => {
        if (!LEAGUES.includes(L) || rows.length > 12) throw 0;
        return { L, name: str(name, 80), session: num(session), rows: rows.map(([place, tied, group, lecturer, final, result]) => ({ place: num(place), tied: tied === 1, group: str(group, 60), lecturer: num(lecturer), final: num(final), result: RESULTS[result] ?? null })) };
      }),
      awards: awards.map(([key, group]) => { if (!AWARDS.some((a) => a.key === key && a.kind === 'group')) throw 0; return { key, group: str(group, 60) }; }),
    };
  } catch { return null; }
}
