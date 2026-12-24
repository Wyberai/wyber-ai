# Pennyroyal Herbalist

Plants with careful advice: a herbalist's website with histories, cautions, blends and reviews. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3358 and create the owner account. The website is at `/`; the practitioner signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- History and medicines before booking.
- Warning signs and cautions flagged.
- Blends, repeats and monthly review.
- Referral to a doctor stops blends.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Medical advice, a full interaction database or card payments. Cautions are a short starter list to replace with your own. Put it behind HTTPS before using it on the internet.
