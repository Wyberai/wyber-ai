# Claimdesk

Claims handling for a small insurer or broker. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3038 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Cover and dates checked when a claim is notified, online or by phone.
- Documents tracked, with a private page for the policyholder.
- Excess and remaining cover applied; larger amounts need a manager.
- A trail of every step, and reserves by type.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Making payments, fraud scoring, regulatory reporting, sending email. Put it behind HTTPS before using it on the internet.
