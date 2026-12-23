# Changedock

A changelog for your product, with subscribers. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3017 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Releases with typed changes and version numbers chosen for you.
- Publish now or on a schedule; drafts stay private.
- Public changelog with reactions, and email subscribers who confirm first.
- Staff write, the owner publishes.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sending the email (messages wait in the outbox), in-product popup widget, commit import. Put it behind HTTPS before using it on the internet.
