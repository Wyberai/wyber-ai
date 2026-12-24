# Nightowl Pharmacy

Repeat prescription requests at the counter. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3146 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Patients see their repeats only with their date of birth.
- A pharmacist must approve before anything is prepared.
- Early, run-out and overdue-review requests are caught.
- Hand-over only when the date of birth matches.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A dispensing system, interaction checker or electronic prescription service. Health data is regulated: get advice before using real patient records. Put it behind HTTPS before using it on the internet.
