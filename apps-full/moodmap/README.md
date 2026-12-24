# Moodmap

Notice how you really are. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3206 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Mood, energy and activity check-ins; private notes.
- Patterns by activity and a four week view.
- Share one check-in by a link you can take back.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Medical or mental health advice, crisis support, app store packages. Put it behind HTTPS before using it on the internet.
