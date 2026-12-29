import { createRequire } from 'node:module';
export const ExcelJS = createRequire(import.meta.url)('../docs/vendor/exceljs.min.js');
import { initialState, makeClass } from '../docs/js/store.js';
export const rec = (scores, extra = {}) => { const [analysis, evidence, rebuttal, structure, delivery] = scores; return { match: null, position: null, analysis, evidence, rebuttal, structure, delivery, penalty: null, votes: null, override: null, comments: '', ...extra }; };
export const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
// Invented class and names only.
export function sample() {
  const s = initialState();
  const c = makeClass(s, { code: 'TST1', subject: 'DEMO' });
  s.classes.push(c);
  const S = [[28, 22, 20, 8, 9], [20, 20, 20, 8, 8], [25, 20, 21, 9, 7.5], [18, 15, 16, 6, 7], [22, 19, 18, 7, 8], [15, 14, 15, 5, 6]];
  S.forEach((x, i) => { c.results.VN[`g${i + 1}`] = rec(x, { match: Math.floor(i / 2) + 1, position: i % 2 ? 'Against' : 'For', votes: i % 2 ? 7 : 11, penalty: i === 2 ? 10 : null }); });
  return { s, c };
}
