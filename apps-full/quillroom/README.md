# Quillroom

Write, review, send and win proposals. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3070 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Reusable sections and price lines with optional extras.
- A second person reviews before it goes out.
- Private client page that records views; the client picks options and accepts.
- Expiry, pipeline value and win rate.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Certified e-signature, invoicing, PDF layout, sending email. Put it behind HTTPS before using it on the internet.
