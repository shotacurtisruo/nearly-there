#!/usr/bin/env node
'use strict';
const http = require('http');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const at = args.indexOf('--port');
const port = at >= 0 ? Number(args[at + 1]) : 4747;

const HELP = `What’s Yo ETA: see what your Claude Code agents are doing and when they might finish.

  whats-yo-eta               open the page
  whats-yo-eta --background  open it and keep it running after this window closes
  whats-yo-eta --stop        stop it
  whats-yo-eta --demo        open it with made-up agents
  whats-yo-eta --accuracy    check the time estimates against your own past tasks
  whats-yo-eta --port 5000   use a different port (default 4747)
  whats-yo-eta --no-open     don't open the browser
  whats-yo-eta --auto-open off   (plugin) don't open by itself when helpers start; "on" undoes it`;

function open(url) {
  if (has('--no-open')) return;
  const [cmd, a] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  spawn(cmd, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

async function showAccuracy() {
  const { loadHistory } = require('../lib/history');
  const { accuracy } = require('../lib/estimate');
  const os = require('os'), path = require('path');
  const h = await loadHistory(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects'));
  for (const [name, past] of [['Main agents', h.session], ['Helpers', h.helper]]) {
    const r = accuracy(past);
    console.log(`\n${name}: ${r.tasks} past tasks`);
    console.log(r.checks
      ? `  The real finish fell inside the "likely" range ${Math.round(r.inside * 100)}% of the time (aim: 70%).\n  The single best guess was typically off by a factor of ${r.typicalFactor.toFixed(1)}.`
      : '  Not enough finished tasks to check yet.');
  }
}

const url = `http://localhost:${port}`;

/** Is a copy of What’s Yo ETA already on this port? Resolves to its details, or null. */
const ping = () => new Promise((resolve) => {
  const req = http.get(`http://127.0.0.1:${port}/api/ping`, { timeout: 2000 }, (res) => {
    let body = '';
    res.on('data', (d) => (body += d)).on('end', () => {
      try { const r = JSON.parse(body); resolve(r.app === 'whats-yo-eta' ? r : null); } catch { resolve(null); }
    });
  });
  req.on('timeout', () => req.destroy()).on('error', () => resolve(null));
});

/** Run by the plugin when a session starts a helper. Stays silent: nobody asked for this output. */
async function fromHook() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  if (!require('../lib/auto').shouldOpen(input)) return;
  const running = await ping();
  if (running && running.watched) return; // already open in a tab
  console.log = console.error = () => {};
  await background();
  process.exitCode = 0;
}

function autoOpen() {
  const choice = args[args.indexOf('--auto-open') + 1];
  if (choice !== 'on' && choice !== 'off') { console.error('Use --auto-open on or --auto-open off'); process.exitCode = 1; return; }
  require('../lib/auto').setAuto(choice === 'on');
  console.log(choice === 'on' ? 'The page will open by itself when a session starts a helper.' : 'The page will no longer open by itself.');
}

async function stop() {
  const running = await ping();
  if (!running) return console.log('What’s Yo ETA is not running.');
  process.kill(running.pid);
  console.log('Stopped.');
}

async function background() {
  if (!(await ping())) {
    const pass = args.filter((a) => a !== '--background' && a !== '--from-hook').concat('--no-open');
    spawn(process.execPath, [__filename, ...pass], { stdio: 'ignore', detached: true }).unref();
    for (let i = 0; i < 25 && !(await ping()); i++) await new Promise((r) => setTimeout(r, 200));
    if (!(await ping())) {
      console.error(`Could not start. Port ${port} may be in use by something else. Try --port ${port + 1}`);
      process.exitCode = 1;
      return;
    }
  }
  console.log(`What’s Yo ETA is running at ${url}`);
  open(url);
}

function start() {
  const { createServer } = require('../lib/server');
  let getState;
  if (has('--demo')) getState = require('../lib/demo').demo(Date.now());
  else {
    const { Watcher } = require('../lib/snapshot');
    const w = new Watcher();
    getState = () => w.snapshot();
  }
  const server = createServer(getState);
  server.on('error', async (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    if (await ping()) { console.log(`Already running at ${url}`); open(url); return; }
    console.error(`Port ${port} is in use by something else. Try --port ${port + 1}`);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`What’s Yo ETA is running at ${url}\nKeep this open. Press Ctrl+C to stop.`);
    open(url);
  });
}

if (has('--help') || has('-h')) console.log(HELP);
else if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('--port needs a number from 1 to 65535'); process.exitCode = 1; }
else if (has('--auto-open')) autoOpen();
else if (has('--from-hook')) fromHook().catch(() => {});
else if (has('--accuracy')) showAccuracy();
else if (has('--stop')) stop();
else if (has('--background')) background();
else start();
