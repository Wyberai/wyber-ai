# Building all 400 full apps (user, 23 Dec: "finish all the apps one by one, no stopping please")

Order: catalog order, SaaS first, then webapp, mobile, website (src/lib/app-store/catalog.generated.json).
Done = an entry in src/lib/app-store/full-apps.generated.json.

Per app, apps-full/<slug>/: app.mjs, public/{app.js,style.css}, store.mjs, test.mjs, about.json
{title,what,port,extra?,does[],not}; then `node scripts/app-store/finish-app.mjs <slug>`.
Each app needs its own domain rules, screens, look and tests. No data-only variants.
Ports: 3000 + position of creation (next free). Commit about every 10 apps; push now and then (hook takes ~10 min).
