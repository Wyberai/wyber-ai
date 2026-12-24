# Tutorfinder

The right teacher, first try. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3128 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Matching by subject, level, day and budget, with reasons.
- Only background-checked tutors are offered; places limited.
- Lesson notes for families; first lesson half price.
- Fees owed and tutor pay due.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, video lessons, running the background check itself. Put it behind HTTPS before using it on the internet.
