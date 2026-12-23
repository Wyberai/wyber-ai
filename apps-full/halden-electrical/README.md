# Halden Electrical

Safe wiring, explained first: an electrician's website with triage and certificates. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3308 and create the owner account. The website is at `/`; engineers sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public site with safety advice by symptom.
- Visit windows sized to the vans.
- Dangerous faults flagged and jumped.
- Quotes, certificate records and renewal list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A statutory electrical certificate; use your scheme's forms for that. Put it behind HTTPS before using it on the internet.
