# Printqueue

Order-to-collection tracking for a print shop. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3030 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Prices a run from paper, setup and markup as you type.
- Customer approves the current proof before anything is plated.
- Press schedule that will not overbook, and paper stock that runs down.
- Reprints, free when it was your mistake.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
File preflight or upload (proofs are links), taking payment, sending email. Put it behind HTTPS before using it on the internet.
