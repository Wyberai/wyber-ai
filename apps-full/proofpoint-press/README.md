# Proofpoint Press

Artwork approval without the email chains. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3091 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Numbered versions of each job.
- Clients pin comments on the artwork from their own link.
- Approval of one exact version by name, blocked while comments are open.
- Approved proofs locked with the record of who and when.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Print file preflight or colour accurate proofing, legally certified signatures. Put it behind HTTPS before using it on the internet.
