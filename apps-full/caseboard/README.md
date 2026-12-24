# Caseboard

Matter management for a small law practice. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3011 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Conflict check against past clients and opposing parties before a matter opens.
- Court, filing and internal deadlines; a matter cannot close with any open.
- Time in six-minute units, bills that lock the time they charge.
- Unbilled and owed totals, hours by person, file notes.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Document storage, client money accounts, court e-filing, sending bills by email. Put it behind HTTPS before using it on the internet.
