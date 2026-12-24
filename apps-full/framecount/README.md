# Framecount

Private galleries where clients choose their photos. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3080 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Previews shrunk in the browser before upload.
- Gallery opened with a link and a PIN that locks after wrong tries; it expires.
- Clients choose and comment; extras over the package are priced.
- Delivery by your own download link.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Storage of full resolution files, taking payments, sending email. Put it behind HTTPS before using it on the internet.
