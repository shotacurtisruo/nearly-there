'use strict';
// Decides whether the page should open by itself when a session starts a helper.

const fs = require('fs');
const os = require('os');
const path = require('path');

const KEEP_MS = 30 * 24 * 3600e3;
const home = () => path.join(os.homedir(), '.whats-yo-eta');
const offFile = (dir) => path.join(dir, 'auto-open-off');

function setAuto(on, dir = home()) {
  fs.mkdirSync(dir, { recursive: true });
  if (on) fs.rmSync(offFile(dir), { force: true });
  else fs.writeFileSync(offFile(dir), '');
}

/** Is a person likely to be sitting at this computer, in front of this session? */
function attended(env) {
  if (env.CI || env.SSH_CONNECTION || env.CLAUDE_CODE_REMOTE === 'true') return false;
  return !/^sdk/.test(env.CLAUDE_CODE_ENTRYPOINT || ''); // scripts, such as `claude -p`
}

/** True only for the first caller per session, even when several helpers start at once. */
function claim(sessionId, dir = home(), now = Date.now()) {
  if (!/^[\w-]{1,100}$/.test(sessionId || '')) return false;
  const opened = path.join(dir, 'opened');
  fs.mkdirSync(opened, { recursive: true });
  try { fs.writeFileSync(path.join(opened, sessionId), '', { flag: 'wx' }); } catch (e) {
    if (e.code === 'EEXIST') return false;
    throw e;
  }
  for (const f of fs.readdirSync(opened)) {
    const file = path.join(opened, f);
    try { if (now - fs.statSync(file).mtimeMs > KEEP_MS) fs.unlinkSync(file); } catch { /* another session got there first */ }
  }
  return true;
}

function shouldOpen(input, env = process.env, dir = home()) {
  let sessionId;
  try { sessionId = JSON.parse(input).session_id; } catch { return false; }
  return attended(env) && !fs.existsSync(offFile(dir)) && claim(sessionId, dir);
}

module.exports = { shouldOpen, setAuto };
