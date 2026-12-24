# Cohortly

Run cohort courses with lessons that unlock over time. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3019 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Lessons open by day from each cohort's start date.
- Students join with limited seats and learn through a private link.
- Hand-ins reviewed with feedback, pass or try again.
- Certificates anyone can check by code.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Video hosting, live sessions, taking payment, sending email. Put it behind HTTPS before using it on the internet.
