import test from 'node:test';
import assert from 'node:assert/strict';
import { lecturerScore, voteShare, finalScore, computeLeague, leaderboard, bracketStandings, matchName, suggestTeamAwards, round2 } from '../docs/js/scoring.js';
import { drawRandom, drawRanked, randomInt } from '../docs/js/draw.js';
import * as T from '../docs/js/timer.js';
import { rec } from './helpers.mjs';

const G = (n) => Array.from({ length: n }, (_, i) => ({ id: `g${i + 1}`, name: `Group ${i + 1}` }));
const flat = (x) => rec([x - 60, 20, 20, 10, 10]);

test('lecturer score subtracts penalties, never treats blank as zero', () => {
  assert.equal(lecturerScore(rec([28, 22, 20, 8, 9])), 87);
  assert.equal(lecturerScore(rec([28, 22, 20, 8, 9], { penalty: 10 })), 77);
  assert.equal(lecturerScore(rec([28, 22, 20, 8, null])), null);
  assert.equal(lecturerScore(rec([0, 0, 0, 0, 0])), 0);
  assert.equal(lecturerScore(rec([1, 0, 0, 0, 0], { penalty: 10 })), 0);
});
test('final score is 85/15 on a 0-100 scale, or lecturer alone without valid votes', () => {
  assert.equal(voteShare(15, 5), 75);
  assert.equal(voteShare(15, null), null);
  assert.equal(voteShare(0, 0), null);
  assert.equal(finalScore(80, 75), 79.25);
  assert.equal(finalScore(100, 100), 100);
  assert.equal(finalScore(80, null), 80);
  assert.equal(finalScore(null, 60), null);
  assert.equal(round2(1.005), 1.01);
});
test('audience votes can change the match winner but not the leaderboard', () => {
  const R = { g1: { ...flat(80), match: 1, position: 'For', votes: 2 }, g2: { ...flat(79), match: 1, position: 'Against', votes: 18 } };
  const { matches } = computeLeague(G(2), R);
  assert.equal(matches[0].winner, 'g2');
  assert.equal(leaderboard(G(2), R).rows[0].id, 'g1');
});
test('a tied match waits for the lecturer, then follows rank overrides', () => {
  const R = { g1: { ...flat(80), match: 1 }, g2: { ...flat(80), match: 1 } };
  assert.equal(computeLeague(G(2), R).matches[0].tie, true);
  R.g1.override = 2; R.g2.override = 1;
  assert.equal(computeLeague(G(2), R).matches[0].winner, 'g2');
});
test('leaderboard shares tied places and overrides pin a place', () => {
  const R = { g1: flat(80), g2: flat(90), g3: flat(80), g4: flat(70) };
  let b = leaderboard(G(4), R);
  assert.deepEqual(b.rows.map((r) => [r.id, r.place]), [['g2', 1], ['g1', 2], ['g3', 2], ['g4', 4]]);
  assert.equal(b.hasTies, true);
  R.g3.override = 2;
  b = leaderboard(G(4), R);
  assert.deepEqual(b.rows.map((r) => r.id), ['g2', 'g3', 'g1', 'g4']);
  assert.equal(b.hasTies, false);
  R.g2.override = 4;
  assert.deepEqual(leaderboard(G(4), R).rows.map((r) => r.id), ['g1', 'g3', 'g4', 'g2']);
  R.g1.override = 4;
  assert.equal(leaderboard(G(4), R).problems.length, 1);
});
test('unscored groups are listed apart, not ranked last with zero', () => {
  const b = leaderboard(G(3), { g1: flat(80) });
  assert.equal(b.rows.length, 1); assert.equal(b.unscored.length, 2); assert.equal(b.complete, false);
});
test('random draw seats everyone once, one For and one Against per match', () => {
  for (let k = 0; k < 200; k++) {
    const { seats, sitsOut } = drawRandom(G(6).map((g) => g.id));
    assert.equal(sitsOut, null); assert.equal(Object.keys(seats).length, 6);
    for (const m of [1, 2, 3]) assert.deepEqual(Object.values(seats).filter((s) => s.match === m).map((s) => s.position).sort(), ['Against', 'For']);
  }
  assert.ok(drawRandom(['a', 'b', 'c']).sitsOut);
  const counts = [0, 0, 0]; for (let i = 0; i < 9000; i++) counts[randomInt(3)]++;
  assert.ok(counts.every((c) => c > 2700 && c < 3300));
});
test('English pairing: 5v6, 3v4, then 1v2 as the Grand Final', () => {
  const { seats } = drawRanked(['r1', 'r2', 'r3', 'r4', 'r5', 'r6']);
  assert.deepEqual([seats.r5.match, seats.r6.match, seats.r3.match, seats.r4.match, seats.r1.match, seats.r2.match], [1, 1, 2, 2, 3, 3]);
  assert.deepEqual([1, 2, 3].map((n) => matchName('EN', n, 3)), ['Challenger Match', 'Contender Match', 'Grand Final']);
});
test('team awards are suggested, individual awards never are', () => {
  const VN = {}, EN = {};
  [90, 85, 80, 75, 70, 65].forEach((s, i) => { VN[`g${i + 1}`] = { ...flat(s), match: 3 - Math.floor(i / 2), votes: 10 }; });
  [80, 88, 80, 78, 71, 80].forEach((s, i) => { EN[`g${i + 1}`] = { ...flat(s), match: 3 - Math.floor(i / 2), votes: i === 5 ? 15 : 5 }; });
  const a = suggestTeamAwards(G(6), { VN, EN });
  assert.deepEqual(a.champions.groups, ['g2']); assert.deepEqual(a.comeback.groups, ['g6']); assert.deepEqual(a.people.groups, ['g6']);
  assert.deepEqual(Object.keys(a).sort(), ['champions', 'comeback', 'people']);
  assert.deepEqual(bracketStandings(G(6), EN).rows.map((r) => r.id), ['g2', 'g1', 'g3', 'g4', 'g6', 'g5']);
  EN.g3.delivery = null;
  assert.deepEqual(suggestTeamAwards(G(6), { VN, EN }).comeback.groups, []);
});
test('timer follows the 40-minute format and survives pauses and reloads', () => {
  assert.equal(T.STAGES.reduce((t, s) => t + s.secs, 0), 40 * 60);
  let t = T.start(T.goStage(T.newTimer(), 1), 1000);
  assert.equal(T.remaining(t, 1000), 180);
  assert.equal(T.remaining(JSON.parse(JSON.stringify(t)), 61000), 120);
  t = T.pause(t, 61000);
  assert.equal(T.remaining(t, 999999), 120);
  assert.equal(T.clock(T.remaining(T.start(t, 0), 125000)), '+0:05');
  assert.equal(T.clock(65), '1:05');
});
