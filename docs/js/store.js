// Application state, persistence, undo snapshots, backup and trimester logic. No DOM.
import { LEAGUES, AWARDS, RUBRIC, emptyRecord, isNum } from './scoring.js';
import { newTimer, STAGES } from './timer.js';

export const APP_ID = 'lidos-debate-arena';
export const SCHEMA = 2;
export const MAX_GROUPS = 12;
export const TONES = ['pink', 'mint', 'lavender', 'peach', 'sky', 'butter'];
const KEY = `${APP_ID}/state`, UNDO = `${APP_ID}/undo`;

export const uid = (p) => `${p}_${globalThis.crypto.randomUUID()}`;
const str = (v, max = 500) => (v === null || v === undefined ? '' : String(v).slice(0, max));
const numOr = (v, d = null) => (isNum(v) ? v : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v) => (Array.isArray(v) ? v : []);

const emptyAward = () => ({ group: '', student: '', reason: '', reward: '', status: 'Pending', revealed: false });
export const blankCompetition = () => ({
  results: { VN: {}, EN: {} },
  awards: Object.fromEntries(AWARDS.map((a) => [a.key, emptyAward()])),
  reveal: { VN: false, EN: false, awards: false },
  timers: { VN: newTimer(), EN: newTimer() },
  motions: { VN: {}, EN: {} },
});

export function initialState() {
  const t = { id: uid('tri'), name: 'Current trimester', status: 'active', placeholder: true, createdAt: Date.now(), dirtyAt: null };
  return {
    schema: SCHEMA,
    settings: {
      leagues: { VN: { name: 'Round 1', session: 4 }, EN: { name: 'Round 2', session: 9 } },
      defaultGroups: 6,
      subjects: [{ code: 'FMA', tone: 'pink' }, { code: 'IBA', tone: 'mint' }, { code: 'MR', tone: 'lavender' }],
      warnSecs: 30, sound: true,
    },
    trimesters: [t], currentTrimesterId: t.id, classes: [], motions: [],
    meta: { lastImportAt: null, lastImportFile: '', lastExportAt: null, lastBackupAt: null },
  };
}

export function makeClass(state, { code, subject = '', trimesterId = state.currentTrimesterId, groupCount, sessions, status = 'active' }) {
  const n = Math.min(MAX_GROUPS, Math.max(2, groupCount ?? state.settings.defaultGroups));
  const L = state.settings.leagues;
  return {
    id: uid('cls'), trimesterId, code: code.trim(), subject: subject.trim(), status, groupCount: n,
    groups: Array.from({ length: MAX_GROUPS }, (_, i) => ({ id: `g${i + 1}`, name: `Group ${i + 1}` })),
    sessions: sessions ?? { VN: L.VN.session, EN: L.EN.session },
    ...blankCompetition(), history: [],
  };
}
export const activeGroups = (cls) => cls.groups.slice(0, cls.groupCount);
export const recordOf = (cls, league, gid) => cls.results[league][gid] ?? emptyRecord();
export const hasData = (rec) => !!rec && [...RUBRIC.map((c) => c.key), 'penalty', 'votes', 'override'].some((k) => isNum(rec[k]));
export const findClass = (state, code, trimesterId) =>
  state.classes.find((c) => c.trimesterId === trimesterId && c.code.toLowerCase() === code.trim().toLowerCase());
export const toneOf = (state, subject) => state.settings.subjects.find((s) => s.code === subject)?.tone ?? 'butter';
export function ensureSubject(state, code) {
  if (!code || state.settings.subjects.some((s) => s.code === code)) return;
  const used = state.settings.subjects.map((s) => s.tone);
  state.settings.subjects.push({ code, tone: TONES.find((t) => !used.includes(t)) ?? TONES[state.settings.subjects.length % TONES.length] });
}

/** Moves current results into the class history, then starts a clean competition. */
export function resetClass(cls, label = 'Reset') {
  const { results, awards, reveal, timers, motions } = cls;
  cls.history.unshift({ id: uid('his'), at: Date.now(), label, groupCount: cls.groupCount, results, awards, reveal, timers, motions });
  Object.assign(cls, blankCompetition());
}
/** Swaps a historical record back in; what was live goes to history first. */
export function restoreHistory(cls, historyId) {
  const i = cls.history.findIndex((h) => h.id === historyId);
  if (i < 0) return false;
  const [h] = cls.history.splice(i, 1);
  resetClass(cls, 'Replaced by a restored record');
  for (const k of ['results', 'awards', 'reveal', 'timers', 'motions', 'groupCount']) cls[k] = h[k];
  return true;
}
export function createTrimester(state, name, copyFromId = null) {
  const t = { id: uid('tri'), name: name.trim(), status: 'active', placeholder: false, createdAt: Date.now(), dirtyAt: null };
  state.trimesters.push(t);
  if (copyFromId) {
    for (const c of state.classes.filter((x) => x.trimesterId === copyFromId && x.status === 'active')) {
      state.classes.push(makeClass(state, { code: c.code, subject: c.subject, trimesterId: t.id, groupCount: c.groupCount, sessions: { ...c.sessions } }));
    }
  }
  state.currentTrimesterId = t.id;
  return t;
}

/* ---------- validation of anything read from disk or storage ---------- */
function cleanRecord(r) {
  r = obj(r);
  const out = emptyRecord();
  for (const c of RUBRIC) if (isNum(r[c.key]) && r[c.key] >= 0 && r[c.key] <= c.max) out[c.key] = r[c.key];
  for (const k of ['match', 'penalty', 'votes', 'override']) if (isNum(r[k]) && r[k] >= 0) out[k] = r[k];
  out.position = oneOf(r.position, ['For', 'Against'], null);
  out.comments = str(r.comments, 5000);
  return out;
}
function cleanCompetition(c) {
  c = obj(c);
  const out = blankCompetition();
  for (const L of LEAGUES) {
    for (const [g, r] of Object.entries(obj(obj(c.results)[L]))) if (/^g\d{1,2}$/.test(g)) out.results[L][g] = cleanRecord(r);
    out.reveal[L] = obj(c.reveal)[L] === true;
    const t = obj(obj(c.timers)[L]);
    out.timers[L] = { match: Math.max(1, Math.trunc(numOr(t.match, 1))), stage: Math.min(STAGES.length - 1, Math.max(0, Math.trunc(numOr(t.stage, 0)))), startedAt: numOr(t.startedAt), elapsed: Math.max(0, numOr(t.elapsed, 0)) };
    for (const [m, v] of Object.entries(obj(obj(c.motions)[L]))) if (/^\d+$/.test(m)) out.motions[L][m] = { motionId: str(obj(v).motionId, 80), text: str(obj(v).text, 1000), revealed: obj(v).revealed === true };
  }
  out.reveal.awards = obj(c.reveal).awards === true;
  for (const a of AWARDS) {
    const v = obj(obj(c.awards)[a.key]);
    out.awards[a.key] = { group: str(v.group, 10), student: str(v.student, 200), reason: str(v.reason, 2000), reward: str(v.reward, 200), status: oneOf(v.status, ['Pending', 'Confirmed'], 'Pending'), revealed: v.revealed === true };
  }
  return out;
}
export function normalise(raw) {
  raw = obj(raw);
  const base = initialState();
  const s = obj(raw.settings);
  const settings = base.settings;
  for (const L of LEAGUES) {
    const l = { ...obj(obj(s.leagues)[L]) };
    // Schema 1 used the old brief's names. Names the lecturer typed are kept.
    if (!(raw.schema >= 2) && l.name === { VN: 'Vietnamese League', EN: 'English League' }[L]) l.name = '';
    settings.leagues[L] = { name: str(l.name, 80) || settings.leagues[L].name, session: 'session' in l ? numOr(l.session) : settings.leagues[L].session };
  }
  settings.defaultGroups = Math.min(MAX_GROUPS, Math.max(2, Math.trunc(numOr(s.defaultGroups, 6))));
  if (Array.isArray(s.subjects)) settings.subjects = s.subjects.map((x) => ({ code: str(obj(x).code, 40), tone: oneOf(obj(x).tone, TONES, 'butter') })).filter((x) => x.code);
  settings.warnSecs = Math.max(0, numOr(s.warnSecs, 30));
  settings.sound = s.sound !== false;

  const trimesters = arr(raw.trimesters).map(obj).filter((t) => t.id).map((t) => ({
    id: str(t.id, 80), name: str(t.name, 80) || 'Untitled', status: oneOf(t.status, ['active', 'archived'], 'active'),
    placeholder: t.placeholder === true, createdAt: numOr(t.createdAt, Date.now()), dirtyAt: numOr(t.dirtyAt),
  }));
  if (!trimesters.length) trimesters.push(...base.trimesters);
  const triIds = new Set(trimesters.map((t) => t.id));
  const classes = arr(raw.classes).map(obj).filter((c) => c.id && c.code && triIds.has(c.trimesterId)).map((c) => ({
    id: str(c.id, 80), trimesterId: c.trimesterId, code: str(c.code, 40), subject: str(c.subject, 40),
    status: oneOf(c.status, ['active', 'archived'], 'active'),
    groupCount: Math.min(MAX_GROUPS, Math.max(2, Math.trunc(numOr(c.groupCount, 6)))),
    groups: Array.from({ length: MAX_GROUPS }, (_, i) => ({ id: `g${i + 1}`, name: str(obj(arr(c.groups)[i]).name, 60) || `Group ${i + 1}` })),
    sessions: { VN: numOr(obj(c.sessions).VN), EN: numOr(obj(c.sessions).EN) },
    ...cleanCompetition(c),
    history: arr(c.history).map(obj).map((h) => ({ id: str(h.id, 80) || uid('his'), at: numOr(h.at, 0), label: str(h.label, 120), groupCount: Math.min(MAX_GROUPS, Math.max(2, Math.trunc(numOr(h.groupCount, 6)))), ...cleanCompetition(h) })),
  }));
  const m = obj(raw.meta);
  return {
    schema: SCHEMA, settings, trimesters,
    currentTrimesterId: triIds.has(raw.currentTrimesterId) ? raw.currentTrimesterId : trimesters[0].id,
    classes,
    motions: arr(raw.motions).map(obj).filter((x) => x.id).map((x) => ({ id: str(x.id, 80), subject: str(x.subject, 40), league: oneOf(x.league, LEAGUES, 'VN'), set: str(x.set, 40), level: str(x.level, 40), title: str(x.title, 200), en: str(x.en, 1000), vi: str(x.vi, 1000) })),
    meta: { lastImportAt: numOr(m.lastImportAt), lastImportFile: str(m.lastImportFile, 200), lastExportAt: numOr(m.lastExportAt), lastBackupAt: numOr(m.lastBackupAt) },
  };
}

/* ---------- backup ---------- */
export const makeBackup = (state) => JSON.stringify({ app: APP_ID, schema: SCHEMA, exportedAt: Date.now(), state }, null, 1);
export function readBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not a readable backup. Choose a Debate_Arena_BACKUP file ending in .json.'); }
  if (data?.app !== APP_ID || !data.state) throw new Error("This JSON file is not a Lido's Debate Arena backup.");
  if (!(data.schema <= SCHEMA)) throw new Error('This backup comes from a newer version of the app. Reload the app, then try again.');
  return { exportedAt: numOr(data.exportedAt), state: normalise(data.state) };
}

/* ---------- store ---------- */
export function createStore(storage, onError = () => {}) {
  const listeners = new Set();
  const read = (k) => { try { return JSON.parse(storage.getItem(k)); } catch { return null; } };
  const saved = read(KEY);
  let state = saved ? normalise(saved) : initialState();
  const save = () => {
    try { storage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) {
      // Undo copies are expendable; the live state is not.
      try { storage.removeItem(UNDO); storage.setItem(KEY, JSON.stringify(state)); return true; } catch { onError(e); return false; }
    }
  };
  const emit = (why) => listeners.forEach((f) => f(state, why));
  return {
    get: () => state,
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    /** dirty: trimester id whose workbook data changed. silent: persist without re-rendering. */
    update(fn, { dirty = null, silent = false } = {}) {
      fn(state);
      if (dirty) { const t = state.trimesters.find((x) => x.id === dirty); if (t) t.dirtyAt = Date.now(); }
      save();
      if (!silent) emit('update');
    },
    replace(next) { state = normalise(next); save(); emit('replace'); },
    reload() { const s = read(KEY); if (s) { state = normalise(s); emit('remote'); } },
    snapshot(label) {
      const list = [{ at: Date.now(), label, state }, ...(read(UNDO) ?? [])].slice(0, 3);
      try { storage.setItem(UNDO, JSON.stringify(list)); return true; } catch { return false; }
    },
    snapshots: () => read(UNDO) ?? [],
    key: KEY,
  };
}
