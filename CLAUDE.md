# Lido's Debate Arena

Reusable classroom debate league: draws, timer, projection, leaderboards, awards. Static site, no build step, no server. Tagline: Be bold. Be kind.

## Architecture
`docs/` is the published site (GitHub Pages, `main` branch, `/docs`).
- `js/scoring.js`: rubric, scores, match results, leaderboard, award suggestions. Pure.
- `js/draw.js`, `js/timer.js`: random draws, English pairing, 10 timed stages. Pure.
- `js/store.js`: state shape, validation (`normalise`), localStorage, undo copies, backup, trimesters, reset with history. No DOM.
- `js/excel.js`: `buildWorkbook` makes both the master and the exports, so their structure cannot drift. `readWorkbook` then `planImport` (pure; returns the next state plus a change report).
- `js/views/admin.js`, `js/views/present.js`: HTML for lecturer and student screens. `js/app.js`: routing, events, files. `js/rules.js`: student rules text and its HTML.
- `student.html` + `js/student.js`: public student page (rules, plus results from a link). It must never import `store.js`, `app.js` or `views/`. `js/share.js` packs revealed results into the part of the address after `#r=`: an allow-list of fields, no student names, comments, votes or motions. Bump its `VERSION` if the packed shape changes.
- `vendor/exceljs.min.js` 4.4.0 (MIT), loaded only when needed. `sw.js`: network-first offline copy; add new files to its list.

## Data
State: `settings`, `trimesters[]`, `classes[]`, `motions[]`, `meta`. Classes and trimesters use random internal ids, so a Class ID can repeat across trimesters. A class holds `results[VN|EN][g1..g12]` (scores plus match and position), `awards`, `reveal` flags, `timers`, `motions`, `history`.

## Business rules (official brief: `Debate_Brief_30Dec26.docx`, private)
- The brief is written for every subject, and its two leagues are now Round 1 and Round 2. Code and workbook keep the codes VN (Round 1) and EN (Round 2). Never show "Vietnamese League" or "English League" on screen.
- Lecturer Score = five rubric scores minus penalty, floor 0. Any blank component means no score. Blank is never zero.
- Final = 85% lecturer + 15% audience vote share, both 0 to 100. The master prompt said 70% + 15%; the brief is official and sums to 100. No valid votes (both counts needed, total above 0): lecturer score alone.
- Final decides the match. The Round 1 leaderboard and Round 2 pairs use Lecturer Score only: 5v6 Challenger, 3v4 Contender, 1v2 Grand Final (highest match number).
- Ties wait for the lecturer. Rank Override pins a leaderboard place; in a tied match the lower override wins.
- Round 2 standings follow the bracket. The app assumes People's Choice = highest average vote share across both leagues; it is only a suggestion.
- Individual awards are never inferred. Only confirmed awards can be revealed.
- Odd number of groups: one sits out (random in round 1, lowest ranked in round 2).

## Excel rules
- Master: `Debate_League_Results.xlsx`. Exports are named `Debate_Arena_EXPORT_*` and carry an Export Info sheet. Never create a second master or rename its headings.
- Validation: one rule per column range (`ws.dataValidations.add`), never cell by cell, or ExcelJS writes overlapping ranges.
- Import matches Class ID, League, Group Name, always recalculates, reports bad rows by number and shows a preview. Blank cells keep app values unless "Match exactly" is ticked.
- Result rows have no trimester: they go to the active class with that ID.
- `scripts/init-workbook.mjs` refuses to touch a workbook that already has rows.

## Rules for changes
- The repository is public. Never commit workbooks, Word files, backups, student names or motion wording. Tests use invented data.
- Presentation screens must not output unrevealed scores, winners, motions or lecturer notes, not even hidden in the HTML. The same goes for results links.
- Use the `html` tag for all markup (it escapes). The CSP blocks inline styles and scripts.
- Do not claim devices sync. Data is per browser.

## Commands
`npm test`. Preview: `python3 -m http.server 8417 --directory docs`. Deploy: push `main`.
