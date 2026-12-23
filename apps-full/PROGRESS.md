# Building all 400 full apps (user, 23 Dec: "finish all the apps one by one, no stopping please")

Order: catalog order, SaaS first, then webapp, mobile, website (src/lib/app-store/catalog.generated.json).
Done = an entry in src/lib/app-store/full-apps.generated.json.

Per app, apps-full/<slug>/: app.mjs, public/{app.js,style.css}, store.mjs, test.mjs, about.json
{title,what,port,extra?,does[],not}; then `node scripts/app-store/finish-app.mjs <slug>`.
Each app needs its own domain rules, screens, look and tests. No data-only variants.
Ports: 3000 + position of creation (next free). Commit about every 10 apps; push now and then (hook takes ~10 min).

## Kit notes (so it need not be re-read)
server: createApp({name,dir,dataDir,schema,seed,port,host,tools,now}); route(method,pattern,'anyone'|'staff'|'owner',({body,params,query,user,req}), query is a plain object); all/get/run/tx/audit(who,what)/emit/now/limit(key,max); id must str text int day email. Body limit 200 KB.
common.mjs: COMMON_SCHEMA, defaults(run,obj), isoDay, addDays, common(app,{editable,onRemove}) → {setting,settings,notify} (+ /api/settings, /api/people, /api/outbox).
UI: kit.js {$,h,api(path,method,body),toast,dialog,field,input,select,form(fields,label,fn),swap}; ui.js {guard,head,table(cols,rows,empty),tr(cells,onclick),badge,stat,bars,money,toCents,when,downloadCsv,adminCards(refresh),shell({root,appName,nav,screens,load})}.
Test: harness(build,{now}) → ok, refused(status,…), test, owner(), staff(), mcp(), screens([[navLabel,text]],{publicPages}), done(). Demo api() in store.mjs omits /api.
- In screens write `!!row.flag && ...`: database 0/1 flags otherwise print as a stray "0". Look at a screenshot by eye now and then; text checks miss this.
- A screen that shows "today" must take the date from the server, not the browser: tests run the app on a fixed date. Older apps use the browser date for form defaults and some button choices; sweep that before launch.
- All 100 SaaS are done (23 Dec); last port used 3099. Web apps next: ports 3100 onward.
- A route must not wrap in tx() a function that already uses tx(): node:sqlite refuses nested transactions.
- Public rate limits are per minute by real clock: keep test and demo calls under them.
