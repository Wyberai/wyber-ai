# Sponsorgrid

Sponsorship sales and delivery for an event. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3016 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Packages with limited slots that cannot be oversold.
- Pipeline from prospect to signed, with a goal bar and a slot wall.
- Deliverables created on signing; sponsors send theirs through their own page.
- Public prospectus with enquiries, payments and refunds.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Contracts and signatures, taking card payments, sending email. Put it behind HTTPS before using it on the internet.
