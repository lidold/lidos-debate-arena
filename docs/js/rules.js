// Student-facing rules, condensed from the official student brief (30 December 2026).
import { html, rich } from './ui.js';

/** Extra background for the student page; the in-class rules window leaves it out. */
export const GUIDE = [
  { title: 'Two rounds, one competition', list: [
    '**Round 1** is online. Match pairs and For/Against positions are drawn at random.',
    '**Round 2** is face-to-face. Pairs follow the Round 1 ranking, and positions are drawn again.',
    'Round 2 order: **Challenger Match** (5th v 6th), **Contender Match** (3rd v 4th), then the **Grand Final** (1st v 2nd).',
    'Motions are revealed only at the start of each match. Both teams get the same 15 minutes to prepare.'] },
  { title: 'Your team', list: [
    'Four students speak: two pitching roles and two challenger roles. The others are strategists.',
    '**Evidence Strategist** finds course concepts and credible evidence, and spots weaknesses.',
    '**Case Strategist** organises the case, anticipates challenges and coordinates the team.',
    'Strategists in Round 1 must take a speaking role in Round 2.'] },
];
export const RULES = [
  { title: 'Match format: 40 minutes', table: [
    ['Motion reveal & preparation', 'Both teams', '15 min'], ['1. Prime Minister (PM)', 'For', '3 min'], ['2. Leader of Opposition (LO)', 'Against', '3 min'],
    ['3. Deputy Prime Minister (DPM)', 'For', '3 min'], ['4. Deputy Leader of Opposition (DLO)', 'Against', '3 min'], ['5. Challenger 1 (POI)', 'For asks, Against answers', '4 min'],
    ['6. Challenger 2 (POI)', 'Against asks, For answers', '4 min'], ['7. Final Word', 'Against, then For', '1 min each'], ['Voting & transition', 'Audience and lecturer', '3 min']] },
  { title: 'Speaking roles', list: [
    '**PM** defines terms fairly, sets the context and presents the strongest case for the motion.', '**LO** rebuts the PM and introduces the opposing case.',
    '**DPM** defends the team, challenges the opposition and extends the arguments.', '**DLO** responds to the For team and consolidates the opposition case.',
    '**Challengers** ask strategic questions: up to 15 seconds to ask, up to 30 seconds to answer.', '**Final Word**: one active speaker sums up. No new arguments or evidence.',
    'Unused time cannot be transferred.'] },
  { title: 'Preparation', byLeague: {
    VN: ['Internet and AI are allowed during the 15-minute preparation only. Verify what you find.', 'Brief bullet-point notes are fine. No prepared script or AI-generated speech.', 'No live AI, internet searching or outside help during the debate.'],
    EN: ['Paper and pen only. No internet or AI, even during preparation.', 'Brief handwritten bullet-point notes are fine. No pre-written scripts.', 'No live AI, internet searching or electronic help during the debate.'] },
    note: 'Confirmed unauthorised technology use costs the team 10 points from its lecturer score. Approved accessibility accommodations apply. Read these rules before the debate to save time.' },
  { title: 'Be bold. Be kind.', list: [
    'Challenge ideas, not people. Listen without interrupting.', 'Use specific, credible evidence. Never invent sources or statistics.',
    'Build arguments with **DEAL**: Declare, Evidence, Analyse, Link.', 'Respond promptly to timing signals.', 'Do not record the debate yourself.'] },
  { title: 'Scoring: 100 points', table: [
    ['Analytical reasoning', '', '30'], ['Evidence & analytics application', '', '25'], ['Rebuttal & cross-examination', '', '25'], ['Argument structure', '', '10'], ['Delivery & professionalism', '', '10']],
    note: 'Match outcome = 85% lecturer score + 15% audience vote share. The same rubric applies to both rounds. English is assessed for effective communication, not accent. Round 1 results are announced at the next session, in this dashboard.' },
  { title: 'Audience panel', list: [
    'Vote only on matches your group is not in.', 'Judge the reasoning, the challenges and overall persuasiveness.',
    'Note the strongest argument, one unsupported assumption, one follow-up question and one relevant course concept.'] },
];

const bullets = (list) => html`<ul>${list.map((x) => html`<li>${rich(x)}</li>`)}</ul>`;
/** L picks one round's preparation rules; null shows both rounds. */
export const rulesBody = (L, rules = RULES) => html`<div class="rules">${rules.map((r) => html`<section><h3>${r.title}</h3>
    ${r.table ? html`<table>${r.table.map((row) => html`<tr>${row.map((c) => html`<td>${rich(c)}</td>`)}</tr>`)}</table>` : ''}
    ${r.list ? bullets(r.list) : ''}${r.byLeague ? (L ? bullets(r.byLeague[L]) : html`<h4>Round 1</h4>${bullets(r.byLeague.VN)}<h4>Round 2</h4>${bullets(r.byLeague.EN)}`) : ''}
    ${r.note ? html`<p class="note">${r.note}</p>` : ''}</section>`)}</div>`;
