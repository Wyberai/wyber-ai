# Notecraft Lessons

Instruments for hire with lessons. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3172 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Numbered instruments: in store, hired, repair.
- Weekly lessons with teacher clash checks.
- Monthly hire charges raised once.
- Damage and arrears settled from deposits.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, automatic direct debits, safeguarding checks. Put it behind HTTPS before using it on the internet.
