# Onboardly

Checklists that get a new starter ready. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3044 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Role checklists dated from the start date; moving the date moves them.
- Steps that wait for others and reopen together.
- One to-do list by team across all starters.
- A welcome page where the new person ticks off their own items.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
HR system or account provisioning links, document signing, sending email. Put it behind HTTPS before using it on the internet.
