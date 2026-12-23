# Studio Sweat

Claim your mat. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3109 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Weekly timetable that becomes dated classes.
- Class packs with expiry; late cancellation keeps the credit.
- Waitlist that moves up by itself.
- Register on the day; cancel a class and credits return.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments for packs, recurring memberships, video classes. Put it behind HTTPS before using it on the internet.
