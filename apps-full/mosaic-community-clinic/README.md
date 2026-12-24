# Mosaic Community Clinic

Same week counselling, honest fees: a counselling service website with a sliding scale and private caseloads. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3365 and create the owner account. The website is at `/`; practitioners sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Fee chosen on a sliding scale.
- Urgent messages flagged with crisis numbers.
- Notes seen only by their counsellor.
- Review at six sessions.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A certified clinical record system, encrypted storage or card payments. Check data protection duties before real use. Put it behind HTTPS before using it on the internet.
