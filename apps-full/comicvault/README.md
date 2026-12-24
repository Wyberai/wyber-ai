# Comicvault

Back issues, graded honestly. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3190 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Seven grades with every defect written down.
- Holds that lapse on their own.
- Want lists matched when a copy arrives.
- Margin, box locations and buying offers.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, grading certification, shipping. Put it behind HTTPS before using it on the internet.
