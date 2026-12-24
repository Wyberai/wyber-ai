# Quiet Harbour Hypnotherapy

One habit at a time: a hypnotherapy website with first talks, goals, recordings and progress. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3367 and create the owner account. The website is at `/`; the practitioner signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Free first talk with screening.
- One agreed goal or an honest no.
- Recording words read aloud.
- Nightly scores the client sees.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Medical treatment, audio files (the browser reads the words) or card payments. Put it behind HTTPS before using it on the internet.
