# Skyline Window Cleaning

Glass you stop noticing: a window cleaning website with fixed prices and a regular round. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3361 and create the owner account. The website is at `/`; the van signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Fixed price then join the round.
- Round days grouped by area.
- Day before reminders and rain days.
- Payment only after the clean.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, photo upload or route mapping. Reminders are queued for an email sender, not texted. Put it behind HTTPS before using it on the internet.
