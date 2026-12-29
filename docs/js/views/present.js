// Student-facing projection. Never outputs scores, winners or motions that are not revealed.
import { html, rich, cupcake } from '../ui.js';
import { AWARDS, computeLeague, matchName } from '../scoring.js';
import { activeGroups } from '../store.js';
import { STAGES } from '../timer.js';
import { RULES } from '../rules.js';
import { board, drawCards, drawn, drawBlock, leagueLabel, matchTotal, stageStrip, timerBlock, timerButtons } from './admin.js';

const SCREENS = [['arena', 'Arena'], ['draw', 'Draw'], ['results', 'Results'], ['awards', 'Awards']];

function arena(s, cls, L) {
  const t = cls.timers[L], total = matchTotal(cls), st = STAGES[t.stage], mo = cls.motions[L][t.match];
  const { byGroup, matches } = computeLeague(activeGroups(cls), cls.results[L]);
  const ids = matches.find((m) => m.number === t.match)?.groups ?? [];
  const team = (pos) => {
    const g = ids.map((id) => byGroup[id]).find((x) => x.position === pos);
    const live = st.side === 'both' || st.side === pos;
    return html`<div class="team ${pos === 'For' ? 'for' : 'against'} ${live ? 'live' : 'rest'}"><span>${pos}</span><b>${g?.name ?? '?'}</b></div>`;
  };
  return html`<div class="seg big" role="group" aria-label="Match">${Array.from({ length: total }, (_, i) => html`<button data-act="match-go" data-i="${i + 1}" class="${t.match === i + 1 ? 'on' : ''}">${matchName(L, i + 1, total)}</button>`)}</div>
    <div class="motion ${mo?.revealed ? 'open' : ''}">${mo?.revealed ? html`<p>${mo.text}</p>` : mo?.text ? html`<button class="btn primary" data-act="motion-reveal">Reveal the motion</button>` : html`<p class="muted">The motion will be revealed at the start of the match.</p>`}</div>
    <div class="stage">${team('For')}${timerBlock(s, cls, L)}${team('Against')}</div>
    ${st.shot ? html`<div class="shots"><button class="btn" data-act="shot" data-k="question">Question, 15 s</button><output data-shot></output><button class="btn" data-act="shot" data-k="answer">Answer, 30 s</button></div>` : ''}
    ${timerButtons(cls, L)}${stageStrip(cls, L)}`;
}

function draw(cls, L, ui) {
  if (ui.shuffling) return html`<div class="shuffle" aria-live="polite">${cupcake('big spin')}<p>Drawing…</p></div>`;
  // English pairs expose the first league ranking, so they wait until that is revealed.
  if (L === 'EN' && !cls.reveal.VN) return html`<div class="wait">${cupcake('big')}<h2>The draw opens soon</h2></div>`;
  if (drawn(cls, L)) return html`<div class="reveal-in">${drawCards(cls, L)}</div>`;
  // The reason a draw is blocked can hint at rankings, so students only see a neutral line.
  if (drawBlock(cls, L)) return html`<div class="wait">${cupcake('big')}<h2>The draw opens soon</h2></div>`;
  return html`<div class="wait">${cupcake('big')}<h2>Who faces whom?</h2><button class="btn primary huge" data-act="draw">Draw now</button></div>`;
}

function results(s, cls, L) {
  if (!cls.reveal[L]) return html`<div class="wait">${cupcake('big')}<h2>Results are still in the oven</h2><p>Your lecturer will reveal them.</p></div>`;
  return html`<h2>${L === 'VN' ? 'Leaderboard' : 'Final standings'}</h2><div class="reveal-in">${board(s, cls, L, true)}</div>`;
}

function awards(cls, ui) {
  if (!cls.reveal.awards) return html`<div class="wait">${cupcake('big')}<h2>The awards ceremony is coming</h2></div>`;
  const order = [...AWARDS.slice(1), AWARDS[0]];
  return html`<div class="ceremony">${order.map((a) => {
    const w = cls.awards[a.key], group = cls.groups.find((g) => g.id === w.group)?.name;
    if (w.revealed && w.status === 'Confirmed') return html`<article class="prize open ${ui.fresh === a.key ? 'fresh' : ''}"><h3>${a.name}</h3>${cupcake('big')}<p class="winner">${a.kind === 'student' ? w.student : group}</p>${a.kind === 'student' && group ? html`<p>${group}</p>` : ''}${w.reason ? html`<p>${w.reason}</p>` : ''}${w.reward ? html`<p class="chip">${w.reward}</p>` : ''}</article>`;
    return html`<button class="prize" data-act="reveal-prize" data-a="${a.key}" ${w.status === 'Confirmed' ? '' : html`disabled`}><h3>${a.name}</h3>${cupcake('big ghost')}<p>${w.status === 'Confirmed' ? 'Tap to reveal' : 'Coming soon'}</p></button>`;
  })}</div>`;
}

export function present(s, cls, L, screen, ui) {
  return html`<main class="show show-${screen}">
    <header class="show-head"><div class="brand">${cupcake()}<span><b>${cls.code}</b><i>${leagueLabel(s, cls, L)}</i></span></div>
      <nav class="tabs">${SCREENS.map(([k, n]) => html`<a href="#/present/${cls.id}/${L}/${k}" class="${screen === k ? 'on' : ''}">${n}</a>`)}</nav>
      <div class="show-tools"><button class="btn" data-act="rules">View Rules</button><button class="btn quiet" data-act="present-exit">Exit</button></div></header>
    <section class="show-body">${screen === 'draw' ? draw(cls, L, ui) : screen === 'results' ? results(s, cls, L) : screen === 'awards' ? awards(cls, ui) : arena(s, cls, L)}</section>
    <footer class="show-foot">Be bold. Be kind.</footer></main>`;
}

export function rulesBody(cls, L) {
  const fill = (t) => rich(t.replaceAll('{subject}', cls.subject || 'subject'));
  return html`<div class="rules">${RULES.map((r) => html`<section><h3>${r.title}</h3>
    ${r.table ? html`<table>${r.table.map((row) => html`<tr>${row.map((c) => html`<td>${fill(c)}</td>`)}</tr>`)}</table>` : ''}
    ${r.list || r.byLeague ? html`<ul>${(r.list ?? r.byLeague[L]).map((x) => html`<li>${fill(x)}</li>`)}</ul>` : ''}
    ${r.note ? html`<p class="note">${r.note}</p>` : ''}</section>`)}</div>`;
}
