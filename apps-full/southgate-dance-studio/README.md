# Southgate Dance Studio

Two left feet welcome: a dance studio website with a free first class, class cards and a balanced door sheet. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3347 and create the owner account. The website is at `/`; the door signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Free first class, then ten class cards.
- No partner needed: lead, follow or either.
- Keeps leads and follows roughly even.
- Door sheet and attendance.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or private lesson diary. Put it behind HTTPS before using it on the internet.
