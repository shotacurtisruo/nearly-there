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

const cards = new Map();
function card(id) {
  if (cards.has(id)) return cards.get(id);
  const el = make('article', 'card');
  const c = { el, open: false };
  const top = make('div', 'top'), left = make('div'), right = make('div', 'eta');
  left.append(c.title = make('h3', 'title'), c.project = make('p', 'project'));
  right.append(c.eta = make('b'), c.etaSub = make('span'));
  top.append(left, right);
  c.trail = make('div', 'trail');
  c.trail.setAttribute('aria-hidden', 'true');
  c.trail.append(c.zone = make('i', 'zone'), c.best = make('i', 'best'), c.past = make('i', 'past'), c.token = make('i', 'token'));
  c.ends = make('div', 'ends');
  c.ends.append(c.began = make('span'), c.finish = make('span', 'finish'));
  c.more = make('button', 'more');
  c.more.type = 'button';
  c.more.onclick = () => { c.open = !c.open; draw(c); };
  el.append(top, c.now = make('p', 'now'), c.trail, c.ends, c.helpers = make('ul', 'helpers'), c.more, c.details = make('div', 'details'));
  cards.set(id, c);
  return c;
}

function draw(c) {
  const { a, at: now } = c;
  const working = a.state === 'working';
  c.el.className = `card ${a.state}`;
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
    c.past.style.width = c.token.style.left = pct(a.elapsed);
    c.zone.style.left = pct(a.elapsed + e.low);
    const best = ((a.elapsed + e.mid) / total) * 100;
    c.best.style.left = `${best}%`;
    c.finish.style.left = `${Math.max(38, Math.min(84, best))}%`;
  }
  put(c.began, `Started ${clock(a.startedAt)}`);
  put(c.finish, e ? `Maybe done around ${finishClock(now, e.mid)}` : '');

  c.helpers.hidden = !a.helpers.length || a.state === 'done' || a.state === 'stopped';
  c.helpers.replaceChildren(...a.helpers.map((h) => {
    const li = make('li');
    const [t] = eta(h, now);
    li.append(make('i', `mark ${h.state}`), make('span', '', h.title), make('span', 'time', t));
    if (h.now) li.append(make('small', '', h.now));
    return li;
  }));

  put(c.more, c.open ? 'Hide details' : 'Show details');
  c.more.setAttribute('aria-expanded', c.open);
  c.details.hidden = !c.open;
  if (c.open) c.details.replaceChildren(...details(a));
}

function details(a) {
  const out = [];
  const add = (title, el) => out.push(make('h3', '', title), el);
  if (a.ask) add('You asked', make('p', '', a.ask));
  if (a.plan && a.plan.length) {
    const ol = make('ol');
    for (const s of a.plan) {
      const li = make('li', s.status);
      li.append(make('i', `mark ${s.status}`), make('span', '', s.text));
      ol.append(li);
    }
    add(`Its to-do list (${a.plan.filter((s) => s.status === 'completed').length} of ${a.plan.length} done)`, ol);
  }
  if (a.activity.length) {
    const ol = make('ol', 'log');
    for (const s of a.activity) {
      const li = make('li');
      li.append(make('span', '', s.words), make('time', '', clock(s.at)));
      ol.append(li);
    }
    add('What it has been doing', ol);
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
  document.title = groups.needs.length ? 'Needs you · Nearly There' : busy ? `${busy} working · Nearly There` : 'Nearly There';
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
  try {
    const s = await (await fetch('/api/state')).json();
    misses = 0;
    render(s);
    alertChanges(s);
  } catch (e) {
    if (++misses >= 3) {
      put($('#headline'), 'Nearly There has stopped');
      put($('#sub'), 'Your agents are not affected. Start it again to see them here.');
    }
  }
  setTimeout(tick, 2000);
}
tick();
