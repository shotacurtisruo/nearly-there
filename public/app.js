'use strict';
const $ = (s, el = document) => el.querySelector(s);
const MIN = 60e3;

// ---- Words for time. Rounded on purpose: a guess shouldn't look exact.
function span(ms) {
  const m = ms / MIN;
  if (m < 1) return 'under a minute';
  if (m < 10) return `${Math.round(m)} min`;
  if (m < 57) return `${Math.round(m / 5) * 5} min`;
  const h = Math.round(m / 30) / 2;
  if (h >= 48) return `${Math.round(h / 24)} days`;
  return h === 1 ? '1 hour' : `${String(h).replace(/^0\.5$/, '½').replace('.5', '½')} hours`;
}
function range(low, high) {
  const a = span(low), b = span(high);
  if (a === b) return a;
  if (low < MIN) return `up to ${b}`;
  const [an, au] = a.split(' '), [bn, bu] = b.split(' ');
  return au.replace(/s$/, '') === bu.replace(/s$/, '') ? `${an}–${bn} ${bu}` : `${a} to ${b}`;
}
const clock = (t) => {
  const d = new Date(t), day = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return day ? time : `${d.toLocaleDateString([], { weekday: 'short' })} ${time}`;
};
const finishClock = (now, left) => {
  const step = left > 10 * MIN ? 5 * MIN : MIN;
  return clock(Math.round((now + left) / step) * step);
};
const about = (ms) => (ms < MIN ? 'Under a minute left' : `About ${span(ms)} left`);

const WHY = {
  loading: ['Working out the time…', 'Looking at past tasks'],
  learning: ['No estimate yet', 'It learns from your finished tasks'],
  unusual: ['Hard to say', 'Running longer than almost any past task'],
};
function eta(a, now) {
  if (a.state === 'needs-you') return ['Paused', `for ${span(now - a.waitingSince)}`];
  if (a.state === 'done') return ['Done', `${clock(a.endedAt)}, took ${span(a.elapsed)}`];
  if (a.state === 'stopped') return ['Stopped early', clock(a.endedAt)];
  const e = a.estimate;
  if (e.reason) return WHY[e.reason];
  return [about(e.mid), e.slow ? 'Taking longer than most' : `Likely ${range(e.low, e.high)}`];
}

// ---- Tiny DOM helpers. Text always goes in as text, never as HTML.
function make(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };

const NS = 'http://www.w3.org/2000/svg';
function svg(cls, box, shapes) {
  const el = document.createElementNS(NS, 'svg');
  el.setAttribute('class', cls);
  el.setAttribute('viewBox', box);
  el.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of shapes) {
    const shape = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) shape.setAttribute(k, v);
    el.append(shape);
  }
  return el;
}
const line = (d, extra) => ['path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra }];
const disc = (color) => ['circle', { cx: 11, cy: 11, r: 10, fill: `var(--${color})` }];
const SHAPES = {
  'needs-you': [disc('orange'), line('M11 6v5.6'), line('M11 15.6v.01', { 'stroke-width': 2.4 })],
  done: [disc('green'), line('M6.8 11.4l2.9 2.9 5.5-6.2')],
  stopped: [disc('grey'), line('M7 11h8')],
  pending: [['circle', { cx: 11, cy: 11, r: 9, fill: 'none', stroke: 'var(--grey)', 'stroke-width': 1.6, opacity: 0.6 }]],
  working: Array.from({ length: 8 }, (_, i) => ['line', {
    x1: 11, y1: 2.5, x2: 11, y2: 7, stroke: 'var(--grey)', 'stroke-width': 2.2, 'stroke-linecap': 'round',
    transform: `rotate(${i * 45} 11 11)`, style: `animation-delay:${(i / 8 - 1).toFixed(3)}s;opacity:${0.2 + i * 0.1}`,
  }]),
};
SHAPES.completed = SHAPES.done;
SHAPES.in_progress = SHAPES.working;
const icon = (state, small = '') => svg(`icon ${small} ${SHAPES[state] === SHAPES.working ? 'spin' : ''}`, '0 0 22 22', SHAPES[state]);

const cards = new Map();
function card(id) {
  if (cards.has(id)) return cards.get(id);
  const el = make('article', 'card');
  const c = { el, open: false };
  const top = make('div', 'top'), left = make('div', 'names'), right = make('div', 'eta');
  left.append(c.title = make('h3', 'title'), c.project = make('p', 'project'));
  right.append(c.eta = make('b'), c.etaSub = make('span'));
  c.more = make('button', 'more');
  c.more.type = 'button';
  c.more.append(svg('', '0 0 12 12', [line('M4 1.5L8.5 6 4 10.5', { stroke: 'currentColor', 'stroke-width': 1.8 })]));
  top.append(left, right, c.more);
  // The whole row opens, like a list row on a phone; the arrow is there for the keyboard.
  top.onclick = () => { if (!String(getSelection())) { c.open = !c.open; draw(c); } };
  c.trail = make('div', 'trail');
  c.trail.setAttribute('aria-hidden', 'true');
  c.trail.append(c.zone = make('i', 'zone'), c.past = make('i', 'past'));
  c.ends = make('div', 'ends');
  c.ends.append(c.began = make('span'), c.finish = make('span'));
  const body = make('div', 'body');
  body.append(top, c.now = make('p', 'now'), c.trail, c.ends, c.helpers = make('ul', 'helpers'), c.details = make('div', 'details'));
  el.append(c.icon = make('span'), body);
  cards.set(id, c);
  return c;
}

function draw(c) {
  const { a, at: now } = c;
  const working = a.state === 'working';
  c.el.className = `card ${a.state}`;
  if (c.shown !== a.state) { c.icon.replaceChildren(icon(a.state)); c.shown = a.state; }
  put(c.title, a.title);
  put(c.project, a.project);
  const [big, small] = eta(a, now);
  put(c.eta, big); put(c.etaSub, small);

  c.now.hidden = !a.now;
  put(c.now, a.quietFor ? `${a.now}. No news for ${span(a.quietFor)}, so this may be a long step.` : a.now || '');

  const e = a.estimate && !a.estimate.reason ? a.estimate : null;
  c.trail.hidden = !e; c.ends.hidden = !working;
  if (e) {
    const total = a.elapsed + e.high, pct = (ms) => `${Math.max(2, Math.min(98, (ms / total) * 100))}%`;
    c.past.style.width = pct(a.elapsed);
    c.zone.style.left = pct(a.elapsed + e.low);
  }
  put(c.began, `Started ${clock(a.startedAt)}`);
  put(c.finish, e ? `Best guess ${finishClock(now, e.mid)}` : '');

  c.helpers.hidden = !a.helpers.length || a.state === 'done' || a.state === 'stopped';
  // Rebuild only on change, so the spinners don't restart every two seconds.
  const helpersNow = JSON.stringify(a.helpers.map((h) => [h.state, h.title, h.now, eta(h, now)[0]]));
  if (c.helpersShown !== helpersNow) c.helpers.replaceChildren(...a.helpers.map((h) => {
    const li = make('li');
    const [t] = eta(h, now);
    li.append(icon(h.state, 'small'), make('span', '', h.title), make('span', 'time', t));
    if (h.now) li.append(make('small', '', h.now));
    return li;
  }));
  c.helpersShown = helpersNow;

  c.more.setAttribute('aria-label', `Details for ${a.title}`);
  c.more.setAttribute('aria-expanded', c.open);
  c.details.hidden = !c.open;
  const detailsNow = JSON.stringify([a.ask, a.plan, a.activity]);
  if (c.open && c.detailsShown !== detailsNow) { c.details.replaceChildren(...details(a)); c.detailsShown = detailsNow; }
}

function details(a) {
  const out = [];
  const add = (title, el) => out.push(make('h3', '', title), el);
  if (a.ask) add('You asked', make('p', '', a.ask));
  if (a.plan && a.plan.length) {
    const ol = make('ol', 'plan');
    for (const s of a.plan) {
      const li = make('li', s.status);
      li.append(icon(s.status, 'small'), make('span', '', s.text));
      ol.append(li);
    }
    add(`To-do list (${a.plan.filter((s) => s.status === 'completed').length} of ${a.plan.length} done)`, ol);
  }
  if (a.activity.length) {
    const ol = make('ol', 'log');
    for (const s of a.activity) {
      const li = make('li');
      li.append(make('span', '', s.words), make('time', '', clock(s.at)));
      ol.append(li);
    }
    add('Recent steps', ol);
  }
  return out;
}

function headline(s) {
  const by = (st) => s.agents.filter((a) => a.state === st);
  const needs = by('needs-you'), work = by('working');
  const count = (n) => (n === 1 ? '1 agent' : `${n} agents`);
  const known = work.filter((a) => a.estimate && !a.estimate.reason);
  const last = known.length ? Math.max(...known.map((a) => a.estimate.mid)) : null;
  const when = last == null ? '' : work.length === 1 ? `It might be done around ${finishClock(s.now, last)}.`
    : `The last one might be done around ${finishClock(s.now, last)}.`;
  if (needs.length) {
    return [needs.length === 1 ? '1 agent needs you' : `${needs.length} agents need you`,
      `Open Claude Code to answer.${work.length ? ` ${count(work.length)} still working. ${when}` : ''}`];
  }
  if (work.length) return [`${count(work.length)} ${work.length === 1 ? 'is' : 'are'} working`, when || 'You can leave them to it.'];
  return ['All quiet', s.agents.length ? 'Nothing is running. Recent work is below.' : 'Start something in Claude Code and it will show up here.'];
}

const ORDER = { needs: (a, b) => a.waitingSince - b.waitingSince, working: (a, b) => a.startedAt - b.startedAt, finished: (a, b) => b.endedAt - a.endedAt };
function render(s) {
  const groups = {
    needs: s.agents.filter((a) => a.state === 'needs-you'),
    working: s.agents.filter((a) => a.state === 'working'),
    finished: s.agents.filter((a) => a.state === 'done' || a.state === 'stopped'),
  };
  for (const [name, list] of Object.entries(groups)) {
    const section = $(`#${name}`), box = $('.cards', section);
    section.hidden = !list.length;
    const els = list.sort(ORDER[name]).slice(0, name === 'finished' ? 12 : 99).map((a) => {
      const c = card(a.id);
      c.a = a; c.at = s.now;
      return c;
    });
    els.forEach((c, i) => {
      draw(c);
      if (box.children[i] !== c.el) box.insertBefore(c.el, box.children[i] || null);
    });
    while (box.children.length > els.length) box.lastChild.remove();
  }
  const [h, sub] = headline(s);
  put($('#headline'), h); put($('#sub'), sub);
  const busy = groups.working.length;
  document.title = groups.needs.length ? 'Needs you · What’s Yo ETA' : busy ? `${busy} working · What’s Yo ETA` : 'What’s Yo ETA';
}

// ---- Optional alerts
const seen = new Map();
const alertsButton = $('#alerts');
function alertChanges(s) {
  for (const a of s.agents) {
    const before = seen.get(a.id);
    seen.set(a.id, a.state);
    if (!before || before === a.state || !alertsOn()) continue;
    if (a.state === 'needs-you') new Notification('An agent needs you', { body: a.title });
    else if (a.state === 'done') new Notification('Finished', { body: a.title });
  }
}
const alertsOn = () => 'Notification' in window && Notification.permission === 'granted';
const drawAlerts = () => { alertsButton.hidden = !('Notification' in window) || Notification.permission !== 'default'; };
alertsButton.onclick = () => Notification.requestPermission().then(drawAlerts);
drawAlerts();

let misses = 0;
async function tick() {
  let s;
  try {
    s = await (await fetch('/api/state')).json();
    misses = 0;
  } catch {
    if (++misses >= 3) {
      put($('#headline'), 'What’s Yo ETA has stopped');
      put($('#sub'), 'Your agents are not affected. Start it again to see them here.');
    }
  }
  setTimeout(tick, 2000);
  if (s) { render(s); alertChanges(s); } // outside the try, so a bug here shows up in the console
}
tick();
