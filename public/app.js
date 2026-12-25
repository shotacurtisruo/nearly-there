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
const finishTime = (now, left) => {
  const step = left > 10 * MIN ? 5 * MIN : MIN;
  return Math.round((now + left) / step) * step;
};
/** Splits "Sat 4:35 PM" into "4:35" and "PM Sat", so the big numbers can stand alone. */
function bigClock(t) {
  const d = new Date(t);
  const parts = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }).formatToParts(d);
  const period = parts.filter((p) => p.type === 'dayPeriod').map((p) => p.value).join('');
  const time = parts.filter((p) => p.type !== 'dayPeriod').map((p) => p.value).join('').trim();
  const day = new Date().toDateString() === d.toDateString() ? '' : d.toLocaleDateString([], { weekday: 'long' });
  return [time, [period, day].filter(Boolean).join(' ')];
}

const WHY = {
  loading: ['One sec', 'looking at past tasks'],
  learning: ['No guess yet', 'still learning your pace'],
  unusual: ['Hard to say', 'longer than almost any past task'],
};
function eta(a, now) {
  if (a.state === 'needs-you') return ['Your turn', `waiting ${span(now - a.waitingSince)}`];
  if (a.state === 'done') return [`Done ${clock(a.endedAt)}`, ''];
  if (a.state === 'stopped') return [`Stopped ${clock(a.endedAt)}`, ''];
  const e = a.estimate;
  if (e.reason) return WHY[e.reason];
  return [e.mid < MIN ? 'Any second' : span(e.mid), `around ${clock(finishTime(now, e.mid))}`];
}

// ---- Tiny DOM helpers. Text always goes in as text, never as HTML.
function make(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };

const isLive = (a) => a.state === 'working' || a.state === 'needs-you';

// ---- The pixel bar: ink for the time so far, yellow for the stretch where it is likely to finish.
const ROWS = 3, PITCH = 9;
const RAGGED = [0, 1.4, 0.7]; // each row starts a little further along, so the edges look torn
function pixels(c) {
  if (!c.span || !c.trail.clientWidth) return;
  const cols = Math.max(12, Math.floor((c.trail.clientWidth + 2) / PITCH));
  if (c.cols !== cols) {
    c.trail.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    c.trail.replaceChildren(...Array.from({ length: cols * ROWS }, () => make('i')));
    c.cols = cols;
  }
  const [past, zone] = c.span.map((part) => part * cols);
  [...c.trail.children].forEach((el, i) => {
    const row = Math.floor(i / cols), col = i % cols, at = col + RAGGED[row];
    const on = at < past || (col === 0 && row === 0), likely = !on && at >= zone;
    const lively = on ? at > past - 3.5 : likely && (col * 7 + row * 5) % 9 === 0;
    const cls = `${on ? 'past' : likely ? 'zone' : ''}${lively ? ` flicker f${(col * 3 + row * 2) % 5}` : ''}`;
    if (el.className !== cls) el.className = cls; // untouched pixels keep their rhythm
  });
}
const resized = new ResizeObserver((list) => { for (const { target } of list) pixels(target.card); });

const cards = new Map();
function card(a) {
  const key = `${isLive(a)} ${a.id}`; // a finished agent gets a smaller row
  if (cards.has(key)) return cards.get(key);
  const c = { el: make('article'), open: false };
  const top = make('div', 'top'), names = make('div'), right = make('p', 'eta');
  const h = make('h3', 'title');
  h.append(c.title = make('button'));
  c.title.type = 'button';
  names.append(h, c.now = make('p', 'now'));
  right.append(c.eta = make('b'), c.etaSub = make('span'));
  top.append(names, right);
  top.onclick = () => { if (!String(getSelection())) { c.open = !c.open; draw(c); } };
  c.trail = make('div', 'trail');
  c.trail.setAttribute('aria-hidden', 'true');
  c.trail.card = c;
  resized.observe(c.trail);
  c.ends = make('div', 'ends');
  c.ends.append(c.began = make('span'), c.likely = make('span'));
  c.el.append(top, c.trail, c.ends, c.helpers = make('ul', 'helpers'), c.details = make('div', 'details'));
  cards.set(key, c);
  return c;
}

function draw(c) {
  const { a, at: now } = c;
  c.el.className = isLive(a) ? `live ${a.state}` : 'past-one';
  put(c.title, a.title);
  c.title.setAttribute('aria-expanded', c.open);
  const [big, small] = eta(a, now);
  put(c.eta, big); put(c.etaSub, small);
  c.now.hidden = !a.now;
  put(c.now, a.quietFor ? `${a.now}. No news for ${span(a.quietFor)}, so this may be a long step.` : a.now || '');

  const e = a.estimate && !a.estimate.reason ? a.estimate : null;
  c.trail.hidden = !e; c.ends.hidden = a.state !== 'working';
  if (e) {
    const total = a.elapsed + e.high, part = (ms) => Math.max(0.01, Math.min(0.98, ms / total));
    c.span = [part(a.elapsed), part(a.elapsed + e.low)];
    pixels(c);
  }
  put(c.began, `Started ${clock(a.startedAt)}`);
  put(c.likely, !e ? '' : e.slow ? 'Taking longer than most' : `Likely ${range(e.low, e.high)}`);

  c.helpers.hidden = !a.helpers.length || !isLive(a);
  const helpersNow = JSON.stringify(a.helpers.map((h) => [h.state, h.title, h.now, eta(h, now)[0]]));
  if (c.helpersShown !== helpersNow) {
    c.helpers.replaceChildren(...a.helpers.map((h) => {
      const li = make('li', h.state);
      li.append(make('span', '', h.title), make('span', 'time', h.state === 'done' ? 'Done' : h.state === 'stopped' ? 'Stopped' : eta(h, now)[0]));
      if (h.now) li.append(make('small', '', h.now));
      return li;
    }));
    c.helpersShown = helpersNow;
  }

  c.details.hidden = !c.open;
  const detailsNow = JSON.stringify([a.ask, a.plan, a.activity]);
  if (c.open && c.detailsShown !== detailsNow) { c.details.replaceChildren(...details(a)); c.detailsShown = detailsNow; }
}

function details(a) {
  const out = [];
  const add = (title, el) => out.push(make('h4', '', title), el);
  if (!isLive(a)) out.push(make('p', '', `${a.state === 'done' ? 'Finished' : 'Stopped'} after ${span(a.elapsed)}`));
  if (a.ask) add('You asked', make('p', '', a.ask));
  if (a.plan && a.plan.length) {
    const ol = make('ol', 'plan');
    for (const s of a.plan) {
      const li = make('li', s.status);
      li.append(make('span', '', s.text));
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

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function hero(s) {
  const needs = s.agents.filter((a) => a.state === 'needs-you'), work = s.agents.filter((a) => a.state === 'working');
  const known = work.filter((a) => !a.estimate.reason);
  let lead = '', big, period = '', sub;
  if (known.length) {
    [big, period] = bigClock(finishTime(s.now, Math.max(...known.map((a) => a.estimate.mid))));
    lead = work.length === 1 ? 'Done around' : 'All done around';
  } else if (work.length) big = 'On it';
  else if (needs.length) big = 'Your turn';
  else big = 'All quiet';

  if (work.length) {
    const folders = [...new Set(work.map((a) => a.folder))];
    sub = `${plural(work.length, 'agent')} working ${folders.length === 1 ? `in ${work[0].project}` : `across ${folders.length} folders`}.`;
    if (known.length < work.length) sub += known.length ? ` No guess yet for ${work.length - known.length} of them.` : ' No guess yet on the time.';
  } else sub = needs.length ? '' : s.agents.length ? 'Nothing is running. Recent work is below.' : 'Start something in Claude Code and it will show up here.';

  put($('#lead'), lead); $('#lead').hidden = !lead;
  put($('#headline'), big); put($('#period'), period);
  const call = needs.length ? `${plural(needs.length, 'agent')} ${needs.length === 1 ? 'needs' : 'need'} an answer from you in Claude Code.` : '';
  if ($('#sub').textContent !== `${call} ${sub}`.trim()) {
    $('#sub').replaceChildren(...(call ? [make('b', '', call), sub && ` ${sub}`] : [sub]).filter(Boolean));
  }
  document.body.dataset.mood = needs.length ? 'needs' : work.length ? 'working' : 'quiet';
  document.title = `${needs.length ? 'Your turn' : known.length ? `${big} ${period}`.trim() : big} – What’s Yo ETA`;
}

const FEW = 3;
const folders = new Map();
function folder(key) {
  if (folders.has(key)) return folders.get(key);
  const f = { el: make('section', 'folder'), all: false };
  const head = make('div');
  head.append(f.name = make('h2'), f.count = make('p', 'count'));
  const body = make('div');
  body.append(f.live = make('div'), f.pastBox = make('div', 'past-list'));
  f.pastBox.append(f.past = make('div'), f.more = make('button', 'all'));
  f.more.type = 'button';
  f.more.onclick = () => { f.all = !f.all; drawFolder(f); };
  f.el.append(head, body);
  folders.set(key, f);
  return f;
}

/** Puts exactly these elements in the box, in order, without rebuilding the ones already there. */
function arrange(box, els) {
  els.forEach((el, i) => { if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null); });
  while (box.children.length > els.length) box.lastChild.remove();
}

function drawFolder(f) {
  const { agents, now } = f;
  const show = (list) => list.map((a) => { const c = card(a); c.a = a; c.at = now; draw(c); return c.el; });
  const needs = agents.filter((a) => a.state === 'needs-you').sort((a, b) => a.waitingSince - b.waitingSince);
  const work = agents.filter((a) => a.state === 'working').sort((a, b) => a.startedAt - b.startedAt);
  const past = agents.filter((a) => !isLive(a)).sort((a, b) => b.endedAt - a.endedAt);
  put(f.name, agents[0].project);
  put(f.count, [needs.length && (needs.length === 1 ? '1 needs you' : `${needs.length} need you`), work.length && `${work.length} working`].filter(Boolean).join(', ')
    || `${past.length} finished`);
  arrange(f.live, show([...needs, ...work]));
  f.live.className = needs.length + work.length ? 'live-list' : '';
  f.pastBox.hidden = !past.length;
  arrange(f.past, show(f.all ? past : past.slice(0, FEW)));
  f.more.hidden = past.length <= FEW;
  put(f.more, f.all ? 'Show fewer' : `Show ${past.length - FEW} more finished`);
}

function render(s) {
  hero(s);
  const groups = new Map();
  for (const a of s.agents) groups.set(a.folder, [...(groups.get(a.folder) || []), a]);
  const rank = (list) => (list.some((a) => a.state === 'needs-you') ? 0 : list.some((a) => a.state === 'working') ? 1 : 2);
  const latest = (list) => Math.max(...list.map((a) => a.endedAt || a.startedAt));
  const order = [...groups].sort(([, a], [, b]) => rank(a) - rank(b) || latest(b) - latest(a));
  arrange($('#folders'), order.map(([key, agents]) => {
    const f = folder(key);
    f.agents = agents; f.now = s.now;
    drawFolder(f);
    return f.el;
  }));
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
      put($('#lead'), ''); put($('#period'), '');
      put($('#headline'), 'Stopped');
      document.body.dataset.mood = 'quiet';
      put($('#sub'), 'This page has stopped updating, but your agents are not affected. Start What’s Yo ETA again to see them here.');
    }
  }
  setTimeout(tick, 2000);
  if (s) { render(s); alertChanges(s); } // outside the try, so a bug here shows up in the console
}
tick();
