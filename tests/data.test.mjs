import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ExcelJS, sample, memory, rec } from './helpers.mjs';
import { buildWorkbook, readWorkbook, planImport } from '../docs/js/excel.js';
import { createStore, initialState, makeClass, makeBackup, readBackup, resetClass, restoreHistory, createTrimester, normalise } from '../docs/js/store.js';
import { computeLeague } from '../docs/js/scoring.js';

const build = (s, extra = {}) => buildWorkbook(ExcelJS, { classes: s.classes, trimesterName: (c) => s.trimesters.find((t) => t.id === c.trimesterId).name, motions: s.motions, ...extra });
const roundTrip = async (wb) => readWorkbook(ExcelJS, await wb.xlsx.writeBuffer());
const cell = (wb, sheet, a) => wb.getWorksheet(sheet).getCell(a);

test('export then import into an empty app restores every result', async () => {
  const { s, c } = sample();
  c.awards.speaker = { ...c.awards.speaker, student: 'Test Person', reward: 'Vanilla', status: 'Confirmed' };
  s.motions.push({ id: 'X1', subject: 'DEMO', league: 'VN', set: 'A', level: 'Easy', title: 'Demo', en: 'Cats over dogs', vi: 'Mèo hơn chó' });
  const p = await roundTrip(build(s, { exportInfo: { at: 'now', trimester: 'x' } }));
  assert.equal(p.isExport, true); assert.deepEqual(p.issues, []);
  const plan = planImport(initialState(), p);
  assert.deepEqual(plan.issues, []); assert.equal(plan.stats.results, 6);
  const n = plan.next.classes[0];
  assert.deepEqual(n.results.VN, c.results.VN); assert.equal(n.awards.speaker.student, 'Test Person');
  assert.equal(plan.next.motions[0].vi, 'Mèo hơn chó');
  const again = planImport(plan.next, p);
  assert.equal(again.changes.length, 0); assert.equal(again.stats.resultsSame, 6);
});
test('blank cells keep app values unless exact matching is chosen', async () => {
  const { s } = sample();
  const wb = build(s); const ws = wb.getWorksheet('Group Results');
  ws.getCell('M2').value = null; ws.getCell('F2').value = 30;
  const p = await roundTrip(wb);
  const soft = planImport(s, p);
  assert.equal(soft.next.classes[0].results.VN.g1.votes, 11); assert.equal(soft.next.classes[0].results.VN.g1.analysis, 30);
  assert.equal(soft.kept.length, 1);
  assert.equal(planImport(s, p, { exact: true }).next.classes[0].results.VN.g1.votes, null);
  assert.equal(s.classes[0].results.VN.g1.analysis, 28, 'planning never touches live state');
});
test('bad rows are reported with their row number and skipped', async () => {
  const { s } = sample();
  const wb = build(s); const ws = wb.getWorksheet('Group Results');
  ws.getCell('F2').value = 31; ws.getCell('F3').value = 'abc'; ws.getCell('A4').value = 'NOPE'; ws.getCell('C5').value = 'Group 9'; ws.getCell('G6').value = '18,5';
  const plan = planImport(initialState(), await roundTrip(wb));
  assert.deepEqual(plan.issues.filter((i) => i.level === 'error').map((i) => i.row), [2, 3, 4, 5]);
  assert.equal(plan.next.classes[0].results.VN.g5.evidence, 18.5);
  assert.equal(plan.next.classes[0].results.VN.g1, undefined);
});
test('scores are recalculated and a disagreeing Excel value is flagged', async () => {
  const { s } = sample();
  const wb = build(s); cell(wb, 'Group Results', 'L2').value = 99;
  const plan = planImport(initialState(), await roundTrip(wb));
  assert.ok(plan.issues.some((i) => i.row === 2 && /recalculates to 87/.test(i.text)));
  assert.equal(computeLeague(plan.next.classes[0].groups.slice(0, 6), plan.next.classes[0].results.VN).byGroup.g1.lecturer, 87);
});
test('an incomplete rubric and a one-sided vote stay blank, not zero', async () => {
  const { s, c } = sample(); c.results.VN.g1.delivery = null; c.results.VN.g3.votes = null;
  const p = await roundTrip(build(s)), plan = planImport(initialState(), p);
  assert.equal(p.results[0].lecturer, null);
  assert.equal(plan.next.classes[0].results.VN.g1.delivery, null);
  assert.ok(plan.issues.some((i) => /only one group has an audience vote/.test(i.text)));
});
test('same Class ID in two trimesters stays separate', async () => {
  const { s, c } = sample();
  const t = createTrimester(s, 'Next one', s.trimesters[0].id);
  assert.equal(s.classes.length, 2); assert.notEqual(s.classes[0].id, s.classes[1].id);
  assert.deepEqual(s.classes[1].results.VN, {}); assert.equal(Object.keys(c.results.VN).length, 6);
  s.classes[1].results.VN.g1 = rec([1, 2, 3, 4, 5]);
  const wb = buildWorkbook(ExcelJS, { classes: [s.classes[1]], trimesterName: () => t.name });
  cell(wb, 'Group Results', 'F2').value = 9;
  const plan = planImport(s, await roundTrip(wb));
  assert.equal(plan.next.classes[1].results.VN.g1.analysis, 9); assert.equal(plan.next.classes[0].results.VN.g1.analysis, 28);
});
test('wrong files are refused', async () => {
  await assert.rejects(readWorkbook(ExcelJS, new Uint8Array([1, 2, 3])), /could not be opened/);
  const wb = new ExcelJS.Workbook(); wb.addWorksheet('Other').getCell('A1').value = 'x';
  const p = await roundTrip(wb); assert.equal(p.fatal, true);
  const { s } = sample(); assert.equal(planImport(s, p).changes.length, 0);
});
test('award rows: confirmed needs a winner, unknown category is an error', async () => {
  const { s } = sample(); const wb = build(s), ws = wb.getWorksheet('Awards');
  ws.getCell('G4').value = 'Confirmed'; ws.getCell('B2').value = 'Best Hat'; ws.getCell('C2').value = 'Group 1'; ws.getCell('B6').value = 'People’s Choice'; ws.getCell('C6').value = 'group 2'; ws.getCell('G6').value = 'Confirmed';
  const plan = planImport(s, await roundTrip(wb)), a = plan.next.classes[0].awards;
  assert.equal(a.analytical.status, 'Pending'); assert.equal(a.people.group, 'g2'); assert.equal(a.people.status, 'Confirmed');
  assert.ok(plan.issues.some((i) => i.level === 'error' && /Best Hat/.test(i.text)));
});
test('reset keeps history and restore brings it back', () => {
  const { c } = sample(); const before = structuredClone(c.results);
  resetClass(c); assert.deepEqual(c.results.VN, {}); assert.equal(c.history.length, 1);
  restoreHistory(c, c.history[0].id); assert.deepEqual(c.results, before); assert.equal(c.history.length, 1);
});
test('backup round trip, storage persistence and rejection of junk', () => {
  const { s } = sample();
  assert.deepEqual(readBackup(makeBackup(s)).state, normalise(s));
  assert.throws(() => readBackup('{"a":1}'), /not a Lido/); assert.throws(() => readBackup('nope'), /not a readable/);
  const mem = memory(), st = createStore(mem); st.replace(s); st.snapshot('x');
  st.update((x) => { x.classes[0].code = 'TST9'; }, { dirty: s.currentTrimesterId });
  const st2 = createStore(mem);
  assert.equal(st2.get().classes[0].code, 'TST9'); assert.ok(st2.get().trimesters[0].dirtyAt); assert.equal(st2.snapshots()[0].state.classes[0].code, 'TST1');
});
test('restoring malformed state cannot smuggle in out-of-range values', () => {
  const { s } = sample(); s.classes[0].results.VN.g1.analysis = 999; s.classes[0].timers.VN.stage = 77; s.settings.subjects = [{ code: 'A', tone: 'x" onload="' }];
  const n = normalise(s); assert.equal(n.classes[0].results.VN.g1.analysis, null); assert.equal(n.classes[0].timers.VN.stage, 9); assert.equal(n.settings.subjects[0].tone, 'butter');
});
test('old league names become Round 1 and Round 2, names typed by the lecturer stay', () => {
  const s = initialState(); s.schema = 1; s.settings.leagues.VN.name = 'Vietnamese League'; s.settings.leagues.EN.name = 'My finals';
  const n = normalise(s); assert.equal(n.settings.leagues.VN.name, 'Round 1'); assert.equal(n.settings.leagues.EN.name, 'My finals');
  n.settings.leagues.VN.name = 'Vietnamese League'; assert.equal(normalise(n).settings.leagues.VN.name, 'Vietnamese League');
});
test('each column has one validation range, so no ranges overlap in the saved file', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'arena-')), 'x.xlsx');
  fs.writeFileSync(file, Buffer.from(await build(sample().s).xlsx.writeBuffer()));
  for (const n of [1, 2, 3, 4]) {
    const xml = execFileSync('unzip', ['-p', file, `xl/worksheets/sheet${n}.xml`], { maxBuffer: 1e8 }).toString();
    const cols = [...xml.matchAll(/<dataValidation [^>]*sqref="([A-Z]+)2:\1(\d+)"/g)].map((m) => m[1]);
    assert.ok(cols.length > 0); assert.equal(cols.length, xml.match(/<dataValidation /g).length); assert.equal(new Set(cols).size, cols.length);
  }
});
