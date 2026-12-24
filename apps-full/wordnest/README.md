# Wordnest

Ten new words that stick. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3212 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Your own lists; ten new words a day.
- Words return at widening gaps until learned.
- Accuracy, streak and progress.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Built-in dictionaries, audio, app store packages. Put it behind HTTPS before using it on the internet.
