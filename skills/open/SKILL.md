---
name: open
description: Open the full What’s Yo ETA page in the browser, which shows what every Claude Code agent is doing and roughly when it will finish. Use when the user asks to see their agents, check on progress, asks how long their agents will take, or wants the What’s Yo ETA panel to stop (or start) opening by itself.
---

Run this command:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/whats-yo-eta.js" --background
```

It starts a small local page and opens it in the browser. If it is already running, it just opens the page.

Then tell the user, in one short sentence, that the page is open at the address the command printed. To stop it, run the same command with `--stop` in place of `--background`.

There is also a panel beside the chat, which opens by itself when a helper starts or a request takes more than a minute. Only the user can control it: they type `/eta` to open it, `/eta off` to stop it opening by itself, and `/eta on` to undo that. If they ask for one of those, tell them which to type.

If `node` is not found, tell the user that What’s Yo ETA needs Node.js 18 or newer from https://nodejs.org. Do not install it for them.
