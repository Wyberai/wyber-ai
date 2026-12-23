# Marlowe and Finch

Plain answers about your will: a small law firm's website and matter desk. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3304 and create the owner account. The website is at `/`; solicitors sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public site with fixed fees and call booking.
- Conflict check against every name on file.
- Written quote signed by typed name.
- Papers checklist and draft approval.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Regulated practice management, client money or e-signature certification. Put it behind HTTPS before using it on the internet.
