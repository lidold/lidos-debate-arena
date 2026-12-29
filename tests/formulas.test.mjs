// Evaluates the real workbook formulas with a small independent interpreter and
// compares them with the app's own scoring. Covers the functions the workbook uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ExcelJS, rec } from './helpers.mjs';
import { initialState, makeClass } from '../docs/js/store.js';
import { buildWorkbook } from '../docs/js/excel.js';
import { computeLeague } from '../docs/js/scoring.js';

function evaluator(ws) {
  const memo = new Map(), colN = (s) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  const get = (c, r) => {
    const k = `${c},${r}`; if (memo.has(k)) return memo.get(k);
    const v = ws.getRow(r).getCell(c).value;
    const out = v && typeof v === 'object' && 'formula' in v ? run(v.formula) : v ?? null;
    memo.set(k, out); return out;
  };
  const crit = (v, c) => {
    const m = typeof c === 'string' && /^>=(.+)$/.exec(c);
    if (m) return typeof v === 'number' && v >= Number(m[1]);
    return typeof c === 'string' ? String(v ?? '').toLowerCase() === c.toLowerCase() : v === c;
  };
  const mask = (a) => { const n = a[0].length, ok = new Array(n).fill(true); for (let i = 0; i < a.length; i += 2) for (let j = 0; j < n; j++) ok[j] &&= crit(a[i][j], a[i + 1]); return ok; };
  const nums = (a) => a.flat().filter((x) => typeof x === 'number');
  const F = {
    COUNT: (...a) => nums(a).length, SUM: (...a) => nums(a).reduce((x, y) => x + y, 0), MAX: (...a) => Math.max(...nums(a)), N: (x) => (typeof x === 'number' ? x : 0),
    ROUND: (x, d) => { const s = Number((Math.abs(x) * 10 ** d).toPrecision(15)); return (Math.sign(x) * Math.floor(s + 0.5)) / 10 ** d; },
    AND: (...a) => a.every(Boolean), OR: (...a) => a.some(Boolean),
    COUNTIFS: (...a) => mask(a).filter(Boolean).length, SUMIFS: (v, ...a) => mask(a).reduce((t, ok, i) => t + (ok && typeof v[i] === 'number' ? v[i] : 0), 0),
  };
  function run(src) {
    const tk = src.match(/"[^"]*"|\$?[A-Z]+\$?\d+|[A-Z]+(?=\()|\d+(?:\.\d+)?|<>|>=|<=|[-+*/(),:<>=]/g); let i = 0;
    const eat = (t) => { assert.equal(tk[i], t, `near ${tk.slice(i, i + 4).join('')}`); i++; };
    const lev = [['=', '<>', '<', '>', '<=', '>='], ['+', '-'], ['*', '/']];
    const strict = (x) => { if (x === null) return 0; if (typeof x !== 'number') throw new Error(`#VALUE! in ${src}`); return x; };
    const eq = (a, b) => (a === null && b === '') || (b === null && a === '') || a === b;
    const op = { '=': eq, '<>': (a, b) => !eq(a, b), '<': (a, b) => strict(a) < strict(b), '>': (a, b) => strict(a) > strict(b), '+': (a, b) => strict(a) + strict(b), '-': (a, b) => strict(a) - strict(b), '*': (a, b) => strict(a) * strict(b), '/': (a, b) => strict(a) / strict(b) };
    // Parses to thunks so IF only evaluates the branch it takes, as Excel does.
    const bin = (l) => { if (l === 3) return atom(); let a = bin(l + 1); while (lev[l].includes(tk[i])) { const o = op[tk[i++]], x = a, y = bin(l + 1); a = () => o(x(), y()); } return a; };
    const atom = () => {
      const t = tk[i++];
      if (t[0] === '"') return () => t.slice(1, -1);
      if (/^\d/.test(t)) return () => Number(t);
      if (t === '(') { const e = bin(0); eat(')'); return e; }
      if (tk[i] === '(') { i++; const a = []; while (tk[i] !== ')') { a.push(bin(0)); if (tk[i] === ',') i++; } eat(')'); if (t === 'IF') return () => (a[0]() ? a[1]() : a[2]()); assert.ok(F[t], `unknown function ${t}`); return () => F[t](...a.map((f) => f())); }
      const ref = (x) => { const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(x); return [colN(m[1]), Number(m[2])]; };
      const [c1, r1] = ref(t);
      if (tk[i] === ':') { i++; const [c2, r2] = ref(tk[i++]); return () => { const o = []; for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) o.push(get(c, r)); return o; }; }
      return () => get(c1, r1);
    };
    const e = bin(0); assert.equal(i, tk.length, `unparsed: ${tk.slice(i).join('')}`); return e();
  }
  return (addr) => { const m = /^([A-Z]+)(\d+)$/.exec(addr); return get(colN(m[1]), Number(m[2])); };
}

test('workbook formulas agree with the app on 360 randomised group results', () => {
  const R = (n) => Math.floor(Math.random() * n), some = (p, v) => (Math.random() < p ? v : null);
  const seen = new Set();
  for (let round = 0; round < 10; round++) {
    const s = initialState();
    for (const code of ['AA1', 'AA2', 'BB1']) {
      const c = makeClass(s, { code, subject: 'X' }); s.classes.push(c);
      for (const L of ['VN', 'EN']) for (let g = 0; g < 6; g++) {
        const tie = Math.random() < 0.3;
        const sc = tie ? [20, 20, 20, 8, 8] : [15 + R(61) / 4, 10 + R(31) / 2, 10 + R(16), 4 + R(7), some(0.93, 4 + R(7))];
        c.results[L][`g${g + 1}`] = rec(sc, { match: some(0.95, Math.floor(g / 2) + 1), position: g % 2 ? 'For' : 'Against', votes: some(0.8, tie ? 5 : R(30)), penalty: some(0.2, 10), override: some(0.5, 1 + R(6)) });
      }
    }
    const ws = buildWorkbook(ExcelJS, { classes: s.classes, trimesterName: () => 'T' }).getWorksheet('Group Results');
    const at = evaluator(ws); let row = 2;
    for (const c of s.classes) for (const L of ['VN', 'EN']) {
      const app = computeLeague(c.groups.slice(0, 6), c.results[L]).byGroup;
      for (let g = 1; g <= 6; g++, row++) {
        const got = ['L', 'N', 'O', 'P'].map((k) => { const v = at(k + row); return v === '' ? null : v; });
        const x = app[`g${g}`]; seen.add(x.result);
        assert.deepEqual(got, [x.lecturer, x.share, x.final, x.result], `row ${row}`);
      }
    }
    assert.equal(at('L200'), ''); assert.equal(at('P200'), '');
  }
  assert.deepEqual([...seen].map(String).sort(), ['Lose', 'Tie', 'Win', 'null']);
});
