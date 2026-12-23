# Proofroom

Submissions and production for a small press or journal. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3035 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public submission page and an author page for each manuscript.
- Blind reading: readers score without seeing the author or each other first.
- Accepting sets a production schedule worked back from publication.
- Versions of the file, and rescheduling that moves only unfinished steps.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
File upload or editing (manuscripts are links), contracts, royalties, sending email. Put it behind HTTPS before using it on the internet.
