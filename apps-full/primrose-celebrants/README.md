# Primrose Celebrants

A ceremony that sounds like the two of you: a celebrant's website with held dates, stories and script drafts. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3349 and create the owner account. The website is at `/`; the celebrant signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- One ceremony a day, held by deposit.
- Couple's stories in their own words.
- Numbered drafts with notes and approval.
- Balance due two weeks before.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or legal marriage registration. Put it behind HTTPS before using it on the internet.
