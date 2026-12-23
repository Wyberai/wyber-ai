# Studyblocks

Revision that covers everything. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3245 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Paste a topic list; new topics paced to the exam.
- Spaced reviews and timed blocks.
- Weak topics flagged before the paper.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Lesson content, flashcards, app store packages. Put it behind HTTPS before using it on the internet.
