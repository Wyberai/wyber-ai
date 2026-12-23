# Printmill

Upload, proof, collect. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3150 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Resolution checked from the file itself.
- Quantity prices and rush jobs.
- Nothing prints without the customer's approval.
- Due dates in working days; paid before collection.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, PDF preflight, colour management. Uploads are limited to 700 KB PNG or JPEG. Put it behind HTTPS before using it on the internet.
