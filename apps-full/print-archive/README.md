# Print Archive

Old town photos, printed to size. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3199 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Catalogue by place and year.
- Only offers sizes the scan can carry.
- Orders through to posting.
- Memories and licence requests checked by you.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, image uploads, rights clearance. Put it behind HTTPS before using it on the internet.
