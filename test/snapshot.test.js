'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { Watcher, withHelpers } = require('../lib/snapshot');
const { createServer } = require('../lib/server');
const { T0, ask, call, result, reply } = require('./rows');

function world(status, rows) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nearly-'));
  const dir = path.join(root, 'projects', 'p');
  fs.mkdirSync(path.join(dir, 's1', 'subagents'), { recursive: true });
  fs.mkdirSync(path.join(root, 'sessions'));
  if (status) fs.writeFileSync(path.join(root, 'sessions', '1.json'), JSON.stringify({ pid: process.pid, sessionId: 's1', status, startedAt: 0 }));
  const log = path.join(dir, 's1.jsonl');
  const write = (file, list) => fs.appendFileSync(file, list.map((r) => JSON.stringify(r) + '\n').join(''));
  write(log, rows);
  const w = new Watcher(root);
  return { w, log, write, helperDir: path.join(dir, 's1', 'subagents'), only: () => w.snapshot(T0 + 60000).agents[0] };
}

test('works out each state', () => {
  const busy = [ask(0, 'Go'), call(5, 'Read', { file_path: 'a.txt' }, 'a')];
  assert.equal(world('busy', busy).only().state, 'working');
  assert.equal(world('waiting', busy).only().state, 'needs-you');
  assert.equal(world('busy', [...busy, call(6, 'AskUserQuestion', {})]).only().state, 'needs-you');
  assert.equal(world('idle', [...busy, reply(9)]).only().state, 'done');
  assert.equal(world(null, busy).only().state, 'stopped');
});

test('picks up new lines, including one written in two halves', () => {
  const x = world('busy', [ask(0, 'Go')]);
  assert.equal(x.only().now, 'Reading your request');
  const line = JSON.stringify(call(5, 'Read', { file_path: 'menu – été.txt' }, 'a')) + '\n';
  const buf = Buffer.from(line), cut = buf.indexOf(Buffer.from('é')) + 1;
  fs.appendFileSync(x.log, buf.subarray(0, cut));
  assert.equal(x.only().now, 'Reading your request');
  fs.appendFileSync(x.log, buf.subarray(cut));
  assert.equal(x.only().now, 'Reading menu – été.txt');
  x.write(x.log, [result(6, 'a')]);
  assert.equal(x.only().now, 'Thinking about what to do next');
});

test('shows helpers and waits for them', () => {
  const x = world('idle', [ask(0, 'Go'), call(5, 'Agent', { description: 'x' }, 'a'), result(6, 'a'), reply(7)]);
  x.write(path.join(x.helperDir, 'agent-1.jsonl'), [ask(5, 'Look'), call(6, 'Grep', {})]);
  fs.writeFileSync(path.join(x.helperDir, 'agent-1.meta.json'), JSON.stringify({ description: 'Find the menu' }));
  const a = x.only();
  assert.equal(a.state, 'working');
  assert.equal(a.now, 'Waiting for its helper to finish');
  assert.equal(a.helpers[0].title, 'Find the menu');
});

test('never promises to finish before its helpers', () => {
  const own = { low: 1, mid: 2, high: 9 };
  const helper = (state, estimate) => ({ state, estimate });
  assert.deepEqual(withHelpers(own, [helper('working', { low: 3, mid: 5, high: 7 }), helper('done', null)]), { low: 3, mid: 5, high: 9 });
  assert.equal(withHelpers(own, [helper('working', { reason: 'unusual' })]).reason, 'unusual');
});

test('only answers to its own address', async () => {
  const server = createServer(() => ({ ok: true })).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const get = (host) => new Promise((r) => http.get({ port: server.address().port, host: '127.0.0.1', path: '/api/state', headers: { host } }, (res) => { res.resume(); r(res.statusCode); }));
  assert.equal(await get('localhost:4747'), 200);
  assert.equal(await get('evil.example'), 403);
  server.close(); server.closeAllConnections();
});
