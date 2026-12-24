# Weighway

Trend, not daily noise. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3294 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Smoothed trend that allows for missed days.
- Weekly rate and goal estimate.
- Private per person, with export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Medical or diet advice, or scales that sync; no app store packages. Put it behind HTTPS before using it on the internet.
