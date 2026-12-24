# Showtrack

Where you are in every series. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3257 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- One tap for the next episode.
- Queue, watching and finished with scores.
- New season reminders; lists per person.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Streaming service links or episode data feeds; no app store packages. Put it behind HTTPS before using it on the internet.
