'use strict';
// How long did earlier work take? Read once from past logs, kept in memory only.

const fs = require('fs');
const path = require('path');
const { Tracker } = require('./tracker');
const { readRange, rows } = require('./logfile');

const pause = () => new Promise((r) => setImmediate(r));
const list = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };

function findLogs(projects) {
  const sessions = [], helpers = [];
  for (const p of list(projects)) {
    if (!p.isDirectory()) continue;
    const dir = path.join(projects, p.name);
    for (const f of list(dir)) {
      if (f.isFile() && f.name.endsWith('.jsonl')) sessions.push(path.join(dir, f.name));
      if (!f.isDirectory()) continue;
      const sub = path.join(dir, f.name, 'subagents');
      for (const h of list(sub)) if (h.name.endsWith('.jsonl')) helpers.push(path.join(sub, h.name));
    }
  }
  return { sessions, helpers };
}

const newest = (files, n) => files
  .map((f) => { try { return [f, fs.statSync(f).mtimeMs]; } catch { return [f, 0]; } })
  .sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);

async function scan(files, mb) {
  const out = [];
  for (const f of files) {
    await pause();
    try {
      const size = fs.statSync(f).size;
      const tracker = new Tracker({ onTask: (t) => out.push(t) });
      for (const r of rows(readRange(f, Math.max(0, size - mb * 1048576), size))) tracker.feed(r);
      tracker.finish();
    } catch { /* unreadable log: skip it */ }
  }
  return out;
}

async function loadHistory(projects) {
  const { sessions, helpers } = findLogs(projects);
  return {
    session: await scan(newest(sessions, 60), 8),
    helper: await scan(newest(helpers, 300), 2),
  };
}

module.exports = { loadHistory };
