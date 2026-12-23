'use strict';
// Follows one agent's log, row by row, and keeps a picture of its current task.
// A "task" runs from a prompt to the reply that ends it.

const { describe, cleanPrompt, clip } = require('./words');

const ASKS = new Set(['AskUserQuestion', 'ExitPlanMode']);
const ABANDONED_MS = 30 * 60e3;

class Tracker {
  /** onTask(task) is called whenever a task finishes normally. */
  constructor({ onTask } = {}) {
    this.onTask = onTask;
    this.title = null;
    this.ask = null;
    this.cwd = null;
    this.task = null;
    this.lastAt = 0;
  }

  feed(row) {
    if (row.type === 'custom-title') { this.title = row.customTitle || this.title; return; }
    if (row.type === 'ai-title') { this.title = this.title || row.aiTitle || null; return; }
    if (row.type !== 'user' && row.type !== 'assistant') return;
    const at = Date.parse(row.timestamp);
    if (!at || !row.message) return;
    if (row.cwd) this.cwd = row.cwd;
    const content = row.message.content;
    const blocks = Array.isArray(content) ? content : [{ type: 'text', text: String(content || '') }];
    if (row.type === 'user') this.user(row, blocks, at); else this.assistant(row, blocks, at);
    this.lastAt = at;
  }

  user(row, blocks, at) {
    const results = blocks.filter((b) => b.type === 'tool_result');
    if (results.length) {
      if (this.task) for (const r of results) this.result(r, at);
      return;
    }
    const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join(' ');
    if (/^\s*\[Request interrupted by user/.test(text)) {
      if (this.task && !this.task.endedAt) { this.task.endedAt = at; this.task.interrupted = true; this.task.pending.clear(); }
      return;
    }
    const origin = row.origin && row.origin.kind;
    if (row.isMeta && !origin) return;
    const words = cleanPrompt(text);
    const human = !origin || origin === 'human';
    if (human && words) this.ask = clip(words, 400);
    const t = this.task;
    // A message sent while work is under way adds to that task, it doesn't restart the clock.
    if (t && !t.endedAt && at - this.lastAt < ABANDONED_MS) return;
    if (t && t.endedAt) this.finish();
    this.task = {
      startedAt: at, endedAt: null, interrupted: false, waitedMs: 0,
      actions: 0, activity: [], pending: new Map(), plan: null, planDone: [], planIds: new Map(),
    };
  }

  assistant(row, blocks, at) {
    const t = this.task;
    if (!t) return;
    const calls = blocks.filter((b) => b.type === 'tool_use');
    if (calls.length) t.endedAt = null;
    for (const c of calls) {
      t.actions++;
      this.plan(c, at);
      const words = describe(c.name, c.input);
      t.pending.set(c.id, { name: c.name, at, words });
      if (words) {
        const last = t.activity[t.activity.length - 1];
        if (last && last.words === words) last.at = at;
        else t.activity.push({ at, words });
        if (t.activity.length > 12) t.activity.shift();
      }
    }
    // A helper's last act is handing its report back, with no closing reply after it.
    if (calls.length && calls.every((c) => c.name === 'SubagentHandback')) { t.endedAt = at; return; }
    if (!calls.length && ['end_turn', 'stop_sequence', 'max_tokens', 'refusal'].includes(row.message.stop_reason)) {
      t.endedAt = at;
      t.pending.clear();
    }
  }

  result(r, at) {
    const t = this.task;
    const call = t.pending.get(r.tool_use_id);
    if (!call) return;
    t.pending.delete(r.tool_use_id);
    if (ASKS.has(call.name)) t.waitedMs += at - call.at;
    if (call.name === 'TaskCreate') {
      const m = /#(\w+)/.exec(typeof r.content === 'string' ? r.content : JSON.stringify(r.content || ''));
      const step = t.plan && t.plan.find((s) => s.call === r.tool_use_id);
      if (m && step) t.planIds.set(m[1], step);
    }
  }

  // Three ways an agent can publish a to-do list. All become [{text, status}].
  plan(c, at) {
    const t = this.task;
    const i = c.input || {};
    const norm = (list) => list.map((s) => ({
      text: clip(s.content || s.text || s.subject, 120),
      status: ['in_progress', 'completed'].includes(s.status) ? s.status : 'pending',
    }));
    if (c.name === 'TodoWrite' && Array.isArray(i.todos)) t.plan = norm(i.todos);
    else if (c.name === 'TaskCreate') {
      t.plan = t.plan || [];
      t.plan.push({ text: clip(i.subject, 120), status: 'pending', call: c.id });
    } else if (c.name === 'TaskUpdate') {
      const step = t.planIds.get(String(i.taskId));
      if (!step) return;
      if (i.status === 'deleted') t.plan = t.plan.filter((s) => s !== step);
      else if (i.status) step.status = i.status;
    } else if (/__update_plan$/.test(c.name)) {
      if (Array.isArray(i.items)) t.plan = norm(i.items);
      else if (t.plan && i.advance) {
        const cur = t.plan.find((s) => s.status === 'in_progress');
        if (cur) cur.status = 'completed';
        const next = t.plan.find((s) => s.status === 'pending');
        if (next) next.status = 'in_progress';
      } else if (t.plan) {
        for (const n of i.done || []) if (t.plan[n - 1]) t.plan[n - 1].status = 'completed';
        if (t.plan[i.start - 1]) t.plan[i.start - 1].status = 'in_progress';
      }
    } else return;
    if (!t.plan) return;
    const done = t.plan.filter((s) => s.status === 'completed').length;
    const last = t.planDone[t.planDone.length - 1];
    if (!last || last.done !== done || last.total !== t.plan.length) {
      t.planDone.push({ ms: at - t.startedAt - t.waitedMs, done, total: t.plan.length });
    }
  }

  /** Hand a finished task to the history. */
  finish() {
    const t = this.task;
    if (this.onTask && t && t.endedAt && !t.interrupted && t.actions > 0) {
      this.onTask({ ms: Math.max(1000, t.endedAt - t.startedAt - t.waitedMs), actions: t.actions, plan: t.planDone });
    }
  }

  /** Name of the question tool this agent is blocked on, if any. */
  asking() {
    if (!this.task) return null;
    for (const p of this.task.pending.values()) if (ASKS.has(p.name)) return p;
    return null;
  }

  now() {
    const t = this.task;
    if (!t) return null;
    const running = [...t.pending.values()].filter((p) => p.words);
    if (running.length) return running[running.length - 1].words;
    return t.actions ? 'Thinking about what to do next' : 'Reading your request';
  }
}

module.exports = { Tracker };
