# Signwell

Draft, approve, sign and watch contracts. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3065 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Numbered versions; wording needs a second person's approval.
- Signing links tied to the exact wording, with a fingerprint and time of signature.
- Becomes active only when every signer has signed; declines return to draft.
- Notice and end dates surfaced before they pass.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A certified or qualified e-signature service, legal advice, PDF upload, sending email. Put it behind HTTPS before using it on the internet.
