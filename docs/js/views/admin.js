// Lecturer screens: home, class dashboard, settings. Each function returns html``.
import { html, when, plural, cupcake } from '../ui.js';
import { RUBRIC, LEAGUES, AWARDS, computeLeague, leaderboard, bracketStandings, matchName, suggestTeamAwards, isNum } from '../scoring.js';
import { activeGroups, recordOf, hasData, toneOf, TONES, MAX_GROUPS } from '../store.js';
import { STAGES, clock, remaining, isRunning } from '../timer.js';
import { shareData } from '../share.js';

export const triOf = (s, id = s.currentTrimesterId) => s.trimesters.find((t) => t.id === id);
export const drawn = (cls, L) => activeGroups(cls).some((g) => isNum(recordOf(cls, L, g.id).match));
export const matchTotal = (cls) => Math.floor(cls.groupCount / 2);
export const leagueLabel = (s, cls, L) => s.settings.leagues[L].name + (cls.sessions[L] ? `, Session ${cls.sessions[L]}` : '');
const option = (v, label, cur) => html`<option value="${v}" ${String(v) === String(cur ?? '') ? html`selected` : ''}>${label}</option>`;

function topbar(s) {
  const t = triOf(s), m = s.meta;
  return html`<header class="topbar">
    <a class="brand" href="#/">${cupcake()}<span><b>Lido's Debate Arena</b><i>Be bold. Be kind.</i></span></a>
    <div class="sync">
      <span class="chip ${t.dirtyAt ? 'warn' : 'ok'}">${t.dirtyAt ? 'Changes not exported yet' : 'No unexported changes'}</span>
      <span class="muted">${m.lastImportAt ? `Last import ${when(m.lastImportAt)}` : 'No workbook imported on this device'}</span>
    </div>
    <a class="btn quiet" href="#/settings">Settings</a>
  </header>`;
}

function progress(cls, L) {
  const gs = activeGroups(cls), scored = Object.values(computeLeague(gs, cls.results[L]).byGroup).filter((g) => g.lecturer !== null).length;
  if (scored === gs.length) return ['Scored', 'ok'];
  if (scored) return [`${scored} of ${gs.length} scored`, 'part'];
  return drawn(cls, L) ? ['Drawn', 'part'] : ['Not started', ''];
}

export function home(s) {
  const t = triOf(s);
  const mine = s.classes.filter((c) => c.trimesterId === t.id);
  const live = mine.filter((c) => c.status === 'active'), old = mine.filter((c) => c.status === 'archived');
  const subjects = [...new Set([...s.settings.subjects.map((x) => x.code), ...live.map((c) => c.subject)])].filter((x) => live.some((c) => c.subject === x));
  const card = (c) => html`<a class="class-card tone-${toneOf(s, c.subject)}" href="#/class/${c.id}/VN">
      <h3>${c.code}</h3><p>${plural(c.groupCount, 'group')}</p>
      <dl>${LEAGUES.map((L) => { const [text, k] = progress(c, L); return html`<div><dt>${s.settings.leagues[L].name}</dt><dd class="state ${k}">${text}</dd></div>`; })}</dl></a>`;
  return html`${topbar(s)}<main class="page">
    <section class="hero"><div><p class="muted">${t.status === 'archived' ? 'Archived trimester' : 'Trimester'}</p><h1>${t.name}</h1></div>
      <div class="actions">
        <button class="btn primary" data-act="upload">Upload Results</button>
        <button class="btn" data-act="export">Download Current Results</button>
        <button class="btn" data-act="backup">Export Complete Backup</button>
        <button class="btn" data-act="restore">Restore from Backup</button>
      </div></section>
    ${live.length ? subjects.map((sub) => html`<section class="subject"><h2><span class="swatch tone-${toneOf(s, sub)}"></span>${sub || 'No subject yet'}</h2>
        <div class="grid">${live.filter((c) => c.subject === sub).map(card)}</div></section>`)
      : html`<section class="empty">${cupcake('big')}<h2>Bring in your classes</h2><p>Upload Debate_League_Results.xlsx to load every class at once, or add one by hand.</p></section>`}
    <p><button class="btn" data-act="add-class">Add a class</button></p>
    <section class="panel"><div class="panel-head"><h2>Student page</h2><div class="actions"><a class="btn" href="student.html" target="_blank" rel="noopener">Open student page</a><button class="btn" data-act="student-link">Get the link</button></div></div>
      <p class="muted">Rules, roles, scoring and awards for students. To share results, open a class and reveal its leaderboard.</p></section>
    ${old.length ? html`<details class="archive"><summary>Archived classes (${old.length})</summary><div class="grid">${old.map(card)}</div></details>` : ''}
  </main>`;
}

/* ---------- class dashboard ---------- */

export function timerBlock(s, cls, L) {
  const t = cls.timers[L], st = STAGES[t.stage], left = remaining(t);
  return html`<div class="ring" data-timer="${cls.id}|${L}">
      <svg viewBox="0 0 200 200" aria-hidden="true"><circle class="track" cx="100" cy="100" r="90"/><circle class="arc" cx="100" cy="100" r="90" pathLength="1000" stroke-dasharray="1000" stroke-dashoffset="0" transform="rotate(-90 100 100)"/></svg>
      <div class="ring-text"><strong data-clock role="timer">${clock(left)}</strong><span>${st.name}</span><em>${st.who}</em></div></div>`;
}
export function timerButtons(cls, L) {
  const t = cls.timers[L], run = isRunning(t);
  return html`<div class="timer-buttons">
    <button class="btn" data-act="stage-prev" ${t.stage === 0 ? html`disabled` : ''}>Back</button>
    <button class="btn" data-act="timer-reset">Reset</button>
    <button class="btn primary go" data-act="timer-toggle">${run ? 'Pause' : t.elapsed ? 'Resume' : 'Start'}</button>
    <button class="btn" data-act="stage-next" ${t.stage === STAGES.length - 1 ? html`disabled` : ''}>Next</button></div>`;
}
export const stageStrip = (cls, L) => html`<ol class="stages">${STAGES.map((x, i) => html`<li><button data-act="stage-go" data-i="${i}" class="${i === cls.timers[L].stage ? 'on' : i < cls.timers[L].stage ? 'past' : ''}" ${i === cls.timers[L].stage ? html`aria-current="step"` : ''}>${x.short}</button></li>`)}</ol>`;

const side = (g, m) => html`<div class="side ${g.position === 'For' ? 'for' : g.position === 'Against' ? 'against' : ''}"><b>${g.name}</b><span>${g.position ?? 'No position'}</span></div>`;
export function drawCards(cls, L) {
  const { byGroup, matches } = computeLeague(activeGroups(cls), cls.results[L]);
  const out = activeGroups(cls).filter((g) => !isNum(byGroup[g.id].match));
  return html`<div class="draw">${matches.map((m) => html`<article class="match"><h4>${matchName(L, m.number, matchTotal(cls))}</h4>
      <div class="versus">${m.groups.map((id) => side(byGroup[id]))}</div></article>`)}</div>
    ${out.length ? html`<p class="muted">Not in a match: ${out.map((g) => g.name).join(', ')}.</p>` : ''}`;
}
/** Why the Round 2 draw cannot run yet, or null when it can. */
export function drawBlock(cls, L) {
  if (activeGroups(cls).some((g) => hasData(recordOf(cls, L, g.id)))) return 'Scores are already entered, so the draw is locked. Change it by hand if you need to.';
  if (L === 'VN') return null;
  const b = leaderboard(activeGroups(cls), cls.results.VN);
  if (!b.complete) return 'The pairings follow the first round ranking. Score every group there first.';
  if (b.problems.length) return b.problems[0];
  if (b.hasTies) return 'Two or more groups are tied in the first round. Set rank overrides there to settle the order.';
  return null;
}

function scoreCard(s, cls, L, title, ids, calc) {
  const f = (g, key, label, attrs = '') => html`<label><span>${label}</span><input data-score="${key}" data-g="${g.id}" value="${g[key] ?? ''}" inputmode="decimal" autocomplete="off" aria-label="${g.name}: ${label}" ${attrs}></label>`;
  return html`<article class="score-card"><h4>${title}</h4><div class="score-cols">${ids.map((id) => {
    const g = calc.byGroup[id];
    return html`<fieldset class="${g.position === 'For' ? 'for' : g.position === 'Against' ? 'against' : ''}"><legend>${g.name}${g.position ? html` <small>${g.position}</small>` : ''}</legend>
      ${RUBRIC.map((c) => f(g, c.key, `${c.label} /${c.max}`))}
      <div class="penalty">${f(g, 'penalty', 'Penalty points')}<button class="btn small" data-act="tech-penalty" data-g="${g.id}">Technology: 10</button></div>
      ${f(g, 'votes', 'Audience votes')}
      ${f(g, 'override', 'Rank override (optional)')}
      <label><span>Comments (optional)</span><textarea data-score="comments" data-g="${g.id}" rows="2" aria-label="${g.name}: comments">${g.comments}</textarea></label>
      <p class="error" data-err="${g.id}"></p>
      <dl class="totals">${[['lecturer', 'Lecturer'], ['share', 'Votes %'], ['final', 'Final'], ['result', 'Result']].map(([k, n]) => html`<div><dt>${n}</dt><dd data-out="${k}|${g.id}">${g[k] ?? '–'}</dd></div>`)}</dl></fieldset>`;
  })}</div></article>`;
}

/** student=true leaves out lecturer-only notes. */
export function board(s, cls, L, student = false) {
  const gs = activeGroups(cls);
  const vn = L === 'VN' ? leaderboard(gs, cls.results.VN) : null;
  const b = vn ?? bracketStandings(gs, cls.results.EN);
  if (!b.rows.length) return html`<p class="muted">Standings appear once groups have scores.</p>`;
  return html`${!student && vn?.problems.map((p) => html`<p class="note warn">${p}</p>`)}
    ${!student && b.rows.some((r) => r.tied) ? html`<p class="note warn">There is a tie. Give the tied groups different rank overrides to settle it.</p>` : ''}
    <table class="board"><thead><tr><th>Place</th><th>Group</th><th>Lecturer score</th>${L === 'EN' ? html`<th>Final score</th>` : ''}<th>Match</th></tr></thead>
    <tbody>${b.rows.map((r) => html`<tr class="${r.place === 1 ? 'first' : ''}"><td>${r.place ?? '–'}${r.tied ? '=' : ''}</td><td>${r.name}</td><td>${r.lecturer ?? '–'}</td>${L === 'EN' ? html`<td>${r.final ?? '–'}</td>` : ''}<td>${computeLeague(gs, cls.results[L]).byGroup[r.id].result ?? '–'}</td></tr>`)}</tbody></table>
    ${!student && b.unscored.length ? html`<p class="muted">Not scored yet: ${b.unscored.map((g) => g.name).join(', ')}.</p>` : ''}`;
}

export function motionsFor(s, cls, L) { return s.motions.filter((m) => m.league === L && (!m.subject || m.subject === cls.subject)); }
export const motionKey = (m) => `${m.subject}|${m.id}`;

const shareButton = (s, cls) => (shareData(s, cls) ? html`<button class="btn" data-act="share-results">Share results</button>` : '');

function leagueTab(s, cls, L, ui) {
  const isDrawn = drawn(cls, L), block = drawBlock(cls, L), calc = computeLeague(activeGroups(cls), cls.results[L]);
  const t = cls.timers[L], total = matchTotal(cls), mo = cls.motions[L][t.match], bank = motionsFor(s, cls, L);
  const loose = activeGroups(cls).filter((g) => !isNum(calc.byGroup[g.id].match)).map((g) => g.id);
  return html`
  <section class="panel"><div class="panel-head"><h2>Draw</h2><div>
      <button class="btn ${isDrawn ? '' : 'primary'}" data-act="draw" ${block ? html`disabled` : ''}>${isDrawn ? 'Draw again' : L === 'VN' ? 'Draw matches' : 'Draw positions'}</button>
      <button class="btn quiet" data-act="draw-edit">Edit by hand</button></div></div>
    ${block ? html`<p class="note">${block}</p>` : ''}
    ${L === 'EN' && !cls.reveal.VN ? html`<p class="note">Students cannot open this draw yet, because the pairs give away the ${s.settings.leagues.VN.name} ranking. Reveal that leaderboard first.</p>` : ''}
    ${isDrawn ? drawCards(cls, L) : html`<p class="muted">${L === 'VN' ? 'Pairs and For/Against positions are drawn at random.' : 'Pairs come from the ranking: lowest two first, top two in the Grand Final. Positions are drawn at random.'}</p>`}</section>
  <section class="panel arena-panel"><div class="panel-head"><h2>Arena</h2><div class="seg" role="group" aria-label="Current match">${Array.from({ length: total }, (_, i) => html`<button data-act="match-go" data-i="${i + 1}" class="${t.match === i + 1 ? 'on' : ''}">${matchName(L, i + 1, total)}</button>`)}</div></div>
    <div class="arena-cols"><div>${timerBlock(s, cls, L)}</div><div>${timerButtons(cls, L)}${stageStrip(cls, L)}
      <div class="motion-admin"><h3>Motion for ${matchName(L, t.match, total)}</h3>
        ${bank.length ? html`<label><span>From the Motion Bank</span><select data-change="motion-pick">${option('', 'Choose a motion', mo?.motionId)}${bank.map((m) => option(motionKey(m), [m.id, m.level].filter(Boolean).join(', '), mo?.motionId))}</select></label>
          <button class="btn small" data-act="motion-random">Pick at random</button>` : html`<p class="muted">Your Motion Bank has no motions for this class and round. Add them in the workbook, or type one here.</p>`}
        <button class="btn small" data-act="motion-type">Type a motion</button>
        ${mo?.text ? html`<button class="btn small" data-act="motion-peek">${ui.peek ? 'Hide wording' : 'Show me the wording'}</button>
          <button class="btn small" data-act="motion-reveal">${mo.revealed ? 'Hide from students' : 'Reveal to students'}</button>
          <p class="note">${ui.peek || mo.revealed ? mo.text : 'Motion set. Its wording is hidden here in case you are sharing your screen.'}</p>` : ''}
      </div></div></div></section>
  <section class="panel"><div class="panel-head"><h2>Scores</h2><p class="muted">Leave a box empty until it is marked. Empty is not zero.</p></div>
    ${calc.matches.map((m) => scoreCard(s, cls, L, matchName(L, m.number, total), m.groups, calc))}
    ${loose.length ? scoreCard(s, cls, L, isDrawn ? 'Not in a match' : 'All groups (not drawn yet)', loose, calc) : ''}</section>
  <section class="panel"><div class="panel-head"><h2>${L === 'VN' ? 'Leaderboard' : 'Final standings'}</h2>
      <div class="actions">${cls.reveal[L] ? shareButton(s, cls) : ''}<button class="btn" data-act="reveal-league">${cls.reveal[L] ? 'Hide from students' : 'Reveal to students'}</button></div></div>
    <p class="muted">${cls.reveal[L] ? 'Students can see this in Presentation Mode.' : 'Hidden in Presentation Mode until you reveal it. After that you can also share it as a link.'}</p>
    <div data-part="board">${board(s, cls, L)}</div></section>`;
}

function awardsTab(s, cls) {
  const sug = suggestTeamAwards(activeGroups(cls), cls.results);
  return html`<section class="panel"><div class="panel-head"><h2>Awards and cupcakes</h2><div class="actions">${shareButton(s, cls)}<button class="btn primary" data-act="reveal-awards">${cls.reveal.awards ? 'Close the ceremony' : 'Open the ceremony'}</button></div></div>
    <p class="muted">${cls.reveal.awards ? 'The ceremony is open in Presentation Mode. Tap each cupcake there to reveal its winner.' : 'Winners stay hidden in Presentation Mode until you open the ceremony. Only confirmed awards can be revealed.'}</p>
    <div class="award-list">${AWARDS.map((a) => {
      const w = cls.awards[a.key], g = sug[a.key];
      return html`<article class="award-edit"><h3>${a.name} <span class="chip ${w.status === 'Confirmed' ? 'ok' : ''}">${w.status}</span></h3><p class="muted">${a.blurb}</p>
        ${a.kind === 'group' ? html`<p class="note">${g.detail}${g.groups.length === 1 && w.group !== g.groups[0] ? html` <button class="btn small" data-act="use-suggestion" data-a="${a.key}" data-g="${g.groups[0]}">Use this</button>` : ''}</p>` : html`<p class="note">Your choice. Team scores never suggest an individual winner.</p>`}
        ${a.kind === 'student' ? html`<label><span>Student name</span><input data-award="student" data-a="${a.key}" value="${w.student}" autocomplete="off"></label>` : ''}
        <label><span>${a.kind === 'student' ? 'Their group (optional)' : 'Winner group'}</span><select data-award="group" data-a="${a.key}">${option('', 'Choose', w.group)}${activeGroups(cls).map((x) => option(x.id, x.name, w.group))}</select></label>
        <label><span>Reason</span><input data-award="reason" data-a="${a.key}" value="${w.reason}" autocomplete="off"></label>
        <label><span>Cupcake reward</span><input data-award="reward" data-a="${a.key}" value="${w.reward}" autocomplete="off"></label>
        <button class="btn" data-act="confirm-award" data-a="${a.key}">${w.status === 'Confirmed' ? 'Set back to pending' : 'Confirm winner'}</button></article>`;
    })}</div></section>`;
}

function setupTab(s, cls) {
  return html`<section class="panel"><h2>Class details</h2><div class="form">
      <label><span>Class ID</span><input data-class="code" value="${cls.code}" autocomplete="off"></label>
      <label><span>Subject</span><input data-class="subject" value="${cls.subject}" list="subjects" autocomplete="off"></label>
      <datalist id="subjects">${s.settings.subjects.map((x) => html`<option value="${x.code}"></option>`)}</datalist>
      <label><span>Trimester</span><select data-class="trimesterId">${s.trimesters.map((t) => option(t.id, t.name, cls.trimesterId))}</select></label>
      <label><span>Number of groups</span><select data-class="groupCount">${Array.from({ length: MAX_GROUPS - 1 }, (_, i) => option(i + 2, i + 2, cls.groupCount))}</select></label>
      ${LEAGUES.map((L) => html`<label><span>${s.settings.leagues[L].name} session</span><input data-class="session${L}" value="${cls.sessions[L] ?? ''}" inputmode="numeric"></label>`)}</div>
      <p class="error" data-err="class"></p>
      <button class="btn" data-act="archive-class">${cls.status === 'active' ? 'Archive this class' : 'Bring back from archive'}</button></section>
    <section class="panel"><h2>Group names</h2><div class="form">${activeGroups(cls).map((g, i) => html`<label><span>Group ${i + 1}</span><input data-group="${g.id}" value="${g.name}" autocomplete="off"></label>`)}</div></section>
    <section class="panel"><h2>Start again</h2><p>Resetting clears the draw, scores, timers and awards for ${cls.code}. A copy is kept below, so nothing is lost.</p>
      <button class="btn danger" data-act="reset-class">Reset competition</button>
      ${cls.history.length ? html`<h3>Earlier records</h3><ul class="rows">${cls.history.map((h) => html`<li><span>${when(h.at)}<small>${h.label}</small></span><button class="btn small" data-act="restore-history" data-id="${h.id}">Restore</button></li>`)}</ul>` : ''}</section>`;
}

export function classView(s, cls, tab, ui) {
  const tabs = [['VN', s.settings.leagues.VN.name], ['EN', s.settings.leagues.EN.name], ['awards', 'Awards'], ['setup', 'Class set-up']];
  return html`${topbar(s)}<main class="page tone-${toneOf(s, cls.subject)}">
    <section class="class-head"><div><p><a href="#/">All classes</a></p><h1>${cls.code}</h1><p class="muted">${[cls.subject, triOf(s, cls.trimesterId).name, LEAGUES.includes(tab) && cls.sessions[tab] ? `Session ${cls.sessions[tab]}` : ''].filter(Boolean).join(', ')}</p></div>
      <button class="btn present" data-act="present">Presentation Mode</button></section>
    <nav class="tabs" aria-label="Class sections">${tabs.map(([k, n]) => html`<a href="#/class/${cls.id}/${k}" class="${tab === k ? 'on' : ''}" ${tab === k ? html`aria-current="page"` : ''}>${n}</a>`)}</nav>
    ${LEAGUES.includes(tab) ? leagueTab(s, cls, tab, ui) : tab === 'awards' ? awardsTab(s, cls) : setupTab(s, cls)}</main>`;
}

/* ---------- settings ---------- */
export function settings(s, snapshots) {
  const S = s.settings;
  return html`${topbar(s)}<main class="page"><p><a href="#/">All classes</a></p><h1>Settings</h1>
    <section class="panel"><h2>Rounds</h2><div class="form">${LEAGUES.map((L, i) => html`
      <label><span>Round ${i + 1} name</span><input data-set="name${L}" value="${S.leagues[L].name}" autocomplete="off"></label>
      <label><span>Round ${i + 1} session for new classes</span><input data-set="session${L}" value="${S.leagues[L].session ?? ''}" inputmode="numeric"></label>`)}
      <label><span>Groups in a new class</span><select data-set="defaultGroups">${Array.from({ length: MAX_GROUPS - 1 }, (_, i) => option(i + 2, i + 2, S.defaultGroups))}</select></label></div></section>
    <section class="panel"><h2>Timer</h2><div class="form"><label><span>Warn when this many seconds are left</span><input data-set="warnSecs" value="${S.warnSecs}" inputmode="numeric"></label>
      <label class="check"><input type="checkbox" data-set="sound" ${S.sound ? html`checked` : ''}><span>Play bells</span></label></div></section>
    <section class="panel"><h2>Subjects</h2><ul class="rows">${S.subjects.map((x, i) => html`<li><span><span class="swatch tone-${x.tone}"></span> ${x.code}</span>
      <select data-tone="${i}" aria-label="Colour for ${x.code}">${TONES.map((t) => option(t, t[0].toUpperCase() + t.slice(1), x.tone))}</select></li>`)}</ul><button class="btn" data-act="add-subject">Add a subject</button></section>
    <section class="panel"><h2>Trimesters</h2><ul class="rows">${s.trimesters.map((t) => html`<li><span>${t.name}<small>${plural(s.classes.filter((c) => c.trimesterId === t.id).length, 'class', 'classes')}${t.id === s.currentTrimesterId ? ', open now' : ''}${t.status === 'archived' ? ', archived' : ''}</small></span>
      <span class="row-buttons">${t.id !== s.currentTrimesterId ? html`<button class="btn small" data-act="tri-open" data-id="${t.id}">Open</button>` : ''}
      <button class="btn small" data-act="tri-rename" data-id="${t.id}">Rename</button><button class="btn small" data-act="export" data-id="${t.id}">Export records</button>
      <button class="btn small" data-act="tri-archive" data-id="${t.id}">${t.status === 'archived' ? 'Reactivate' : 'Archive'}</button></span></li>`)}</ul>
      <button class="btn primary" data-act="tri-new">Create a new trimester</button></section>
    <section class="panel"><h2>Motion Bank</h2><p>${s.motions.length ? `${plural(s.motions.length, 'motion')} loaded from your workbook. Wording stays hidden until you reveal it.` : 'No motions yet. Fill in the Motion Bank sheet in your workbook, then upload it.'}</p></section>
    <section class="panel"><h2>Data on this device</h2>
      <p>Everything is stored in this browser only. Your MacBook and iPad do not update each other: move results with the workbook or a backup.</p>
      <p>On iPad, use Share, then Add to Home Screen, and always open the arena from that icon. Safari can clear a website's data after about a week without a visit.</p>
      <dl class="facts"><div><dt>Last import</dt><dd>${s.meta.lastImportAt ? `${when(s.meta.lastImportAt)}, ${s.meta.lastImportFile}` : 'Never'}</dd></div><div><dt>Last results export</dt><dd>${when(s.meta.lastExportAt) || 'Never'}</dd></div><div><dt>Last backup</dt><dd>${when(s.meta.lastBackupAt) || 'Never'}</dd></div></dl>
      ${snapshots.length ? html`<h3>Undo an import or restore</h3><ul class="rows">${snapshots.map((x, i) => html`<li><span>${when(x.at)}<small>${x.label}</small></span><button class="btn small" data-act="undo" data-i="${i}">Go back to this</button></li>`)}</ul>` : ''}</section></main>`;
}
