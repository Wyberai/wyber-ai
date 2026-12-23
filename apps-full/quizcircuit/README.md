# Quizcircuit

Find tonight's quiz table. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3122 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Weekly quizzes by venue with a fixed number of tables.
- Waiting list that moves up by itself; one quiz a night per team.
- Host score sheets and a season league.
- Cancelled nights tell every team.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, question sets. Put it behind HTTPS before using it on the internet.
