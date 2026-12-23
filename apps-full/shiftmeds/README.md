# Shiftmeds

Ward round checklist. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3281 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Checklist per bed number, no names.
- Flags answered or handed to the next shift.
- Signed record per shift.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A medical record or drug chart; get information governance approval before ward use; no app store packages. Put it behind HTTPS before using it on the internet.
