// Student page: rules for everyone, plus results when the address carries a results link. Reads no saved data.
import { html, $, when, cupcake } from './ui.js';
import { AWARDS } from './scoring.js';
import { GUIDE, RULES, rulesBody } from './rules.js';
import { decodeShare } from './share.js';

const table = (r) => {
  const final = r.L === 'EN';
  return html`<section class="panel"><h2>${r.name}: ${final ? 'final standings' : 'leaderboard'}</h2>${r.session ? html`<p class="muted">Session ${r.session}</p>` : ''}
    <table class="board"><thead><tr><th>Place</th><th>Group</th><th>Lecturer score</th>${final ? html`<th>Final score</th>` : ''}<th>Match</th></tr></thead>
    <tbody>${r.rows.map((x) => html`<tr class="${x.place === 1 ? 'first' : ''}"><td>${x.place ?? '–'}${x.tied ? '=' : ''}</td><td>${x.group}</td><td>${x.lecturer ?? '–'}</td>${final ? html`<td>${x.final ?? '–'}</td>` : ''}<td>${x.result ?? '–'}</td></tr>`)}</tbody></table>
    <p class="muted">${final ? 'Places follow the matches: the Grand Final decides 1st and 2nd, the Contender Match the next two places, and so on. A lower place can have a higher score.' : 'Places use the lecturer score only, after any penalty.'}</p></section>`;
};
const results = (d) => html`<section class="hero"><div><p class="muted">Results</p><h1>${d.code}</h1><p class="muted">Shared ${when(d.at)}. This page does not update by itself.</p></div></section>
  ${d.awards.length ? html`<section class="panel"><h2>Group awards</h2><ul class="winners">${d.awards.map((a) => html`<li>${cupcake()}<span>${AWARDS.find((x) => x.key === a.key).name}<b>${a.group}</b></span></li>`)}</ul></section>` : ''}
  ${[...d.rounds].reverse().map(table)}`;

function render() {
  const asked = location.hash.startsWith('#r'), d = asked ? decodeShare(location.hash) : null;
  document.title = d ? `${d.code} results | Lido's Debate Arena` : "Debate rules | Lido's Debate Arena";
  $('#app').innerHTML = html`<header class="topbar"><div class="brand">${cupcake()}<span><b>Lido's Debate Arena</b><i>Be bold. Be kind.</i></span></div></header>
    <main class="page">${d ? results(d) : ''}
    ${asked && !d ? html`<p class="note warn">This results link is incomplete. Copy the whole link from your lecturer's message and try again. The rules are below.</p>` : ''}
    <section class="hero"><div>${d ? html`<h2>Rules and roles</h2>` : html`<h1>Rules and roles</h1><p class="muted">Read this before the debate. Your lecturer shares results separately.</p>`}</div></section>
    <section class="panel">${rulesBody(null, [...GUIDE, ...RULES, { title: 'Awards and cupcakes', list: AWARDS.map((a) => `**${a.name}** (${a.kind === 'group' ? 'group' : 'individual'}): ${a.blurb}`), note: 'Awards are announced after both rounds. The lecturer selects the individual awards.' }])}</section></main>`.s;
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
render();
