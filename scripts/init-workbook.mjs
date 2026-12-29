// One-off: initialises a master workbook that holds only headings.
// Usage: node scripts/init-workbook.mjs <workbook.xlsx> <classes.json> [motions.json]
// classes.json: [{"code","subject","trimester","groupCount","VN","EN"}]. Keep both JSON files outside the repository.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { buildWorkbook } from '../docs/js/excel.js';
import { initialState, makeClass } from '../docs/js/store.js';

const ExcelJS = createRequire(import.meta.url)('../docs/vendor/exceljs.min.js');
const [file, classesFile, motionsFile] = process.argv.slice(2);
if (!file || !classesFile) { console.error('Usage: node scripts/init-workbook.mjs <workbook.xlsx> <classes.json> [motions.json]'); process.exit(1); }

const original = fs.readFileSync(file);
const old = new ExcelJS.Workbook();
await old.xlsx.load(original);
for (const name of ['Classes', 'Group Results', 'Awards']) {
  const ws = old.getWorksheet(name);
  for (let r = 2; ws && r <= ws.rowCount; r++) if (ws.getRow(r).getCell(1).value !== null) { console.error(`"${name}" already holds data in row ${r}. Nothing was changed.`); process.exit(1); }
}
const dir = path.join(path.dirname(file), 'backups');
fs.mkdirSync(dir, { recursive: true });
const backup = path.join(dir, `Debate_League_Results_original_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.xlsx`);
fs.writeFileSync(backup, original, { flag: 'wx' });

const state = initialState(), names = new Map();
for (const c of JSON.parse(fs.readFileSync(classesFile, 'utf8'))) {
  const cls = makeClass(state, { code: c.code, subject: c.subject ?? '', groupCount: c.groupCount ?? 6, sessions: { VN: c.VN ?? null, EN: c.EN ?? null } });
  names.set(cls.id, c.trimester ?? ''); state.classes.push(cls);
}
const wb = buildWorkbook(ExcelJS, { classes: state.classes, trimesterName: (c) => names.get(c.id), motions: motionsFile ? JSON.parse(fs.readFileSync(motionsFile, 'utf8')) : [] });

// Every original cell must survive unchanged before the file is replaced.
const lost = [];
old.eachSheet((ws) => ws.eachRow((row) => row.eachCell((cell) => { if (cell.value !== null && wb.getWorksheet(ws.name)?.getCell(cell.address).value !== cell.value) lost.push(`${ws.name}!${cell.address}`); })));
if (lost.length) { console.error('These original cells would change, so nothing was written:', lost); process.exit(1); }
const tmp = `${file}.tmp`;
fs.writeFileSync(tmp, Buffer.from(await wb.xlsx.writeBuffer()));
fs.renameSync(tmp, file);
console.log('Backup:', backup, '\nInitialised:', file);
