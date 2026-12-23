# Labline

Samples, tests and certificates for a small lab. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3053 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Book samples in with a reference, due date and chain of custody.
- Results judged against limits; a second person must check each one.
- Changes need a reason and are kept.
- Sealed certificates anyone with the link can verify.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Instrument connections, accreditation compliance, sending email. Put it behind HTTPS before using it on the internet.
