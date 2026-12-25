---
name: open
description: Open the What’s Yo ETA page, which shows what every Claude Code agent is doing and roughly when it will finish. Use when the user asks to see their agents, check on progress, asks how long their agents will take, or wants the page to stop (or start) opening by itself.
---

Run this command:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/whats-yo-eta.js" --background
```

It starts a small local page and opens it in the browser. If it is already running, it just opens the page.

Then tell the user, in one short sentence, that the page is open at the address the command printed. To stop it, run the same command with `--stop` in place of `--background`.

The page also opens by itself the first time a session starts a helper. If the user wants that turned off, run the command with `--auto-open off` in place of `--background`; `--auto-open on` turns it back on.

If `node` is not found, tell the user that What’s Yo ETA needs Node.js 18 or newer from https://nodejs.org. Do not install it for them.
