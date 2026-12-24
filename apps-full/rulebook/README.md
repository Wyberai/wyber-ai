# Rulebook

Policies, versions and proof they were read. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3081 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Draft, approve by a second person, publish as a numbered version.
- Each person confirms the live version by typing their name; new versions reset it.
- Reminders and a CSV record of who confirmed when.
- Review dates and full history.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Legal or compliance advice, quizzes, sending email. Put it behind HTTPS before using it on the internet.
