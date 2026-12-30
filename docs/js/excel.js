// Workbook structure, export and import. ExcelJS is passed in, so this runs in the browser and in Node.
import { RUBRIC, LEAGUES, AWARDS, WEIGHTS, computeLeague, isNum, round2, emptyRecord } from './scoring.js';
import { MAX_GROUPS, activeGroups, recordOf, makeClass, findClass, ensureSubject, uid } from './store.js';

export const MASTER_NAME = 'Debate_League_Results.xlsx';
const FONT = 'Aptos';
const C = { plum: 'FF5B416B', input: 'FFFFF8E1', calc: 'FFECE4F7', headIn: 'FFF8C8DC', headCalc: 'FFDCC6F7', line: 'FFE6DAEC', ok: 'FFD5F0E0', no: 'FFF0EDF2', tie: 'FFFFE3A8' };

const CLASS_COLS = [
  ['code', 'Class ID', 14], ['subject', 'Subject', 12], ['trimester', 'Trimester', 20], ['groupCount', 'Number of Groups', 19],
  ['VN', 'VN League Session', 20], ['EN', 'EN League Session', 20], ['status', 'Status (Active or Archived)', 28],
];
const RESULT_COLS = [
  ['code', 'Class ID', 12], ['league', 'League (VN or EN)', 13], ['group', 'Group Name', 14], ['match', 'Match Number', 11], ['position', 'Position (For or Against)', 14],
  ['analysis', 'Analytical Reasoning (maximum 30)', 15], ['evidence', 'Evidence & FMA Application (maximum 25)', 17], ['rebuttal', 'Rebuttal & Cross-examination (maximum 25)', 18],
  ['structure', 'Argument Structure (maximum 10)', 15], ['delivery', 'Delivery & Professionalism (maximum 10)', 17], ['penalty', 'Penalty Points', 11],
  ['lecturer', 'Lecturer Score', 12, 'calc'], ['votes', 'Audience Vote Count', 12], ['share', 'Audience Vote Share (%)', 14, 'calc'], ['final', 'Final Match Score', 12, 'calc'],
  ['result', 'Match Result (Win or Lose)', 14, 'calc'], ['override', 'Rank Override (optional)', 14], ['comments', 'Lecturer Comments (optional)', 44],
];
const AWARD_COLS = [
  ['code', 'Class ID', 12], ['category', 'Award Category', 24], ['group', 'Winner Group', 16], ['student', 'Winner Student Name', 28],
  ['reason', 'Award Reason', 44], ['reward', 'Cupcake Reward', 20], ['status', 'Award Status (Pending or Confirmed)', 22],
];
const MOTION_COLS = [
  ['id', 'Motion ID', 12], ['subject', 'Subject', 11], ['league', 'League (VN or EN)', 13], ['set', 'Set', 8], ['level', 'Difficulty', 14],
  ['title', 'Short Title', 34], ['en', 'Motion (English)', 70], ['vi', 'Motion (Vietnamese)', 70],
];

/* ================= export ================= */

const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const col = (i) => { let s = ''; for (let n = i; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const L_OF = Object.fromEntries(RESULT_COLS.map(([k], i) => [k, col(i + 1)]));

function addSheet(wb, title, tableName, cols, rows, { freeze = 1, wrap = [], locked = false } = {}) {
  const ws = wb.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1, xSplit: freeze }] });
  ws.addTable({
    name: tableName, ref: 'A1', headerRow: true, style: { theme: null, showRowStripes: false },
    columns: cols.map(([, name]) => ({ name, filterButton: true })),
    rows: rows.map((r) => cols.map(([k]) => r[k] ?? null)),
  });
  cols.forEach(([, , width], i) => { ws.getColumn(i + 1).width = width; });
  const head = ws.getRow(1);
  head.height = 48;
  const line = { style: 'thin', color: { argb: C.line } };
  cols.forEach(([, , , kind], i) => {
    const h = head.getCell(i + 1);
    h.font = { name: FONT, size: 11, bold: true, color: { argb: C.plum } };
    h.fill = fill(kind === 'calc' ? C.headCalc : C.headIn);
    h.alignment = { vertical: 'middle', wrapText: true };
    h.border = { bottom: { style: 'medium', color: { argb: C.plum } } };
  });
  rows.forEach((_, r) => cols.forEach(([k, , , kind], i) => {
    const cell = ws.getCell(r + 2, i + 1);
    cell.font = { name: FONT, size: 11, italic: kind === 'calc', color: { argb: kind === 'calc' ? C.plum : 'FF2E2433' } };
    cell.fill = fill(kind === 'calc' ? C.calc : C.input);
    cell.border = { top: line, left: line, bottom: line, right: line };
    cell.alignment = { vertical: 'top', wrapText: wrap.includes(k) };
    if (locked) cell.protection = { locked: kind === 'calc' };
  }));
  return ws;
}
// One rule per range. Set cell by cell, ExcelJS writes overlapping ranges, which Excel may offer to repair.
const validate = (ws, column, last, rule) => ws.dataValidations.add(`${column}2:${column}${last}`, { allowBlank: true, showErrorMessage: true, ...rule });
const listRule = (formula, what, errorStyle = 'stop') => ({ type: 'list', formulae: [formula], errorStyle, errorTitle: what, error: `Please choose ${what} from the list.` });
const numRule = (type, min, max, what) => ({ type, operator: 'between', formulae: [min, max], errorStyle: 'stop', errorTitle: what, error: `${what} must be ${type === 'whole' ? 'a whole number' : 'a number'} from ${min} to ${max}. Leave it blank if it is not scored yet.` });

/** Formulas for one Group Results row. Blank stays blank, never zero. */
export function resultFormulas(r, last) {
  const k = L_OF, c = (x) => `${k[x]}${r}`, R = (x) => `$${k[x]}$2:$${k[x]}$${last}`;
  const same = `${R('code')},${c('code')},${R('league')},${c('league')},${R('match')},${c('match')}`;
  const sumV = `SUMIFS(${R('votes')},${same})`, opp = `ROUND(SUMIFS(${R('final')},${same})-${c('final')},2)`, oppRank = `(SUMIFS(${R('override')},${same})-${c('override')})`;
  return {
    lecturer: `IF(COUNT(${c('analysis')}:${c('delivery')})=5,MAX(0,ROUND(SUM(${c('analysis')}:${c('delivery')})-N(${c('penalty')}),2)),"")`,
    share: `IF(OR(${c('code')}="",${c('match')}="",${c('votes')}=""),"",IF(AND(COUNTIFS(${same})=2,COUNTIFS(${same},${R('votes')},">=0")=2,${sumV}>0),ROUND(100*${c('votes')}/${sumV},2),""))`,
    final: `IF(${c('lecturer')}="","",IF(${c('share')}="",${c('lecturer')},ROUND(${WEIGHTS.lecturer}*${c('lecturer')}+${WEIGHTS.audience}*${c('share')},2)))`,
    result: `IF(OR(${c('final')}="",${c('match')}=""),"",IF(OR(COUNTIFS(${same})<>2,COUNTIFS(${same},${R('final')},">=0")<>2),"",IF(${c('final')}>${opp},"Win",IF(${c('final')}<${opp},"Lose",IF(COUNTIFS(${same},${R('override')},">=1")<>2,"Tie",IF(${c('override')}<${oppRank},"Win",IF(${c('override')}>${oppRank},"Lose","Tie")))))))`,
  };
}

const GUIDE = [
  'How to use this workbook',
  'Cream cells are for you to fill in. Lavender cells calculate themselves.',
  'Add a class: type its Class ID in the first empty row of this sheet. Then add its rows in Group Results.',
  'Leave a score blank until it is marked. Blank is never counted as zero.',
  'Lecturer Score = the five rubric scores minus penalty points.',
  'Final Match Score = 85% Lecturer Score + 15% Audience Vote Share. With no valid votes, it is the Lecturer Score.',
  'Audience votes: enter the count for both groups in the match. The share is worked out for you.',
  'Rank Override: gives a group a fixed place. In a tied match, the lower number wins.',
  'Group Results is protected without a password: Review > Unprotect Sheet.',
  'VN means Round 1 and EN means Round 2. "Evidence & FMA Application" is the Evidence and analytics application criterion, for every subject.',
];

/**
 * state-shaped input: classes (with results and awards), a trimester-name lookup and motions.
 * exportInfo marks a temporary copy; leave it out only for the master workbook.
 */
export function buildWorkbook(ExcelJS, { classes, trimesterName, motions = [], exportInfo = null }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Lido's Debate Arena";
  wb.calcProperties.fullCalcOnLoad = true;

  const classRows = classes.map((c) => ({ code: c.code, subject: c.subject || null, trimester: trimesterName(c) || null, groupCount: c.groupCount, VN: c.sessions.VN, EN: c.sessions.EN, status: c.status === 'archived' ? 'Archived' : 'Active' }));
  const wsC = addSheet(wb, 'Classes', 'ClassesTable', CLASS_COLS, classRows.length ? classRows : [{}]);
  validate(wsC, 'D', 61, numRule('whole', 2, MAX_GROUPS, 'Number of Groups'));
  for (const c of ['E', 'F']) validate(wsC, c, 61, numRule('whole', 1, 60, 'Session'));
  validate(wsC, 'G', 61, listRule('"Active,Archived"', 'Active or Archived'));
  wsC.getColumn('I').width = 92;
  GUIDE.forEach((t, i) => { const x = wsC.getCell(`I${i + 1}`); x.value = t; x.font = { name: FONT, size: 11, bold: i === 0, color: { argb: C.plum } }; x.alignment = { vertical: 'middle', wrapText: true }; });

  const rows = [];
  for (const c of classes) for (const league of LEAGUES) {
    const calc = computeLeague(activeGroups(c), c.results[league]).byGroup;
    for (const g of activeGroups(c)) rows.push({ ...recordOf(c, league, g.id), code: c.code, league, group: g.name, calc: calc[g.id] });
  }
  const capacity = Math.max(300, rows.length + 60);
  while (rows.length < capacity) rows.push({ calc: {} });
  const last = capacity + 1;
  rows.forEach((r, i) => {
    const f = resultFormulas(i + 2, last);
    for (const k of ['lecturer', 'share', 'final', 'result']) r[k] = { formula: f[k], result: r.calc[k] ?? '' };
    if (!r.comments) r.comments = null;
  });
  const wsR = addSheet(wb, 'Group Results', 'GroupResultsTable', RESULT_COLS, rows, { freeze: 3, wrap: ['comments'], locked: true });
  const V = (k, rule) => validate(wsR, L_OF[k], last, rule);
  const classList = 'OFFSET(Classes!$A$2,0,0,MAX(1,COUNTA(Classes!$A$2:$A$61)),1)';
  V('code', listRule(classList, 'a Class ID'));
  V('league', listRule('"VN,EN"', 'VN or EN'));
  const groupList = `"${Array.from({ length: MAX_GROUPS }, (_, i) => `Group ${i + 1}`).join(',')}"`;
  // A warning, not a block, because groups can be renamed in the app.
  V('group', listRule(groupList, 'a group', 'warning'));
  V('match', numRule('whole', 1, MAX_GROUPS / 2, 'Match Number'));
  V('position', listRule('"For,Against"', 'For or Against'));
  for (const c of RUBRIC) V(c.key, numRule('decimal', 0, c.max, c.label));
  V('penalty', numRule('decimal', 0, 100, 'Penalty Points'));
  V('votes', numRule('whole', 0, 100000, 'Audience Vote Count'));
  V('override', numRule('whole', 1, MAX_GROUPS, 'Rank Override'));
  for (const k of ['lecturer', 'share', 'final']) for (let r = 2; r <= last; r++) wsR.getCell(`${L_OF[k]}${r}`).numFmt = '0.00';
  const rc = L_OF.result;
  wsR.addConditionalFormatting({ ref: `${rc}2:${rc}${last}`, rules: [['Win', C.ok], ['Lose', C.no], ['Tie', C.tie]].map(([w, argb], i) => ({ type: 'expression', priority: i + 1, formulae: [`$${rc}2="${w}"`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb } }, font: { bold: w !== 'Lose' } } })) });
  wsR.protect('', { selectLockedCells: true, selectUnlockedCells: true, autoFilter: true, sort: true, formatColumns: true, formatRows: true, formatCells: true });

  const awardRows = [];
  for (const c of classes) for (const a of AWARDS) {
    const w = c.awards[a.key];
    awardRows.push({ code: c.code, category: a.name, group: c.groups.find((g) => g.id === w.group)?.name ?? null, student: w.student || null, reason: w.reason || null, reward: w.reward || null, status: w.status });
  }
  const wsA = addSheet(wb, 'Awards', 'AwardsTable', AWARD_COLS, awardRows.length ? awardRows : [{}], { freeze: 2, wrap: ['reason'] });
  const aLast = Math.max(301, awardRows.length + 61);
  ['Award categories:', ...AWARDS.map((a) => a.name)].forEach((t, i) => { const x = wsA.getCell(`K${i + 2}`); x.value = t; x.font = { name: FONT, size: 11, bold: i === 0, color: { argb: C.plum } }; });
  wsA.getColumn('K').width = 24;
  validate(wsA, 'A', aLast, listRule(classList, 'a Class ID'));
  validate(wsA, 'B', aLast, listRule('$K$3:$K$8', 'an award category'));
  validate(wsA, 'C', aLast, listRule(groupList, 'a group', 'warning'));
  validate(wsA, 'G', aLast, listRule('"Pending,Confirmed"', 'Pending or Confirmed'));

  const wsM = addSheet(wb, 'Motion Bank', 'MotionBankTable', MOTION_COLS, motions.length ? motions : [{}], { wrap: ['title', 'en', 'vi'] });
  validate(wsM, 'C', Math.max(101, motions.length + 61), listRule('"VN,EN"', 'VN or EN'));

  if (exportInfo) {
    const ws = wb.addWorksheet('Export Info', { properties: { tabColor: { argb: 'FFF2A65A' } } });
    ws.getColumn(1).width = 26; ws.getColumn(2).width = 80;
    [['TEMPORARY EXPORTED COPY', `This is not your master workbook. The master is ${MASTER_NAME}.`], ['Exported at', exportInfo.at], ['Trimester', exportInfo.trimester], ['To make it the master', `Check it, then save it over ${MASTER_NAME}. Delete other copies.`]]
      .forEach((r) => { ws.addRow(r).font = { name: FONT, size: 12, color: { argb: C.plum } }; });
    ws.getRow(1).font = { name: FONT, size: 14, bold: true, color: { argb: 'FFB3541E' } };
  }
  return wb;
}

/* ================= import: read ================= */

const clean = (s) => String(s ?? '').normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const headKey = (s) => clean(s).replace(/\([^)]*\)/g, '').trim().toLowerCase();
function cellValue(cell) {
  let v = cell?.value;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('formula' in v || 'sharedFormula' in v) v = v.result ?? null;
    if (v && typeof v === 'object') {
      if (v.richText) v = v.richText.map((t) => t.text).join('');
      else if (v.error) return { error: v.error };
      else if ('text' in v) v = typeof v.text === 'object' ? (v.text?.richText ?? []).map((t) => t.text).join('') : v.text;
      else if (!(v instanceof Date)) v = null;
    }
  }
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') { v = clean(v); return v === '' ? null : v; }
  return v;
}
function readSheet(wb, title, cols, issues, required = true) {
  const ws = wb.worksheets.find((w) => clean(w.name).toLowerCase() === title.toLowerCase());
  if (!ws) { if (required) issues.push({ level: 'error', where: title, text: `The worksheet "${title}" is missing.` }); return []; }
  const pos = {};
  ws.getRow(1).eachCell((cell, i) => { const h = headKey(cellValue(cell)); const c = cols.find(([k, name]) => headKey(name) === h && !(k in pos)); if (c) pos[c[0]] = i; });
  // Lets a non-FMA workbook rename the evidence column for its own subject.
  if (cols === RESULT_COLS && !pos.evidence) ws.getRow(1).eachCell((cell, i) => { if (headKey(cellValue(cell)).startsWith('evidence')) pos.evidence = i; });
  const missing = cols.filter(([k]) => !(k in pos)).map(([, n]) => n);
  if (missing.length) issues.push({ level: 'error', where: title, text: `Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Restore the original heading${missing.length > 1 ? 's' : ''}.` });
  const out = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r), rec = { row: r };
    for (const [k] of cols) rec[k] = pos[k] ? cellValue(row.getCell(pos[k])) : null;
    out.push(rec);
  }
  return out;
}
export async function readWorkbook(ExcelJS, buffer) {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buffer); } catch { throw new Error('This file could not be opened as an Excel workbook. Choose an .xlsx file, not .xls, .numbers or a file that is still downloading from iCloud.'); }
  const issues = [];
  const parsed = {
    classes: readSheet(wb, 'Classes', CLASS_COLS, issues), results: readSheet(wb, 'Group Results', RESULT_COLS, issues),
    awards: readSheet(wb, 'Awards', AWARD_COLS, issues), motions: readSheet(wb, 'Motion Bank', MOTION_COLS, issues, false),
    issues, isExport: wb.worksheets.some((w) => w.name === 'Export Info'),
  };
  // A blank Motion Bank sheet is normal, not a missing-column fault.
  if (!parsed.motions.length) parsed.issues = issues.filter((i) => i.where !== 'Motion Bank');
  parsed.fatal = parsed.issues.length > 0;
  return parsed;
}

/* ================= import: plan ================= */

function num(v, { min = 0, max = Infinity, whole = false, label }) {
  if (v === null) return { value: null };
  if (typeof v === 'object') return { error: `${label} contains an Excel error.` };
  let n = v;
  if (typeof v === 'string') n = /^-?\d+([.,]\d+)?$/.test(v) ? Number(v.replace(',', '.')) : NaN;
  if (typeof n !== 'number' || !Number.isFinite(n)) return { error: `${label} is "${v}", which is not a number.` };
  if (whole && !Number.isInteger(n)) return { error: `${label} is ${n}, but it must be a whole number.` };
  if (n < min || n > max) return { error: `${label} is ${n}, outside ${min} to ${max === Infinity ? 'any higher number' : max}.` };
  return { value: n };
}
const text = (v) => (v === null || typeof v === 'object' ? '' : String(v));
const parseLeague = (v) => { const t = text(v).toLowerCase(); return /^(vn|vietnamese( league)?|round 1)$/.test(t) ? 'VN' : /^(en|english( league)?|round 2)$/.test(t) ? 'EN' : null; };
const same = (a, b) => (a ?? null) === (b ?? null) || (a === '' && b == null) || (b === '' && a == null);

/**
 * Works out what an upload would do, without touching the live state.
 * exact=false: blank cells never erase app data. exact=true: the workbook wins, blanks included.
 */
export function planImport(state, parsed, { exact = false } = {}) {
  const next = structuredClone(state);
  const issues = [...parsed.issues], changes = [], kept = [];
  const stats = { classesNew: 0, results: 0, resultsSame: 0, awards: 0, motions: 0, skipped: 0 };
  const err = (where, row, t) => { issues.push({ level: 'error', where, row, text: t }); stats.skipped++; };
  const warn = (where, row, t) => issues.push({ level: 'warning', where, row, text: t });
  if (parsed.fatal) return { next: state, issues, changes, kept, stats, touched: [] };

  // --- Classes, resolved to a trimester
  const triByName = (n) => next.trimesters.find((t) => t.name.toLowerCase() === n.toLowerCase());
  const names = [...new Set(parsed.classes.map((r) => text(r.trimester)).filter(Boolean))];
  const placeholder = next.trimesters.find((t) => t.placeholder);
  if (placeholder && names.length === 1 && !triByName(names[0])) { placeholder.name = names[0]; placeholder.placeholder = false; }
  const byCode = new Map(), seen = new Set(), touched = new Set();
  for (const r of parsed.classes) {
    const code = text(r.code);
    if (!code) { if (CLASS_COLS.some(([k]) => r[k] !== null)) err('Classes', r.row, 'Class ID is blank.'); continue; }
    const groups = num(r.groupCount, { min: 2, max: MAX_GROUPS, whole: true, label: 'Number of Groups' });
    const sv = num(r.VN, { min: 1, whole: true, label: 'VN League Session' }), se = num(r.EN, { min: 1, whole: true, label: 'EN League Session' });
    const st = text(r.status).toLowerCase();
    const bad = groups.error || sv.error || se.error || (st && !['active', 'archived'].includes(st) && `Status is "${r.status}". Use Active or Archived.`);
    if (bad) { err('Classes', r.row, `${code}: ${bad}`); continue; }
    const tName = text(r.trimester);
    let tri = tName ? triByName(tName) : next.trimesters.find((t) => t.id === next.currentTrimesterId);
    if (!tri) { tri = { id: uid('tri'), name: tName, status: 'active', placeholder: false, createdAt: Date.now(), dirtyAt: null }; next.trimesters.push(tri); }
    const key = `${tri.id}|${code.toLowerCase()}`;
    if (seen.has(key)) { err('Classes', r.row, `${code} is listed twice for ${tri.name}.`); continue; }
    seen.add(key);
    let cls = findClass(next, code, tri.id);
    const status = st || null;
    if (!cls) {
      cls = makeClass(next, { code, subject: text(r.subject), trimesterId: tri.id, groupCount: groups.value ?? undefined, sessions: { VN: sv.value, EN: se.value }, status: status ?? 'active' });
      next.classes.push(cls); stats.classesNew++;
      changes.push({ code, what: 'New class', to: tri.name });
    } else {
      const set = (label, a, b, apply) => { if (b !== null && b !== '' && a !== b) { changes.push({ code, what: label, from: a, to: b }); apply(b); } };
      set('Subject', cls.subject, text(r.subject), (v) => { cls.subject = v; });
      set('Number of groups', cls.groupCount, groups.value, (v) => {
        const lost = cls.groups.slice(v, cls.groupCount).some((g) => LEAGUES.some((L) => cls.results[L][g.id]?.match != null || RUBRIC.some((c) => isNum(cls.results[L][g.id]?.[c.key]))));
        if (lost) warn('Classes', r.row, `${code}: fewer groups hides existing results of the removed groups. They come back if you raise the number again.`);
        cls.groupCount = v;
      });
      set('Round 1 session', cls.sessions.VN, sv.value, (v) => { cls.sessions.VN = v; });
      set('Round 2 session', cls.sessions.EN, se.value, (v) => { cls.sessions.EN = v; });
      set('Status', cls.status, status, (v) => { cls.status = v; });
    }
    ensureSubject(next, cls.subject);
    const k = code.toLowerCase(), prev = byCode.get(k);
    // Result rows carry no trimester, so the one active class with that ID receives them.
    if (!prev || (prev.status === 'archived' && cls.status === 'active')) byCode.set(k, cls);
    else if (prev.status === cls.status) byCode.set(k, Object.assign(Object.create(null), { ambiguous: true, status: cls.status }));
  }
  const classFor = (sheet, r) => {
    const code = text(r.code);
    if (!code) { err(sheet, r.row, 'Class ID is blank.'); return null; }
    const c = byCode.get(code.toLowerCase()) ?? findClass(next, code, next.currentTrimesterId);
    if (!c) { err(sheet, r.row, `${code} is not listed in the Classes sheet.`); return null; }
    if (c.ambiguous) { err(sheet, r.row, `${code} appears in two trimesters with the same status. Archive the old one in the Classes sheet.`); return null; }
    return c;
  };
  const groupFor = (cls, name) => {
    const n = name.toLowerCase(), list = activeGroups(cls);
    return list.find((g) => g.name.toLowerCase() === n) ?? list.find((g) => g.id === `g${/^(?:group )?(\d+)$/.exec(n)?.[1]}`);
  };

  // --- Group Results
  const done = new Set(), leagues = new Map(), excelCalc = [];
  const inputs = [...RUBRIC.map((c) => [c.key, { max: c.max, label: c.label }]), ['match', { min: 1, max: MAX_GROUPS / 2, whole: true, label: 'Match Number' }], ['penalty', { max: 100, label: 'Penalty Points' }], ['votes', { whole: true, label: 'Audience Vote Count' }], ['override', { min: 1, max: MAX_GROUPS, whole: true, label: 'Rank Override' }]];
  for (const r of parsed.results) {
    const filled = [...inputs.map(([k]) => k), 'position', 'comments'].some((k) => r[k] !== null);
    if (!filled && (r.code === null || !r.group)) { if (r.code || r.league || r.group) warn('Group Results', r.row, 'Incomplete row, nothing to import.'); continue; }
    const cls = classFor('Group Results', r); if (!cls) continue;
    const league = parseLeague(r.league);
    if (!league) { err('Group Results', r.row, `${cls.code}: League is "${text(r.league) || 'blank'}". Use VN or EN.`); continue; }
    const g = groupFor(cls, text(r.group));
    if (!g) { err('Group Results', r.row, `${cls.code} ${league}: "${text(r.group) || 'blank'}" is not one of its ${cls.groupCount} groups.`); continue; }
    const key = `${cls.id}|${league}|${g.id}`;
    if (done.has(key)) { err('Group Results', r.row, `${cls.code} ${league} ${g.name} appears more than once. The first row was used.`); continue; }
    done.add(key);
    const got = {}, bad = [];
    for (const [k, o] of inputs) { const v = num(r[k], o); if (v.error) bad.push(v.error); else got[k] = v.value; }
    const p = text(r.position).toLowerCase();
    if (p && !['for', 'against'].includes(p)) bad.push(`Position is "${r.position}". Use For or Against.`);
    got.position = p === 'for' ? 'For' : p === 'against' ? 'Against' : null;
    got.comments = text(r.comments);
    if (bad.length) { err('Group Results', r.row, `${cls.code} ${league} ${g.name}: ${bad.join(' ')}`); continue; }
    const before = cls.results[league][g.id] ?? emptyRecord(), after = { ...before };
    let changed = false;
    for (const k of Object.keys(emptyRecord())) {
      const blank = got[k] === null || got[k] === '';
      if (same(before[k], got[k])) continue;
      if (blank && !exact) { kept.push({ code: cls.code, league, group: g.name, field: k, value: before[k] }); continue; }
      after[k] = got[k]; changed = true;
      changes.push({ code: cls.code, league, group: g.name, field: k, from: before[k], to: got[k] });
    }
    touched.add(cls.id);
    if (changed) { cls.results[league][g.id] = after; stats.results++; } else if (filled) stats.resultsSame++;
    leagues.set(`${cls.id}|${league}`, [cls, league]);
    excelCalc.push({ cls, league, g, r });
  }

  // --- Independent recalculation against what Excel shows
  const calcs = new Map([...leagues].map(([k, [cls, L]]) => [k, computeLeague(activeGroups(cls), cls.results[L])]));
  for (const { cls, league, g, r } of excelCalc) {
    const mine = calcs.get(`${cls.id}|${league}`).byGroup[g.id];
    for (const [k, label] of [['lecturer', 'Lecturer Score'], ['final', 'Final Match Score']]) {
      if (isNum(r[k]) && isNum(mine[k]) && Math.abs(round2(r[k]) - mine[k]) > 0.011) warn('Group Results', r.row, `${cls.code} ${league} ${g.name}: ${label} shows ${round2(r[k])} in Excel but recalculates to ${mine[k]}. The recalculated score is used.`);
    }
  }
  for (const [k, [cls, league]] of leagues) for (const m of calcs.get(k).matches) {
    const label = `${cls.code} ${league} Match ${m.number}`;
    if (!m.valid) warn('Group Results', null, `${label} has ${m.groups.length} group${m.groups.length === 1 ? '' : 's'}. A match needs exactly 2.`);
    else {
      const [a, b] = m.groups.map((id) => cls.results[league][id]);
      if (a.position && a.position === b.position) warn('Group Results', null, `${label}: both groups are "${a.position}".`);
      if ((a.votes === null) !== (b.votes === null)) warn('Group Results', null, `${label}: only one group has an audience vote count, so votes are ignored. Enter 0 if a group received none.`);
      if (m.tie) warn('Group Results', null, `${label} is tied. Give both groups a different Rank Override to resolve it.`);
    }
  }

  // --- Awards
  const doneA = new Set();
  for (const r of parsed.awards) {
    const filled = r.group !== null || r.student !== null || r.reason !== null || r.reward !== null || text(r.status).toLowerCase() === 'confirmed';
    if (!filled && !(exact && r.code && r.category)) continue;
    const cls = classFor('Awards', r); if (!cls) continue;
    const a = AWARDS.find((x) => x.name.toLowerCase() === text(r.category).toLowerCase());
    if (!a) { err('Awards', r.row, `${cls.code}: "${text(r.category) || 'blank'}" is not an award category.`); continue; }
    if (doneA.has(cls.id + a.key)) { err('Awards', r.row, `${cls.code} ${a.name} appears more than once. The first row was used.`); continue; }
    doneA.add(cls.id + a.key);
    const g = r.group === null ? null : groupFor(cls, text(r.group));
    if (r.group !== null && !g) { err('Awards', r.row, `${cls.code} ${a.name}: "${text(r.group)}" is not one of its groups.`); continue; }
    const st = text(r.status).toLowerCase();
    if (st && !['pending', 'confirmed'].includes(st)) { err('Awards', r.row, `${cls.code} ${a.name}: Status is "${r.status}". Use Pending or Confirmed.`); continue; }
    const before = cls.awards[a.key], after = { ...before };
    const got = { group: g?.id ?? '', student: text(r.student), reason: text(r.reason), reward: text(r.reward), status: st === 'confirmed' ? 'Confirmed' : st === 'pending' ? 'Pending' : '' };
    let changed = false;
    for (const k of Object.keys(got)) {
      if (same(before[k], got[k])) continue;
      if (got[k] === '' && (!exact || k === 'status')) { if (before[k]) kept.push({ code: cls.code, group: a.name, field: k, value: before[k] }); continue; }
      after[k] = got[k]; changed = true;
      const show = (v) => (k === 'group' ? cls.groups.find((x) => x.id === v)?.name ?? '' : v);
      changes.push({ code: cls.code, group: a.name, field: k, from: show(before[k]), to: show(got[k]) });
    }
    if (after.status === 'Confirmed' && !(a.kind === 'student' ? after.student : after.group)) {
      after.status = 'Pending';
      warn('Awards', r.row, `${cls.code} ${a.name} is Confirmed without a ${a.kind === 'student' ? 'student name' : 'winner group'}, so it stays Pending.`);
      changed = Object.keys(got).some((k) => !same(before[k], after[k]));
    }
    if (changed) {
      if (after.group !== before.group || after.student !== before.student || after.status !== 'Confirmed') after.revealed = false;
      cls.awards[a.key] = after; stats.awards++;
    }
    touched.add(cls.id);
  }

  // --- Motions
  const bank = exact && parsed.motions.some((r) => r.id) ? [] : [...next.motions];
  const seenM = new Set();
  for (const r of parsed.motions) {
    const id = text(r.id);
    if (!id && !r.en && !r.vi) continue;
    const league = parseLeague(r.league);
    if (!id || !league || !(r.en || r.vi)) { err('Motion Bank', r.row, 'A motion needs a Motion ID, a league (VN or EN) and its wording.'); continue; }
    const m = { id, subject: text(r.subject), league, set: text(r.set), level: text(r.level), title: text(r.title), en: text(r.en), vi: text(r.vi) };
    const mk = `${m.subject}|${id}`.toLowerCase();
    if (seenM.has(mk)) { err('Motion Bank', r.row, `Motion ${id} appears twice.`); continue; }
    seenM.add(mk);
    const i = bank.findIndex((x) => `${x.subject}|${x.id}`.toLowerCase() === mk);
    if (JSON.stringify(state.motions.find((x) => `${x.subject}|${x.id}`.toLowerCase() === mk)) !== JSON.stringify(m)) stats.motions++;
    if (i >= 0) bank[i] = m; else bank.push(m);
  }
  next.motions = bank;

  // Follow the workbook when it belongs to another trimester.
  const inFile = next.classes.filter((c) => seen.has(`${c.trimesterId}|${c.code.toLowerCase()}`) && c.status === 'active');
  if (inFile.length && !inFile.some((c) => c.trimesterId === next.currentTrimesterId)) next.currentTrimesterId = inFile[0].trimesterId;

  // A trimester matches the workbook only if every one of its classes was in it and nothing was kept back.
  for (const t of next.trimesters) {
    const mine = next.classes.filter((c) => c.trimesterId === t.id);
    if (mine.length && !kept.length && !stats.skipped && mine.every((c) => seen.has(`${t.id}|${c.code.toLowerCase()}`))) t.dirtyAt = null;
  }
  return { next, issues, changes, kept, stats, touched: [...touched] };
}
