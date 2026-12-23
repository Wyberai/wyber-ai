# Journal Jar

One line a day. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3256 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- A line and mood a day, private per person.
- On this day, search and shake the jar.
- Mood by month and full export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Encryption at rest or photo entries; no app store packages. Put it behind HTTPS before using it on the internet.
