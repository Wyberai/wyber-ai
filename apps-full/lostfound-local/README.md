# Lost & Found Local

Found it on the pavement. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3272 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Public board; hidden proof detail.
- Suggested matches and private claims.
- Emails swapped only on acceptance.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sending email without a mail service set up; no app store packages. Put it behind HTTPS before using it on the internet.
