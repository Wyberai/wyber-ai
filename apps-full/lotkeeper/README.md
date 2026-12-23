# Lotkeeper

Consignments, catalogue, bids and payouts for an auction house. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3046 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Book items in with a receipt and catalogue them with a secret reserve.
- Public catalogue with absentee bids.
- Hammer, buyer's premium, seller commission and charges.
- Sellers paid only after the buyer has paid, with a statement of their own.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Live online bidding, taking payments, photographs, tax handling. Put it behind HTTPS before using it on the internet.
