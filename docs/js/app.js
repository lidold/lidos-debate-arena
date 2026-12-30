// Controller: routing, events, timer ticking, file import and export.
import { html, $, $$, toast, dialog, confirmBox, saveFile, when, plural } from './ui.js';
import * as St from './store.js';
import { RUBRIC, LEAGUES, AWARDS, TECH_PENALTY, computeLeague, leaderboard, isNum } from './scoring.js';
import { drawRandom, drawRanked, randomInt } from './draw.js';
import * as T from './timer.js';
import { buildWorkbook, readWorkbook, planImport, MASTER_NAME } from './excel.js';
import * as A from './views/admin.js';
import { present } from './views/present.js';
import { rulesBody } from './rules.js';
import { shareData, encodeShare } from './share.js';

const store = St.createStore(localStorage, () => dialog({ title: 'This device could not save', body: 'The browser storage is full or blocked. Export a complete backup now so you do not lose this session.' }));
const app = $('#app');
const ui = { peek: false, shuffling: false };
let shot = null, lastBell = '', wake = null;

/* ---------- routing ---------- */
function route() {
  const [, view, id, a, b] = location.hash.split('/');
  const s = store.get(), cls = s.classes.find((c) => c.id === id);
  if (view === 'present' && cls && LEAGUES.includes(a)) return { view, cls, L: a, screen: ['arena', 'draw', 'results', 'awards'].includes(b) ? b : 'arena' };
  if (view === 'class' && cls) return { view, cls, tab: ['VN', 'EN', 'awards', 'setup'].includes(a) ? a : 'VN', L: LEAGUES.includes(a) ? a : 'VN' };
  return { view: view === 'settings' ? 'settings' : 'home' };
}
function render() {
  const s = store.get(), r = route();
  document.body.className = r.view === 'present' ? `presenting tone-${St.toneOf(s, r.cls.subject)}` : '';
  app.innerHTML = (r.view === 'present' ? present(s, r.cls, r.L, r.screen, ui) : r.view === 'class' ? A.classView(s, r.cls, r.tab, ui) : r.view === 'settings' ? A.settings(s, store.snapshots()) : A.home(s)).s;
  document.title = r.cls ? `${r.cls.code} | Lido's Debate Arena` : "Lido's Debate Arena";
  tick(); keepAwake(r.view === 'present');
}
store.subscribe(render);
addEventListener('hashchange', () => { ui.peek = false; ui.shuffling = false; ui.fresh = ''; shot = null; const d = $('#dialog'); if (d.open) d.close(); render(); scrollTo(0, 0); });
addEventListener('storage', (e) => { if (e.key === store.key) store.reload(); });

const edit = (fn, { dirty = true, silent = false } = {}) => { const { cls } = route(); store.update(() => fn(cls, store.get()), { dirty: dirty ? cls.trimesterId : null, silent }); };
const setTimer = (fn) => { const { L } = route(); shot = null; edit((c) => { c.timers[L] = fn(c.timers[L]); }, { dirty: false }); };

/* ---------- timer ---------- */
let audio;
function bell(times, freq = 880) {
  if (!store.get().settings.sound) return;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') audio.resume();
  for (let i = 0; i < times; i++) {
    const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * 0.45;
    o.frequency.value = freq; o.connect(g).connect(audio.destination);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.5, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
    o.start(at); o.stop(at + 0.45);
  }
}
function tick() {
  const s = store.get(), el = $('[data-timer]');
  if (el) {
    const [id, L] = el.dataset.timer.split('|'), t = s.classes.find((c) => c.id === id)?.timers[L];
    if (t) {
      const left = T.remaining(t), st = T.STAGES[t.stage], warn = s.settings.warnSecs, run = T.isRunning(t);
      $('[data-clock]', el).textContent = T.clock(left);
      const used = Math.min(1, T.elapsedMs(t) / (st.secs * 1000));
      $('.arc', el).setAttribute('stroke-dashoffset', String(Math.round(1000 * used)));
      el.classList.toggle('warn', left <= warn && left > 0); el.classList.toggle('over', left <= 0); el.classList.toggle('running', run);
      // Each bell rings once per stage run, and only as the moment passes, not on reload long afterwards.
      const mark = left <= 0 ? 'end' : left <= warn ? 'warn' : '', key = `${id}${L}${t.match}-${t.stage}-${mark}`;
      if (run && mark && key !== lastBell && (mark === 'end' ? left > -2 : left > warn - 2)) bell(mark === 'end' ? 3 : 1, mark === 'end' ? 660 : 880);
      lastBell = mark ? key : '';
    }
  }
  const out = $('[data-shot]');
  if (out && shot) {
    const left = Math.ceil((shot.end - Date.now()) / 1000);
    out.textContent = left > 0 ? `${left}` : 'Time';
    if (left <= 0 && !shot.rung) { shot.rung = true; bell(2, 1040); }
  }
}
setInterval(tick, 200);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); keepAwake(route().view === 'present'); } });
async function keepAwake(on) {
  try {
    if (on && !wake && navigator.wakeLock && !document.hidden) { wake = 'pending'; wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
    else if (!on && wake?.release) await wake.release();
  } catch { wake = null; }
}

/* ---------- Excel and backup ---------- */
let excelLib;
const loadExcel = () => (excelLib ??= new Promise((ok, no) => {
  const el = document.createElement('script'); el.src = 'vendor/exceljs.min.js';
  el.onload = () => ok(globalThis.ExcelJS); el.onerror = () => { excelLib = null; no(new Error('The Excel module did not load. Check your connection and try again.')); };
  document.head.append(el);
}));
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
const problem = (title, e) => dialog({ title, body: e.message });

async function exportResults(triId) {
  const s = store.get(), t = A.triOf(s, triId || undefined);
  const classes = s.classes.filter((c) => c.trimesterId === t.id);
  if (!classes.length) return toast('There are no classes to export in this trimester.');
  toast('Building the workbook…');
  const ExcelJS = await loadExcel();
  const wb = buildWorkbook(ExcelJS, { classes, trimesterName: () => (t.placeholder ? '' : t.name), motions: s.motions, exportInfo: { at: when(Date.now()), trimester: t.name } });
  const blob = new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const startedAt = Date.now(), name = `Debate_Arena_EXPORT_${t.name.replace(/[^\p{L}\p{N}]+/gu, '-')}_${stamp()}.xlsx`;
  if (!(await saveFile(blob, name))) return;
  store.update((x) => { x.meta.lastExportAt = startedAt; const y = A.triOf(x, t.id); if (y.dirtyAt <= startedAt) y.dirtyAt = null; });
  toast(`Exported a temporary copy: ${name}`);
}
async function backup() {
  const at = Date.now();
  if (!(await saveFile(new Blob([St.makeBackup(store.get())], { type: 'application/json' }), `Debate_Arena_BACKUP_${stamp()}.json`))) return;
  store.update((x) => { x.meta.lastBackupAt = at; });
  toast('Backup exported. It includes every trimester, draw and timer.');
}
const FIELD = { match: 'Match', position: 'Position', penalty: 'Penalty', votes: 'Votes', override: 'Rank override', comments: 'Comments', student: 'Student', group: 'Winner group', reason: 'Reason', reward: 'Reward', status: 'Status', ...Object.fromEntries(RUBRIC.map((c) => [c.key, c.label])) };
const list = (items, max = 12) => html`<ul>${items.slice(0, max).map((x) => html`<li>${x}</li>`)}${items.length > max ? html`<li>And ${items.length - max} more.</li>` : ''}</ul>`;

async function importWorkbook(file) {
  toast('Reading the workbook…');
  const parsed = await readWorkbook(await loadExcel(), await file.arrayBuffer());
  const base = store.get();
  let plan = planImport(base, parsed);
  const view = () => {
    const err = plan.issues.filter((i) => i.level === 'error'), warn = plan.issues.filter((i) => i.level === 'warning'), st = plan.stats;
    const line = (i) => `${i.where}${i.row ? ` row ${i.row}` : ''}: ${i.text}`;
    const over = plan.changes.filter((c) => c.from !== undefined && c.from !== null && c.from !== '');
    const roundName = (c) => base.settings.leagues[c.league]?.name;
    const say = (c) => `${[c.code, roundName(c), c.group, c.field ? FIELD[c.field] : c.what].filter(Boolean).join(', ')}: ${c.from === '' || c.from == null ? 'empty' : c.from} to ${c.to === '' || c.to == null ? 'empty' : c.to}`;
    return html`<p><strong>${file.name}</strong></p>
      ${parsed.isExport ? html`<p class="note warn">This is a temporary copy exported from the app, not ${MASTER_NAME}. Check that it is the version you want.</p>` : ''}
      ${parsed.fatal ? html`<p class="note warn">Nothing can be imported until this is fixed.</p>` : html`<ul class="stats"><li><b>${st.classesNew}</b> new classes</li><li><b>${st.results}</b> group results updated</li><li><b>${st.resultsSame}</b> already up to date</li><li><b>${st.awards}</b> awards updated</li><li><b>${st.motions}</b> motions</li></ul>`}
      ${err.length ? html`<h3>Skipped rows (${err.length})</h3>${list(err.map(line))}` : ''}${warn.length ? html`<h3>Please check (${warn.length})</h3>${list(warn.map(line))}` : ''}
      ${over.length ? html`<h3>App values this replaces (${over.length})</h3>${list(over.map(say))}` : ''}
      ${plan.kept.length ? html`<h3>Kept in the app because the workbook cell is blank (${plan.kept.length})</h3>${list(plan.kept.map((k) => `${[k.code, roundName(k), k.group, FIELD[k.field]].filter(Boolean).join(', ')}: ${k.value}`))}` : ''}`;
  };
  const yes = await dialog({
    title: 'Check this import', wide: true, body: html`<div data-plan>${view()}</div>${parsed.fatal ? '' : html`<label class="check"><input type="checkbox" data-exact><span>Match the workbook exactly: blank cells clear values in the app</span></label>`}`,
    buttons: parsed.fatal ? undefined : [{ label: 'Cancel', value: null }, { label: 'Import', value: true, kind: 'primary' }],
    onOpen(d) { const x = $('[data-exact]', d); if (x) x.onchange = () => { plan = planImport(base, parsed, { exact: x.checked }); $('[data-plan]', d).innerHTML = view().s; }; },
  });
  if (!yes) return;
  store.snapshot(`Before importing ${file.name}`);
  plan.next.meta.lastImportAt = Date.now(); plan.next.meta.lastImportFile = file.name;
  store.replace(plan.next);
  toast(`Imported. ${plural(plan.stats.results, 'group result')} updated.`);
}
async function restore(file) {
  const b = St.readBackup(await file.text()), n = b.state.classes.length;
  if (!(await confirmBox('Restore this backup?', html`<p><strong>${file.name}</strong>${b.exportedAt ? `, saved ${when(b.exportedAt)}` : ''}</p><p>It holds ${plural(n, 'class', 'classes')} in ${plural(b.state.trimesters.length, 'trimester')}. It replaces everything in the app on this device. You can undo this in Settings.</p>`, 'Restore', 'danger'))) return;
  store.snapshot(`Before restoring ${file.name}`);
  store.replace(b.state); location.hash = '#/'; toast('Backup restored.');
}
for (const [id, fn, title] of [['#file-xlsx', importWorkbook, 'This workbook could not be imported'], ['#file-json', restore, 'This backup could not be restored']]) {
  $(id).addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) try { await fn(f); } catch (x) { problem(title, x); } });
}

/* ---------- draws ---------- */
async function doDraw() {
  const { cls, L, view } = route();
  if (A.drawBlock(cls, L) || ui.shuffling) return;
  if (A.drawn(cls, L) && !(await confirmBox('Draw again?', 'The current pairs and positions will be replaced.', 'Draw again'))) return;
  const ids = St.activeGroups(cls).map((g) => g.id);
  const { seats, sitsOut } = L === 'VN' ? drawRandom(ids) : drawRanked(leaderboard(St.activeGroups(cls), cls.results.VN).rows.map((r) => r.id));
  const apply = () => { ui.shuffling = false; store.update(() => { for (const id of ids) cls.results[L][id] = { ...St.recordOf(cls, L, id), match: seats[id]?.match ?? null, position: seats[id]?.position ?? null }; }, { dirty: cls.trimesterId }); if (sitsOut) toast(`${cls.groups.find((g) => g.id === sitsOut).name} has no opponent: the number of groups is odd.`); };
  if (view !== 'present' || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();
  ui.shuffling = true; render(); setTimeout(apply, 1800);
}
async function editDraw() {
  const { cls, L } = route(), gs = St.activeGroups(cls), n = A.matchTotal(cls);
  const sel = (g, k, opts) => html`<select data-k="${k}" data-g="${g.id}" aria-label="${g.name} ${k}">${opts.map(([v, t]) => html`<option value="${v}" ${String(St.recordOf(cls, L, g.id)[k] ?? '') === String(v) ? html`selected` : ''}>${t}</option>`)}</select>`;
  const v = await dialog({
    title: 'Edit the draw', body: html`<ul class="rows">${gs.map((g) => html`<li><span>${g.name}</span><span class="row-buttons">${sel(g, 'match', [['', 'No match'], ...Array.from({ length: n }, (_, i) => [i + 1, `Match ${i + 1}`])])}${sel(g, 'position', [['', 'No position'], ['For', 'For'], ['Against', 'Against']])}</span></li>`)}</ul><p class="error" data-err></p>`,
    buttons: [{ label: 'Cancel', value: null }, { label: 'Save draw', value: true, kind: 'primary' }],
    read(d) {
      const out = {}; $$('select', d).forEach((x) => { (out[x.dataset.g] ??= {})[x.dataset.k] = x.value === '' ? null : x.dataset.k === 'match' ? Number(x.value) : x.value; });
      for (let m = 1; m <= n; m++) {
        const inM = Object.values(out).filter((o) => o.match === m);
        if (inM.length && (inM.length !== 2 || inM[0].position === inM[1].position)) { $('[data-err]', d).textContent = `Match ${m} needs exactly two groups, one For and one Against.`; return undefined; }
      }
      return out;
    },
  });
  if (v) edit((c) => { for (const [g, o] of Object.entries(v)) c.results[L][g] = { ...St.recordOf(c, L, g), ...o }; });
}

/* ---------- dialogs that ask for text ---------- */
const askText = (title, label, value = '', extra = '', ok = 'Save') => dialog({
  title, body: html`<label><span>${label}</span><input data-in value="${value}" autocomplete="off"></label>${extra}<p class="error" data-err></p>`,
  buttons: [{ label: 'Cancel', value: null }, { label: ok, value: true, kind: 'primary' }],
  read(d) { const t = $('[data-in]', d).value.trim(); if (!t) { $('[data-err]', d).textContent = 'Please fill this in.'; return undefined; } return { text: t, ticked: !!$('[data-tick]', d)?.checked, choice: $('[data-choice]', d)?.value }; },
});

const setMotion = (m) => { const { L } = route(); edit((c) => { c.motions[L][c.timers[L].match] = m; }, { dirty: false }); };
const wording = (m, L) => (L === 'VN' ? m.vi || m.en : m.en || m.vi);

/* ---------- links for students ---------- */
const studentUrl = () => new URL('student.html', location.href).href;
function linkBox(title, body, url) {
  return dialog({
    title, body: html`${body}<label><span>Link</span><input data-link value="${url}" readonly></label>
      <div class="actions"><button class="btn primary" data-copy>Copy link</button>${navigator.maxTouchPoints > 1 && navigator.share ? html`<button class="btn" data-send>Share</button>` : ''}<a class="btn" href="${url}" target="_blank" rel="noopener">See it as a student</a></div><p class="note" data-done hidden></p>`,
    onOpen(d) {
      const done = (t) => { const p = $('[data-done]', d); p.textContent = t; p.hidden = false; }, input = $('[data-link]', d);
      $('[data-copy]', d).onclick = async () => { try { await navigator.clipboard.writeText(url); done('Link copied.'); } catch { input.focus(); input.select(); done('The link is selected. Copy it from here.'); } };
      const send = $('[data-send]', d); if (send) send.onclick = () => navigator.share({ title: "Lido's Debate Arena", url }).catch(() => {});
    },
  });
}

/* ---------- actions ---------- */
const actions = {
  upload: () => $('#file-xlsx').click(), restore: () => $('#file-json').click(), backup,
  export: (d) => exportResults(d.id),
  async 'add-class'() {
    const s = store.get();
    const v = await askText('Add a class', 'Class ID', '', html`<label><span>Subject</span><select data-choice>${s.settings.subjects.map((x) => html`<option>${x.code}</option>`)}</select></label>`, 'Add class');
    if (!v) return;
    if (St.findClass(s, v.text, s.currentTrimesterId)) return problem('That class already exists', new Error(`${v.text} is already in ${A.triOf(s).name}.`));
    store.update((x) => x.classes.push(St.makeClass(x, { code: v.text, subject: v.choice ?? '' })), { dirty: s.currentTrimesterId });
  },
  present() { const { cls, L } = route(); document.documentElement.requestFullscreen?.().catch(() => {}); location.hash = `#/present/${cls.id}/${L}/arena`; },
  'present-exit'() { const { cls, L } = route(); if (document.fullscreenElement) document.exitFullscreen(); location.hash = `#/class/${cls.id}/${L}`; },
  'student-link': () => linkBox('Student page', html`<p>Rules, roles, scoring and awards. It has no lecturer tools and no class data, so you can share it at any time.</p>`, studentUrl()),
  'share-results'() {
    const { cls } = route(), d = shareData(store.get(), cls);
    if (!d) return toast('Reveal a leaderboard to students first.');
    const has = [...d.rounds.map((r) => `${r.name}: places, scores and match results`), ...(d.awards.length ? [`Group awards: ${d.awards.map((a) => AWARDS.find((x) => x.key === a.key).name).join(', ')}`] : [])];
    linkBox(`Share results for ${cls.code}`, html`<ul>${has.map((x) => html`<li>${x}</li>`)}</ul>
      <p>The link shows group names, never student names, comments or motions. If you typed student names as group names, change those first.</p>
      <p class="note warn">Anyone with the link can open it, and you cannot take it back. It is a snapshot: share a new link after later changes.</p>`, `${studentUrl()}#r=${encodeShare(d)}`);
  },
  rules() { const { L } = route(); dialog({ title: 'Debate rules', wide: true, body: rulesBody(L) }); },
  draw: doDraw, 'draw-edit': editDraw,
  'timer-toggle'() { audio ??= new AudioContext(); audio.resume(); setTimer((t) => (T.isRunning(t) ? T.pause(t) : T.start(t))); },
  'timer-reset': () => setTimer(T.reset), 'stage-prev': () => setTimer((t) => T.goStage(t, t.stage - 1)), 'stage-next': () => setTimer((t) => T.goStage(t, t.stage + 1)),
  'stage-go': (d) => setTimer((t) => T.goStage(t, Number(d.i))),
  async 'match-go'(d) {
    const { cls, L } = route(), t = cls.timers[L], n = Number(d.i);
    if (n === t.match) return;
    if ((T.isRunning(t) || t.elapsed || t.stage) && !(await confirmBox('Change match?', 'The timer goes back to the start of the new match.', 'Change match'))) return;
    ui.peek = false; setTimer((x) => T.goMatch(x, n));
  },
  shot(d) { audio ??= new AudioContext(); audio.resume(); shot = { end: Date.now() + T.SHOTS[d.k] * 1000, rung: false }; tick(); },
  'motion-random'() {
    const { cls, L } = route(), used = Object.values(cls.motions[L]).map((m) => m.motionId);
    const pool = A.motionsFor(store.get(), cls, L).filter((m) => !used.includes(A.motionKey(m)));
    if (!pool.length) return toast('Every motion in the bank is already used in this round.');
    const m = pool[randomInt(pool.length)]; ui.peek = false;
    setMotion({ motionId: A.motionKey(m), text: wording(m, L), revealed: false });
  },
  async 'motion-type'() { const { cls, L } = route(); const v = await askText('Type a motion', 'Motion wording', cls.motions[L][cls.timers[L].match]?.text ?? ''); if (v) setMotion({ motionId: '', text: v.text, revealed: false }); },
  'motion-peek'() { ui.peek = !ui.peek; render(); },
  'motion-reveal'() { const { cls, L } = route(), m = cls.motions[L][cls.timers[L].match]; if (m) setMotion({ ...m, revealed: !m.revealed }); },
  'tech-penalty'(d) { const i = $(`[data-score="penalty"][data-g="${d.g}"]`); i.value = TECH_PENALTY; saveScore(i); },
  'reveal-league'() { const { L } = route(); edit((c) => { c.reveal[L] = !c.reveal[L]; }, { dirty: false }); },
  'reveal-awards': () => edit((c) => { c.reveal.awards = !c.reveal.awards; }, { dirty: false }),
  'reveal-prize': (d) => { ui.fresh = d.a; edit((c) => { const w = c.awards[d.a]; if (w.status === 'Confirmed') w.revealed = true; }, { dirty: false }); bell(2, 1320); },
  'use-suggestion': (d) => edit((c) => { Object.assign(c.awards[d.a], { group: d.g, revealed: false }); }),
  'confirm-award'(d) {
    const { cls } = route(), a = AWARDS.find((x) => x.key === d.a), w = cls.awards[d.a];
    if (w.status !== 'Confirmed' && !(a.kind === 'student' ? w.student : w.group)) return toast(a.kind === 'student' ? 'Enter the student name first.' : 'Choose the winner group first.');
    edit((c) => { const x = c.awards[d.a]; x.status = x.status === 'Confirmed' ? 'Pending' : 'Confirmed'; x.revealed = false; });
  },
  'archive-class': () => edit((c) => { c.status = c.status === 'active' ? 'archived' : 'active'; }),
  async 'reset-class'() { const { cls } = route(); if (await confirmBox(`Reset ${cls.code}?`, 'The draw, scores, timers and awards are cleared. A copy stays under Earlier records.', 'Reset competition', 'danger')) { edit((c) => St.resetClass(c)); toast('Reset. The earlier record is kept.'); } },
  async 'restore-history'(d) { if (await confirmBox('Restore this record?', 'It becomes the live competition. What is live now is kept as an earlier record.', 'Restore')) edit((c) => St.restoreHistory(c, d.id)); },
  async 'add-subject'() { const v = await askText('Add a subject', 'Subject code'); if (v) store.update((s) => St.ensureSubject(s, v.text)); },
  async 'tri-new'() {
    const s = store.get(), cur = A.triOf(s);
    const v = await askText('Create a new trimester', 'Trimester name', '', html`<label class="check"><input type="checkbox" data-tick checked><span>Copy the active classes from ${cur.name}, without any results</span></label>`, 'Create');
    if (!v) return;
    if (s.trimesters.some((t) => t.name.toLowerCase() === v.text.toLowerCase())) return problem('That name is taken', new Error('Choose a different trimester name.'));
    store.update((x) => { const t = St.createTrimester(x, v.text, v.ticked ? cur.id : null); t.dirtyAt = Date.now(); }); toast(`${v.text} is open. ${cur.name} is unchanged.`);
  },
  'tri-open': (d) => { store.update((s) => { s.currentTrimesterId = d.id; }); toast('Trimester opened.'); },
  'tri-archive': (d) => store.update((s) => { const t = A.triOf(s, d.id); t.status = t.status === 'archived' ? 'active' : 'archived'; }),
  async 'tri-rename'(d) {
    const s = store.get(), t = A.triOf(s, d.id), v = await askText('Rename trimester', 'Trimester name', t.name); if (!v) return;
    if (s.trimesters.some((x) => x.id !== t.id && x.name.toLowerCase() === v.text.toLowerCase())) return problem('That name is taken', new Error('Choose a different trimester name.'));
    store.update((x) => { const y = A.triOf(x, d.id); y.name = v.text; y.placeholder = false; }, { dirty: d.id });
  },
  async undo(d) {
    const x = store.snapshots()[d.i];
    if (x && await confirmBox('Go back to this version?', html`<p>${x.label}, ${when(x.at)}. The version you have now is kept in the undo list.</p>`, 'Go back')) { store.snapshot('Before an undo'); store.replace(x.state); toast('Earlier version restored.'); }
  },
};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  try { await actions[b.dataset.act]?.(b.dataset); } catch (x) { console.error(x); problem('That did not work', x); }
});

/* ---------- typed values ---------- */
const parse = (v) => { const t = v.trim(); return t === '' ? null : /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : NaN; };
const LIMITS = { ...Object.fromEntries(RUBRIC.map((c) => [c.key, [0, c.max]])), penalty: [0, 100], votes: [0, 100000, true], override: [1, St.MAX_GROUPS, true] };
function saveScore(el) {
  const { cls, L } = route(), k = el.dataset.score, g = el.dataset.g, err = $(`[data-err="${g}"]`);
  let v = el.value;
  if (k !== 'comments') {
    v = parse(v); const [min, max, whole] = LIMITS[k];
    if (v !== null && (!isNum(v) || v < min || v > max || (whole && !Number.isInteger(v)))) { el.setAttribute('aria-invalid', 'true'); err.textContent = `${FIELD[k]} must be ${whole ? 'a whole number' : 'a number'} from ${min} to ${max}. This box was not saved.`; return; }
  }
  el.removeAttribute('aria-invalid'); err.textContent = '';
  // Saved without a full redraw so tabbing between boxes keeps its place.
  edit((c) => { c.results[L][g] = { ...St.recordOf(c, L, g), [k]: v }; }, { silent: true });
  const calc = computeLeague(St.activeGroups(cls), cls.results[L]).byGroup;
  $$('[data-out]').forEach((o) => { const [f, id] = o.dataset.out.split('|'); o.textContent = calc[id][f] ?? '–'; });
  $('[data-part="board"]').innerHTML = A.board(store.get(), cls, L).s;
  const chip = $('.sync .chip'); chip.className = 'chip warn'; chip.textContent = 'Changes not exported yet';
}
document.addEventListener('change', (e) => {
  const el = e.target, d = el.dataset, s = store.get();
  if (d.score) return saveScore(el);
  if (d.change === 'motion-pick') { const { L } = route(), m = s.motions.find((x) => A.motionKey(x) === el.value); ui.peek = false; return setMotion(m ? { motionId: el.value, text: wording(m, L), revealed: false } : { motionId: '', text: '', revealed: false }); }
  if (d.award) return edit((c) => { const w = c.awards[d.a]; w[d.award] = el.value.trim(); if (d.award === 'group' || d.award === 'student') { w.status = 'Pending'; w.revealed = false; } });
  if (d.group) { const { cls } = route(), n = el.value.trim(); if (!n || cls.groups.some((g) => g.id !== d.group && g.name.toLowerCase() === n.toLowerCase())) { toast('Group names must be filled in and different.'); return render(); } return edit((c) => { c.groups.find((g) => g.id === d.group).name = n; }); }
  if (d.class) return classField(d.class, el.value.trim());
  if (d.tone) return store.update((x) => { x.settings.subjects[d.tone].tone = el.value; });
  if (d.set) {
    const v = parse(el.value), k = d.set;
    if ((/^session|warnSecs/.test(k)) && !(isNum(v) && Number.isInteger(v))) { toast('Use a whole number.'); return render(); }
    if (/^name/.test(k) && !el.value.trim()) return render();
    store.update((x) => { const S = x.settings; if (k === 'sound') S.sound = el.checked; else if (k === 'warnSecs' || k === 'defaultGroups') S[k] = v; else if (k.startsWith('name')) S.leagues[k.slice(4)].name = el.value.trim(); else S.leagues[k.slice(7)].session = v; });
    toast('Saved.');
  }
});
function classField(k, v) {
  const { cls } = route(), s = store.get();
  const fail = (t) => { render(); $('[data-err="class"]').textContent = t; };
  const clash = (code, tri) => { const f = St.findClass(s, code, tri); return f && f.id !== cls.id; };
  if (k === 'code' && !v) return fail('A class needs a Class ID.');
  if ((k === 'code' && clash(v, cls.trimesterId)) || (k === 'trimesterId' && clash(cls.code, v))) return fail('Another class in that trimester already has this Class ID.');
  const n = parse(v);
  if (k.startsWith('session') && n !== null && !(Number.isInteger(n) && n > 0)) return fail('A session is a whole number, or empty.');
  const old = cls.trimesterId;
  store.update((x) => {
    if (k.startsWith('session')) cls.sessions[k.slice(7)] = n; else if (k === 'groupCount') cls.groupCount = n; else cls[k] = v;
    if (k === 'subject') St.ensureSubject(x, v);
    A.triOf(x, old).dirtyAt = Date.now();
  }, { dirty: cls.trimesterId });
  toast('Saved.');
}
document.addEventListener('keydown', (e) => {
  const r = route();
  if (r.view !== 'present' || r.screen !== 'arena' || $('#dialog').open || e.target.closest('button,input,a')) return;
  const act = { ' ': 'timer-toggle', ArrowRight: 'stage-next', ArrowLeft: 'stage-prev' }[e.key];
  if (act) { e.preventDefault(); actions[act](); }
});

render();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
