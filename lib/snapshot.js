'use strict';
// Gathers every recent agent into one plain object for the page.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { Tracker } = require('./tracker');
const { LogFile } = require('./logfile');
const { loadHistory } = require('./history');
const { estimate } = require('./estimate');
const { clip } = require('./words');

const RECENT_MS = 12 * 3600e3;
const QUIET_MS = 10 * 60e3;

const list = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** The work folder an agent belongs to. Copies Claude Code makes of a project (worktrees) count as that project. */
function workFolder(cwd) {
  if (!cwd) return { folder: '', project: 'Other' };
  if (/scratch/i.test(cwd)) return { folder: 'quick', project: 'Quick chats' };
  const folder = cwd.replace(/[\\/]\.claude[\\/]worktrees[\\/].*$/, '').replace(/(.)[\\/]+$/, '$1');
  return { folder, project: folder === os.homedir() ? 'Home folder' : folder.split(/[\\/]/).pop() || folder };
}

/** Agents can move around while they work. Claude Code names the log's folder after where the session began. */
function startedIn(cwd, file) {
  const name = path.basename(path.dirname(file));
  for (let dir = cwd; dir; dir = path.dirname(dir)) {
    if (dir.replace(/[^a-zA-Z0-9]/g, '-') === name) return dir;
    if (dir === path.dirname(dir)) break;
  }
  return cwd;
}

/** An agent can't finish before the helpers it is waiting for. */
function withHelpers(own, helpers) {
  const running = helpers.filter((h) => h.state === 'working').map((h) => h.estimate);
  const unknown = running.find((e) => e.reason);
  if (own.reason || unknown) return own.reason ? own : unknown;
  const most = (k) => Math.max(own[k], ...running.map((e) => e[k]));
  return { ...own, low: most('low'), mid: most('mid'), high: most('high') };
}

class Watcher {
  constructor(root = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')) {
    this.root = root;
    this.projects = path.join(root, 'projects');
    this.logs = new Map();
    this.history = null;
    this.reload();
    setInterval(() => this.reload(), 15 * 60e3).unref();
  }

  reload() {
    return loadHistory(this.projects).then((h) => { this.history = h; }, () => { this.history = this.history || { session: [], helper: [] }; });
  }

  follow(file) {
    let log = this.logs.get(file);
    if (!log) this.logs.set(file, log = new LogFile(file, () => new Tracker()));
    log.refresh();
    return log.tracker;
  }

  liveSessions() {
    const live = new Map();
    const dir = path.join(this.root, 'sessions');
    for (const f of list(dir)) {
      if (!f.endsWith('.json')) continue;
      const s = json(path.join(dir, f));
      if (s && s.sessionId && s.pid && alive(s.pid)) live.set(s.sessionId, s);
    }
    return live;
  }

  snapshot(now = Date.now()) {
    const live = this.liveSessions();
    const newest = new Map(); // a session that moved folders can have two logs
    for (const p of list(this.projects)) {
      for (const f of list(path.join(this.projects, p))) {
        if (!f.endsWith('.jsonl')) continue;
        const file = path.join(this.projects, p, f);
        const at = mtime(file), id = f.slice(0, -6);
        if (now - at > RECENT_MS && (live.get(id) || {}).status !== 'busy') continue;
        if (!newest.has(id) || newest.get(id).at < at) newest.set(id, { file, at });
      }
    }
    const agents = [];
    for (const [id, { file }] of newest) {
      try {
        const a = this.session(id, file, live.get(id), now);
        if (a) agents.push(a);
      } catch { /* one unreadable log must not blank the page */ }
    }
    return { now, ready: !!this.history, agents };
  }

  session(id, file, live, now) {
    const tr = this.follow(file);
    const t = tr.task;
    if (!t) return null;
    const helpers = this.helpers(file.slice(0, -6), live, t, now);
    const asking = !t.endedAt && tr.asking();
    let state;
    if (live && (live.status === 'waiting' || (asking && live.status !== 'idle'))) state = 'needs-you';
    else if (live && live.status === 'busy') state = 'working';
    else if (helpers.some((h) => h.state === 'working')) state = 'working';
    else if (t.endedAt && !t.interrupted) state = 'done';
    else if (live && !live.status && !t.interrupted) state = 'working';
    else state = 'stopped';
    // Between replies the log says "ended" a moment before the session reports idle.
    const a = this.describe(tr, state, 'session', now);
    a.id = id;
    a.title = clip(tr.title || (live && live.nameSource === 'user' && live.name) || tr.ask || 'Untitled task', 90);
    Object.assign(a, workFolder(startedIn(tr.cwd || (live && live.cwd), file)));
    a.ask = tr.ask;
    a.helpers = helpers;
    if (state === 'working' && t.endedAt) {
      const n = helpers.filter((h) => h.state === 'working').length;
      a.now = n ? `Waiting for ${n === 1 ? 'its helper' : `${n} helpers`} to finish` : 'Finishing up';
    }
    if (a.estimate) a.estimate = withHelpers(a.estimate, helpers);
    if (state === 'needs-you') {
      a.now = asking ? asking.words : 'Waiting for your permission to continue';
    }
    return a;
  }

  helpers(base, live, parentTask, now) {
    const dir = path.join(base, 'subagents');
    const out = [];
    for (const f of list(dir)) {
      if (!f.endsWith('.jsonl')) continue;
      const file = path.join(dir, f);
      const touched = mtime(file);
      if (now - touched > RECENT_MS) continue;
      const meta = json(file.slice(0, -6) + '.meta.json') || {};
      const tr = this.follow(file);
      const t = tr.task;
      if (!t) continue;
      const running = live && !t.endedAt && !meta.finished && !meta.stoppedByUser && touched >= (live.startedAt || 0);
      if (!running && t.startedAt < parentTask.startedAt) continue;
      const h = this.describe(tr, running ? 'working' : t.endedAt || meta.finished ? 'done' : 'stopped', 'helper', now);
      h.id = f.slice(0, -6);
      h.title = clip(meta.description || tr.ask || 'Helping out', 80);
      out.push(h);
    }
    return out.sort((x, y) => x.startedAt - y.startedAt);
  }

  describe(tr, state, kind, now) {
    const t = tr.task;
    const working = state === 'working';
    const active = working || state === 'needs-you';
    const end = active ? now : t.endedAt || tr.lastAt;
    // Time spent waiting for the person is not time spent working.
    const asking = tr.asking();
    const waited = t.waitedMs + (active && asking ? now - asking.at : 0);
    const elapsed = Math.max(0, end - t.startedAt - waited);
    return {
      state, startedAt: t.startedAt, endedAt: active ? null : end, elapsed,
      now: active ? tr.now() : null,
      waitingSince: state === 'needs-you' ? (asking ? asking.at : tr.lastAt) : null,
      quietFor: working && now - tr.lastAt > QUIET_MS ? now - tr.lastAt : null,
      estimate: working ? (this.history ? estimate(this.history[kind], elapsed, !!t.plan) : { reason: 'loading' }) : null,
      plan: t.plan ? t.plan.map(({ text, status }) => ({ text, status })) : null,
      activity: t.activity.slice(-8).reverse(),
    };
  }
}

module.exports = { Watcher, workFolder, startedIn, withHelpers };
