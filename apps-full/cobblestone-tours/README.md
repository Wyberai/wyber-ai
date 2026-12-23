# Cobblestone Tours

The old town, told by someone who lives in it: a walking tour website with tickets and check-in. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3322 and create the owner account. The website is at `/`; guides sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Dated walks with twelve places.
- Ticket code checked at the meeting point.
- Call a walk off and tell everyone.
- Reviews from people who walked.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or refunds. Put it behind HTTPS before using it on the internet.
