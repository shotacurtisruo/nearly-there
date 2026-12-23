'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Tracker } = require('../lib/tracker');
const { describe, cleanPrompt } = require('../lib/words');
const { ask, call, result, reply } = require('./rows');

const follow = (...rows) => {
  const done = [], t = new Tracker({ onTask: (x) => done.push(x) });
  rows.forEach((r) => t.feed(r));
  return { t, done };
};

test('follows a task from request to reply', () => {
  const { t, done } = follow(ask(0, 'Fix the form'), call(5, 'Read', { file_path: '/a/form.js' }, 'r'));
  assert.equal(t.now(), 'Reading form.js');
  t.feed(result(6, 'r'));
  assert.equal(t.now(), 'Thinking about what to do next');
  t.feed(reply(60)); t.finish();
  assert.equal(done[0].ms, 60000);
});

test('a message sent mid-task does not restart the clock', () => {
  const { t } = follow(ask(0, 'Fix it'), call(5, 'Bash', { command: 'ls' }), ask(30, 'also the footer'));
  assert.equal(t.task.startedAt, Date.parse('2026-01-05T09:00:00Z'));
  assert.equal(t.ask, 'also the footer');
});

test('time spent waiting for the person is not counted', () => {
  const { t, done } = follow(ask(0, 'Go'), call(10, 'AskUserQuestion', {}, 'q'));
  assert.ok(t.asking());
  t.feed(result(310, 'q')); t.feed(reply(320)); t.finish();
  assert.equal(t.asking(), null);
  assert.equal(done[0].ms, 20000);
});

test('interrupted tasks do not teach the estimate', () => {
  const { t, done } = follow(ask(0, 'Go'), call(5, 'Bash', { command: 'ls' }), ask(9, '[Request interrupted by user]'));
  t.finish();
  assert.ok(t.task.interrupted);
  assert.equal(done.length, 0);
});

test('a helper ends when it hands its report back', () => {
  const { t } = follow(ask(0, 'Look'), call(50, 'SubagentHandback', { message: 'x' }, 'h'), result(51, 'h'));
  assert.ok(t.task.endedAt);
});

test('reads all three kinds of to-do list', () => {
  const statuses = (t) => t.task.plan.map((s) => s.status);
  const todo = follow(ask(0, 'Go'), call(1, 'TodoWrite', { todos: [{ content: 'A', status: 'completed' }, { content: 'B', status: 'in_progress' }] })).t;
  assert.deepEqual(statuses(todo), ['completed', 'in_progress']);
  const tasks = follow(ask(0, 'Go'), call(1, 'TaskCreate', { subject: 'A' }, 'c'), result(2, 'c', 'Task #7 created'), call(3, 'TaskUpdate', { taskId: '7', status: 'completed' })).t;
  assert.deepEqual(statuses(tasks), ['completed']);
  const app = follow(ask(0, 'Go'), call(1, 'mcp__x__update_plan', { items: [{ content: 'A', status: 'in_progress' }, { content: 'B', status: 'pending' }] }), call(2, 'mcp__x__update_plan', { advance: true })).t;
  assert.deepEqual(statuses(app), ['completed', 'in_progress']);
});

test('describes tools in plain words', () => {
  assert.equal(describe('Bash', { command: 'npm test' }), 'Running tests to check the work');
  assert.equal(describe('Bash', { command: 'x', description: 'Resize the photos' }), 'Resize the photos');
  assert.equal(describe('WebFetch', { url: 'https://www.example.com/a' }), 'Reading a page on example.com');
  assert.equal(describe('mcp__google_drive__search_files', {}), 'Using google drive (search files)');
  assert.equal(describe('Edit', null), 'Making changes to a file');
});

test('shows only what the person typed', () => {
  assert.equal(cleanPrompt('<system-reminder>noise</system-reminder> Fix <b>it</b>'), 'Fix <b>it</b>');
  assert.equal(cleanPrompt('is 3 < 5?'), 'is 3 < 5?');
});
