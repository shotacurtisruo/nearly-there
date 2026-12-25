'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { shouldOpen, setAuto } = require('../lib/auto');
const { createServer } = require('../lib/server');

const BIN = path.join(__dirname, '..', 'bin', 'whats-yo-eta.js');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nearly-'));
const input = (id) => JSON.stringify({ session_id: id });

test('opens once per session', () => {
  const dir = temp();
  assert.equal(shouldOpen(input('a'), {}, dir), true);
  assert.equal(shouldOpen(input('a'), {}, dir), false);
  assert.equal(shouldOpen(input('b'), {}, dir), true);
});

test('stays closed when turned off, and comes back when turned on', () => {
  const dir = temp();
  setAuto(false, dir);
  assert.equal(shouldOpen(input('a'), {}, dir), false);
  setAuto(true, dir);
  assert.equal(shouldOpen(input('a'), {}, dir), true);
});

test('stays closed when nobody is at the screen, or the input is odd', () => {
  for (const env of [{ CI: '1' }, { SSH_CONNECTION: 'x' }, { CLAUDE_CODE_REMOTE: 'true' }, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }]) {
    assert.equal(shouldOpen(input('a'), env, temp()), false, JSON.stringify(env));
  }
  for (const bad of ['', '{}', 'null', input('../../x')]) assert.equal(shouldOpen(bad, {}, temp()), false, bad);
});

test('forgets sessions from over a month ago', () => {
  const dir = temp();
  shouldOpen(input('old'), {}, dir);
  fs.utimesSync(path.join(dir, 'opened', 'old'), 0, 0);
  shouldOpen(input('new'), {}, dir);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'opened')), ['new']);
});

const ping = (port) => new Promise((resolve) => {
  http.get({ port, host: '127.0.0.1', path: '/api/ping' }, (res) => {
    let body = '';
    res.on('data', (d) => (body += d)).on('end', () => resolve(JSON.parse(body)));
  }).on('error', () => resolve(null));
});
const freePort = () => new Promise((resolve) => {
  const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

test('four helpers starting at once start one page, silently', async () => {
  const dir = temp(), port = await freePort();
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, CLAUDE_CONFIG_DIR: dir };
  for (const k of ['CI', 'SSH_CONNECTION', 'CLAUDE_CODE_REMOTE', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const hook = () => new Promise((resolve) => {
    const p = spawn(process.execPath, [BIN, '--from-hook', '--no-open', '--port', String(port)], { env });
    let out = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ code, out }));
    p.stdin.end(input('s1'));
  });
  const runs = await Promise.all([hook(), hook(), hook(), hook()]);
  const running = await ping(port);
  try {
    assert.deepEqual(runs, Array(4).fill({ code: 0, out: '' }));
    assert.equal(running.app, 'whats-yo-eta');
  } finally { if (running) process.kill(running.pid); }
});

test('knows when the page is already open', async () => {
  const server = createServer(() => ({})).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  assert.equal((await ping(port)).watched, false);
  await new Promise((r) => http.get({ port, host: '127.0.0.1', path: '/api/state' }, (res) => res.resume().on('end', r)));
  assert.equal((await ping(port)).watched, true);
  server.close(); server.closeAllConnections();
});
