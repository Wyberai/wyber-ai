# The five journeys

Before any release is called ready, these five must finish for a customer, in a real browser, on the live site.
`node scripts/journeys.mjs` runs them and says PASS, FAIL or SKIP for each. A SKIP is never a pass.

| # | Journey | Runs on its own after each release | Needs from the owner for the full run |
|---|---------|------------------------------------|---------------------------------------|
| 1 | Build: a built project opens, preview draws | No | `JOURNEY_COOKIE`, `JOURNEY_PROJECT_ID` (a test account and one built project). The AI build itself: `npx vitest run src/lib/release-check` |
| 2 | Publish: app draws in its sealed frame, browser lock works, form sends and tells the visitor | Yes (without sending a form) | `JOURNEY_SUBMIT_FORM=1` to send one real test enquiry |
| 3 | Sign-in and saved data: sign-in shows, signs in on laptop and phone, a saved record is on both | Only that the sign-in form shows | `JOURNEY_EMAIL`, `JOURNEY_PASSWORD`, `JOURNEY_DATA_TEXT` |
| 4 | Payment: pressing Pay opens a real checkout in test mode | No | `JOURNEY_PAY_URL`, `JOURNEY_PAY_BUTTON`, with TEST keys connected |
| 5 | Exit and return: records read out exactly, put back into an emptied table, and a second restore changes nothing | No | `JOURNEY_COOKIE`, `JOURNEY_PROJECT_ID` of a project connected to a TEST Supabase with the Connect button (not a pasted key) |

Set the owner's values in your own PowerShell window, never in chat:

```powershell
$env:JOURNEY_EMAIL = "test-account@example.com"
$env:JOURNEY_PASSWORD = "..."
$env:JOURNEY_DATA_TEXT = "text of a record you saved once"
node scripts/journeys.mjs
```

Every release: run it, and do not promote while any line says FAIL. Say publicly only what has passed.
Add a new journey here whenever a customer finds a break the five did not catch.

## Payments without anyone's keys
A fake Stripe and a fake Razorpay run the real gateway and the real app-side `buy()` in a real browser, in the sealed frame, with a switch for each way things go wrong: provider down, garbage answer, timeout, key refused, window closed, receipt tampered, wrong amount, repeated or unsigned messages, browser lost before confirming. Run it with:

```powershell
$env:LOCAL_CHROME_PATH = "C:/Program Files/Google/Chrome/Application/chrome.exe"; npx vitest run src/lib/app-functions/payment-scenarios.live.test.ts
```

It proves how the platform behaves. It does not prove that the real Stripe or Razorpay accept our requests: that is journey 4, with your own test keys.

## Exit and return (journey 5)
It creates one scratch table, `wyber_journey_roundtrip`, in the connected test database, saves three records, reads them back through the same routes the Take my business with me button uses, empties the table, restores the records through the same routes Bring my data back uses, and checks they are identical. It then tries a second restore and checks nothing was overwritten. It also checks the app download is a real ZIP with WYBER_EXPORT.md in it. Journey 5b then does the same trip in a real browser: it opens the project, opens the Supabase window, presses **Take my business with me**, checks the downloaded ZIP holds the app and the records, empties the table, picks that same file in **Bring my data back**, and checks the window reports the three records and the database holds them. The scratch table is left empty. Use a TEST project: it runs SQL in the database it is connected to.

It is not run by the post-release workflow, because it needs the owner's cookie. Run it by hand before any release that touches export, import or the Supabase connector:

```powershell
$env:JOURNEY_COOKIE = "<cookie header of the test account>"
$env:JOURNEY_PROJECT_ID = "<project id connected to the test Supabase>"
node scripts/journeys.mjs
```

Both run in every test run against a stand-in site. `journey.test.ts` covers journey 5, including a site that overwrites on a second restore, which must make it FAIL. `journey-click.live.test.ts` covers 5b: it runs the real panel and real client code in Chrome (`$env:LOCAL_CHROME_PATH = "C:/Program Files/Google/Chrome/Application/chrome.exe"; npx vitest run src/lib/exit-package`, skipped without Chrome), including a site that refuses the records, which must make it FAIL. What the stand-in cannot show is how the real Supabase treats the generated insert SQL, and that is what a real run proves.
