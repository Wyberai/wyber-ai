# Cueboard

Editorial calendar and copy desk for a publication. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3047 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Pitches, commissions with words, fee and deadline, and a month calendar.
- Writers file from a private page; every version is kept.
- Send back with a note, pass for publication, desk notes kept private.
- What each writer is owed, marked paid once.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Collaborative live editing, publishing to your website, paying writers, sending email. Put it behind HTTPS before using it on the internet.
