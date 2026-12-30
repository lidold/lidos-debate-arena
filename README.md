# Lido's Debate Arena

A classroom debate league tool for iPad and MacBook. **Be bold. Be kind.**

## In class
1. Open the site and choose **Upload Results**, then pick `Debate_League_Results.xlsx` (iCloud Drive works).
2. Open a class, then **Presentation Mode**. Students see only what you have revealed.
3. Draw the matches, reveal the motion, run the timer. Space starts and pauses; the arrow keys change stage.
4. Enter scores in the workbook and upload it, or type them in the app and use **Download Current Results**.

## For students
- Share the **student page** (`student.html`) at any time: rules, roles, scoring and awards, with no lecturer tools.
- After you reveal a leaderboard, **Share results** makes a link for that class. It is a snapshot with group names only. Anyone with the link can open it, and it cannot be taken back.

## Keeping data safe
- Everything stays in your browser. Devices do not update each other: move results with the workbook or a backup.
- On iPad, use Share, then **Add to Home Screen**, and always open the arena from that icon. Import your workbook there.
- `Debate_League_Results.xlsx` is the master. Files named `Debate_Arena_EXPORT_…` are temporary copies.
- Export a complete backup after each session. It also holds draws, timers and earlier trimesters.
- Every import and restore can be undone in Settings.

## New trimester
Settings, then **Create a new trimester**. It can copy your classes without results. Export the old records, then archive it.

## Development
`npm test` runs the checks (Node 20 or later). No install or build step. ExcelJS is included under the MIT licence.
