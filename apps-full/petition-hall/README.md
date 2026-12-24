# Petition Hall

Petitions with confirmed signatures and a response at the end. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3096 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public campaign pages; wording locked once open.
- Signatures count only after confirming by email link, one per address.
- Names shown only with permission; handover list has no emails.
- Updates to signers, delivery and published response.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sending email, identity checks, data protection registration on your behalf. Put it behind HTTPS before using it on the internet.
