# Accounting database (not connected yet)

`schema.ts` is a tested database for a small Indian trading business, to run in the owner's own Supabase. No screen, build
or API route uses it, so **it does not change what a user gets** and earns nothing on
`docs/scorecards/expense-accounting-india-v1.md`. An accountant has not reviewed it.

Check it: see the top of `verify.mjs` (91 checks, in an in-memory Postgres, not in real Supabase).

| Scorecard essential | In the database | Still missing |
| --- | --- | --- |
| E1 two businesses, roles, isolation | Yes | Sign-up and invite screens; check in real Supabase |
| E2 customers, supplier, GSTIN | Format and state code | GSTIN check digit; screens |
| E3 items fill in on a line | Items, price and tax rate | The form that fills them in |
| E4 invoices | CGST/SGST or IGST by state, unique ordered numbers | Invoice screen and PDF |
| E5 receipts, payments, overdue | Balances, oldest unpaid due date | Overdue-age screen |
| E6 purchase bill updates books | Yes | Screen |
| E7 staff expense with photo | Claim and the photo's path | Photo storage, its access rules, upload screen |
| E8 approval, never your own | Yes | Screen |
| E9 unbalanced journal refused | Yes | Screen |
| E10 reports | Trial balance and party balances | Profit and loss, balance sheet and bank book views |
| E11 change log and period lock | Yes | Screen |
| E12 export and restore | No | All of it |

Not covered at all: credit notes, returns, discounts, round-off, advances matched to invoices, cash sales, TDS,
e-invoices, GST returns and bank statements. Money in and out goes through the bank account only.

Known limits: the owner can learn whether an email has signed up (needed to add staff), and the receipt path is not yet
checked against the business's own storage folder.
