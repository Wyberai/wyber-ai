# Atlas Language House

Speak on day one: a language school website with level check, small classes and speaking tally. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3320 and create the owner account. The website is at `/`; teachers sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Three-question level check.
- Classes of eight at most with waiting lists.
- Register that counts who spoke.
- A learner page with their progress.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or certified level testing. Put it behind HTTPS before using it on the internet.
