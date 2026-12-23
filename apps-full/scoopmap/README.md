# Scoopmap

Ice cream you have tried. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3239 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Wish list, queue and tasted.
- Scores from everyone, averaged.
- Leaderboard and parlours.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A built-in map, opening hours feeds, app store packages. Put it behind HTTPS before using it on the internet.
