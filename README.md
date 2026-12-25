# What’s Yo ETA

See what your Claude Code agents are doing, and roughly when they'll be done, in plain language.

![The What’s Yo ETA page. One agent is paused and needs an answer. Two are working, each with a time estimate and a bar showing when it might finish.](docs/screenshot.jpg)

- **What is it doing?** "Running tests to check the work", not `npm test -- --ci`.
- **How long will it take?** A best guess, a likely range and a clock time.
- **Does it need me?** Agents waiting for an answer or permission go to the top, marked in orange.
- **Who is helping?** Helpers (subagents) appear under the agent that started them.

Click any agent for its to-do list and recent steps. You can also turn on alerts for when an agent finishes or needs you.

## Install

You need [Claude Code](https://claude.com/claude-code) and [Node.js](https://nodejs.org) 18 or newer.

**As a Claude Code plugin.** Run these in a terminal:

```bash
claude plugin marketplace add shotacurtisruo/whats-yo-eta
claude plugin install whats-yo-eta@whats-yo-eta
```

The page then opens in your browser by itself the first time a new session starts a helper. It opens at most once per session, and not at all if you already have it open. To open it any time, type `/whats-yo-eta:open` or ask "how are my agents doing?"

Don't want it opening by itself? Ask Claude to "stop What’s Yo ETA opening by itself".

**Without installing:**

```bash
npx github:shotacurtisruo/whats-yo-eta
```

Add `--demo` to try it with made-up agents. It finds agents that are already running, so there is nothing to set up in your projects.

| Option | What it does |
| --- | --- |
| `--background` | Keep running after the terminal closes |
| `--stop` | Stop it |
| `--accuracy` | Check the time estimates against your own past tasks |
| `--port 5000` | Use another port (default 4747) |
| `--no-open` | Don't open the browser |
| `--auto-open off` | Stop the plugin opening the page by itself (`on` undoes it) |

## How the time estimate works

Nobody can know exactly when an agent will finish. What’s Yo ETA asks: *of your past tasks that had already run this long, how much longer did they take?* The middle answer is the best guess, and the likely range is meant to hold the real finish about 7 times in 10. An agent waiting on helpers is never shown finishing before them.

We tested this by replaying one person's history (292 tasks and 218 helper runs) as if each were live, hiding each task from its own estimate:

- The real finish fell inside the range **67%** of the time for main agents and **69%** for helpers.
- The single best guess was typically off by about **2.5 times**, either way. Trust the range more than the single number.
- "Steps done × average time per step" did much worse: its range held the real finish 36% of the time. So the to-do list shows progress but doesn't set the time.

Your numbers will differ. Run it with `--accuracy` to see them. Until you have at least eight finished tasks, it says "No estimate yet".

## Privacy

Everything stays on your computer. What’s Yo ETA reads the logs Claude Code already keeps in `~/.claude`, never changes them, and makes no outside connections. The plugin keeps a small `~/.whats-yo-eta` folder to remember which sessions it has opened the page for and whether you turned that off. The page can only be opened from your own computer, but it does show your prompts and file names, so take care when sharing your screen.

## Limits

- It shows Claude Code agents running on this computer. It doesn't show cloud sessions or other tools' agents.
- The page doesn't open by itself over SSH, in CI, or for scripts that run Claude Code (`claude -p`).
- It relies on Claude Code's own log files. Their format isn't a public standard, so a Claude Code update could break something. Please [open an issue](https://github.com/shotacurtisruo/whats-yo-eta/issues) if it does.
- It has been used on macOS. Automated tests also run on Windows and Linux, but nobody has tried the page there yet.

## Contributing

There are no dependencies and no build step. `npm run demo` starts the page with made-up agents and `npm test` runs the tests.

- `lib/words.js` turns tool calls into plain sentences. This is the easiest place to help.
- `lib/tracker.js` follows one agent's log, and `lib/snapshot.js` gathers them all.
- `lib/estimate.js` makes the time estimates.
- `public/` is the page.

[MIT license](LICENSE)
