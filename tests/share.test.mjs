import test from 'node:test';
import assert from 'node:assert/strict';
import { sample } from './helpers.mjs';
import { shareData, encodeShare, decodeShare } from '../docs/js/share.js';
import { leaderboard } from '../docs/js/scoring.js';

const open = (d) => decodeShare(`#r=${encodeShare(d)}`);
const pack = (v) => `#r=${Buffer.from(JSON.stringify(v)).toString('base64url')}`;
/** Every private field carries a marker, so a leak is easy to spot. */
function full() {
  const { s, c } = sample();
  c.results.EN = structuredClone(c.results.VN);
  for (const L of ['VN', 'EN']) { for (const r of Object.values(c.results[L])) { r.comments = 'SECRET comment'; r.votes = 77777; } c.motions[L][1] = { motionId: 'SECRET id', text: 'SECRET motion', revealed: true }; }
  for (const w of Object.values(c.awards)) Object.assign(w, { group: 'g1', student: 'SECRET student', reason: 'SECRET reason', reward: 'SECRET reward', status: 'Confirmed', revealed: true });
  return { s, c };
}
test('nothing can be shared until something is revealed', () => {
  const { s, c } = full(); assert.equal(shareData(s, c), null);
});
test('only revealed rounds and opened group awards enter the link', () => {
  const { s, c } = full(); c.reveal.VN = true;
  const one = open(shareData(s, c)); assert.deepEqual(one.rounds.map((r) => r.L), ['VN']); assert.deepEqual(one.awards, []);
  c.reveal.EN = c.reveal.awards = true; c.awards.people.revealed = false; c.awards.comeback.status = 'Pending';
  const two = open(shareData(s, c)); assert.equal(two.rounds.length, 2); assert.deepEqual(two.awards, [{ key: 'champions', group: 'Group 1' }]);
});
test('student names, comments, votes, reasons and motions never enter the link', () => {
  const { s, c } = full(); Object.assign(c.reveal, { VN: true, EN: true, awards: true });
  const text = Buffer.from(encodeShare(shareData(s, c)), 'base64url').toString(); assert.match(text, /Group 1/); assert.doesNotMatch(text, /SECRET|77777/);
});
test('the link gives back the leaderboard, Vietnamese group names and all', () => {
  const { s, c } = full(); c.reveal.VN = true; c.groups[0].name = 'Nhóm Phở 🍜';
  const d = shareData(s, c, 1700000000000); assert.deepEqual(open(d), d);
  assert.deepEqual(open(d).rounds[0].rows.map((r) => [r.place, r.group, r.lecturer]), leaderboard(c.groups.slice(0, 6), c.results.VN).rows.map((r) => [r.place, r.name, r.lecturer]));
  assert.ok(decodeShare(`#r=${encodeShare(d)}.`), 'a full stop after a pasted link is ignored');
});
test('damaged or invented links are refused', () => {
  const { s, c } = full(); c.reveal.VN = true; const code = encodeShare(shareData(s, c));
  for (const h of ['', '#r=', '#r=!!', `#r=${code.slice(0, -9)}`, pack([2, 'A', 1, [], []]), pack([1, 'A', 1, [['XX', 'n', 1, []]], []]), pack([1, 'A', 1e99, [], []]), pack([1, 'A', 1, [['VN', 'n', 1, [[1, 0, 'G', 'x', null, 0]]]], []]), pack([1, 'A', 1, [], [['speaker', 'Someone']]])]) assert.equal(decodeShare(h), null, h);
});
