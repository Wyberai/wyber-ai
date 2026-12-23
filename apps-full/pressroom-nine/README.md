# Pressroom Nine

Pitch journalists and track the coverage. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3074 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Journalist list, stories with embargoes and a pitch board.
- No duplicate pitches, a weekly cap per person and a single follow up.
- Opt-out link that stops all pitching.
- Coverage log with readers, tone, embargo breaks and CSV.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A media database, sending email, monitoring the web for mentions. Put it behind HTTPS before using it on the internet.
