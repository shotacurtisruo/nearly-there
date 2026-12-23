'use strict';
// Turns tool calls into sentences a non-programmer can read.

const path = require('path');

const clip = (s, n) => {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
};

const file = (p) => (p ? path.basename(String(p)) : 'a file');

const site = (u) => {
  try { return new URL(/^https?:/.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, ''); }
  catch { return 'a website'; }
};

const COMMANDS = [
  [/\b(jest|vitest|pytest|rspec|(npm|yarn|pnpm|bun|go|cargo|flutter|swift|node) (run )?(--)?test)\b/, 'Running tests to check the work'],
  [/\bgit (commit|add)\b/, 'Saving a snapshot of the work'],
  [/\bgit push\b/, 'Uploading the work'],
  [/\bgit (clone|pull|fetch)\b/, 'Downloading the latest version'],
  [/\bgit\b/, 'Looking through the project history'],
  [/\b(npm|yarn|pnpm|bun|pip3?|brew|gem|poetry|uv) (install|i|add|ci|sync)\b/, 'Installing something it needs'],
  [/\b(lint|eslint|prettier|ruff|tsc|mypy)\b/, 'Checking for mistakes'],
  [/\b(build|make|xcodebuild|gradle|compile)\b/, 'Putting the project together'],
  [/\b(curl|wget)\b/, 'Fetching something from the internet'],
  [/^\s*(cat|head|tail|sed -n|less|wc|ls|find|tree|grep|rg|pwd|cd [^&;]+ && (cat|ls|grep|rg|find|head))\b/, 'Looking through files'],
  [/^\s*sleep\b/, 'Waiting for something to finish'],
];

function command(cmd) {
  for (const [re, words] of COMMANDS) if (re.test(cmd)) return words;
  return 'Running a command';
}

function connector(name) {
  const parts = name.split('__');
  const server = (parts[1] || '').replace(/^claude[_-]ai[_-]/i, '');
  const action = parts.slice(2).join(' ').replace(/[_-]+/g, ' ').trim();
  if (/browser|chrome|playwright|puppeteer/i.test(server)) return 'Using a web browser';
  if (/simulator/i.test(server)) return 'Trying the app in a phone simulator';
  // Some servers are named by a bare id, which tells a reader nothing.
  if (/^[0-9a-f]{8}-/.test(server)) return action ? `Using a connected app (${action})` : 'Using a connected app';
  return `Using ${server.replace(/[_-]+/g, ' ').trim() || 'a connected app'}${action ? ` (${action})` : ''}`;
}

/** One line describing a tool call. Returns null for housekeeping nobody needs to see. */
function describe(name, input) {
  const i = input && typeof input === 'object' ? input : {};
  switch (name) {
    case 'Read': return `Reading ${file(i.file_path)}`;
    case 'Write': return `Writing ${file(i.file_path)}`;
    case 'Edit': case 'MultiEdit': return `Making changes to ${file(i.file_path)}`;
    case 'NotebookEdit': return `Making changes to ${file(i.notebook_path)}`;
    case 'Bash': case 'PowerShell':
      return i.description ? clip(i.description, 110) : command(String(i.command || ''));
    case 'BashOutput': case 'TaskOutput': return 'Checking on something it started';
    case 'Monitor': return i.description ? `Keeping an eye on: ${clip(i.description, 80)}` : 'Keeping an eye on something';
    case 'Grep': case 'Glob': return 'Searching through files';
    case 'WebSearch': return i.query ? `Searching the web for “${clip(i.query, 70)}”` : 'Searching the web';
    case 'WebFetch': return `Reading a page on ${site(i.url || '')}`;
    case 'Agent': case 'Task': return `Asking a helper to: ${clip(i.description || 'do part of the work', 80)}`;
    case 'Workflow': return 'Organising a group of helpers';
    case 'SendMessage': return 'Sending a message to a helper';
    case 'SubagentHandback': return 'Reporting back';
    case 'AskUserQuestion': return 'Waiting for your answer to a question';
    case 'ExitPlanMode': return 'Waiting for you to approve its plan';
    case 'Skill': return `Following its “${String(i.skill || 'saved').split(':').pop().replace(/[-_]/g, ' ')}” instructions`;
    case 'Artifact': return 'Preparing a page for you to view';
    case 'SendUserFile': return 'Sending you a file';
    case 'ToolSearch': case 'TodoWrite': case 'TaskCreate': case 'TaskUpdate': case 'TaskList': case 'TaskGet':
      return null;
  }
  if (/__(update_plan|wrap_up|mark_chapter)$/.test(name)) return null;
  if (name.startsWith('mcp__')) return connector(name);
  return `Using ${name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()}`;
}

/** The person's own words, without the wrapping that tools add around them. */
function cleanPrompt(text) {
  return String(text || '')
    .replace(/<command-name>\s*(\S+)\s*<\/command-name>/g, '$1 ')
    .replace(/<([a-z]+[-_][\w-]*)[^>]*>[\s\S]*?<\/\1>/gi, ' ') // <system-reminder> and friends
    .replace(/\s+/g, ' ').trim();
}

module.exports = { describe, cleanPrompt, clip };
