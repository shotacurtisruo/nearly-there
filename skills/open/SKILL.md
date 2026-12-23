---
name: open
description: Open the Nearly There page, which shows what every Claude Code agent is doing and roughly when it will finish. Use when the user asks to see their agents, check on progress, or asks how long their agents will take.
---

Run this command:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/nearly-there.js" --background
```

It starts a small local page and opens it in the browser. If it is already running, it just opens the page.

Then tell the user, in one short sentence, that the page is open at the address the command printed. To stop it, run the same command with `--stop` in place of `--background`.

If `node` is not found, tell the user that Nearly There needs Node.js 18 or newer from https://nodejs.org. Do not install it for them.
