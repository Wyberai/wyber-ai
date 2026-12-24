# Quillon Music School

Lessons that end with a gig: a music school website with weekly slots, register and billing. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3318 and create the owner account. The website is at `/`; tutors sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Free trial and a weekly slot.
- Six rooms and tutors never double booked.
- Register with practice notes and monthly bills.
- Termly show sign-up.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or safeguarding records. Put it behind HTTPS before using it on the internet.
