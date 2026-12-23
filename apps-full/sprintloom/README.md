# Sprintloom

Project tracking for a software team. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3003 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Backlog ordering, sprints, board with a work-in-progress limit.
- Stories, bugs and chores with points, priority, assignee and comments.
- Burndown, velocity and workload.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Code repository links, file attachments, notifications. Put it behind HTTPS before using it on the internet.
