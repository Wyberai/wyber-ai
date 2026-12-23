# Hirestream

Hiring pipeline with a careers page. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3006 and create the owner account. The careers page is at `/?careers`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Jobs, applications, drag-and-drop stages, scorecards hidden until you add yours.
- Interview booking with no clashes, reports, erasing a candidate’s data.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
File uploads for CVs (applicants give a link), calendar sync, sending email. Put it behind HTTPS before using it on the internet.
