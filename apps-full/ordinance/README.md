# Ordinance

Permit applications with deadlines and a public register. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3045 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Apply online; the decision clock starts only when the documents are complete.
- Deadlines that pause while you wait for information.
- Public comment period that must close before a decision.
- A public register without applicants' names.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Fee collection, mapping, legal decision wording, sending email. Put it behind HTTPS before using it on the internet.
