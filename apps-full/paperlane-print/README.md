# Paperlane Print

Short runs without the minimums: a print shop website with instant prices, file upload and proof approval. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3340 and create the owner account. The website is at `/`; the shop signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Instant price with quantity breaks.
- File upload checked by its contents.
- Nothing prints until the proof is approved.
- Three working day job list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or automatic print preflight. Put it behind HTTPS before using it on the internet.
