# Vellum Translation

Meaning kept, not just words: a translation studio website with quotes, translators and second readers. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3379 and create the owner account. The website is at `/`; the studio signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Quote from the word count.
- Mother tongue translators only.
- Second reader on official work.
- Payment before delivery.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Machine translation, file uploads (text is pasted) or legal certification. Put it behind HTTPS before using it on the internet.
