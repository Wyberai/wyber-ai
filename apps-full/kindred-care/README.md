# Kindred Care

Home visits with nothing forgotten. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3087 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Rota with repeats and no double booking; late check-ins flagged.
- Carers check in and must answer every task before closing.
- Concerns go to the office and stay open until acted on.
- A family page showing completed visits.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Medication administration records, a regulated care system, payroll or location tracking. Check data protection duties before holding real client details. Put it behind HTTPS before using it on the internet.
