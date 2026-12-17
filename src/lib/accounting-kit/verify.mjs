// Runs the accounting database in a throwaway, in-memory Postgres and checks it against the figures in
// docs/scorecards/expense-accounting-india-v1.md, then tries to break its rules.
//
// Not part of the test suite, because the in-memory database is not a project dependency. To run:
//   npm install --no-save @electric-sql/pglite     (or point PGLITE_FROM at a folder that has it)
//   node src/lib/accounting-kit/verify.mjs
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const here = path.dirname(fileURLToPath(import.meta.url))
const from = process.env.PGLITE_FROM ?? path.resolve(here, '../../..')
const { PGlite } = await import(pathToFileURL(createRequire(path.join(from, 'package.json')).resolve('@electric-sql/pglite')).href)

const source = fs.readFileSync(path.join(here, 'schema.ts'), 'utf8').replace(/\r\n/g, '\n')
const body = source.slice(source.indexOf('ACCOUNTING_SCHEMA_SQL = `') + 'ACCOUNTING_SCHEMA_SQL = `'.length, source.lastIndexOf('`'))
const sql = body.replace(/\\\\/g, '\\')

const id = n => `00000000-0000-0000-0000-0000000000${n}`
const U = { owner: id('01'), accountant: id('02'), staff: id('03'), staff2: id('04'), rival: id('05') }
const db = new PGlite()
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users (id uuid primary key, email text unique);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`)
for (const [name, uid] of Object.entries(U)) await db.query('insert into auth.users values ($1, $2)', [uid, `${name}@example.test`])
await db.exec(sql)
await db.exec(sql) // safe to run again

let failures = 0
let passes = 0
const check = (name, pass, extra) => { if (pass) passes++; else { failures++; console.log('FAIL', name, JSON.stringify(extra, (k, v) => (typeof v === 'bigint' ? String(v) : v)).slice(0, 400)) } }
async function as(who, query, params = [], role = 'authenticated') {
  await db.query(`select set_config('test.uid', $1, false)`, [U[who] ?? ''])
  await db.exec(`set role ${role}`)
  try { const r = await db.query(query, params); return { ok: true, rows: r.rows, n: r.affectedRows } }
  catch (e) { return { ok: false, error: e.message } } finally { await db.exec('reset role') }
}
const call = async (who, fn, args) => {
  const r = await as(who, `select public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')}) as v`, args)
  return r.ok ? { ok: true, v: r.rows[0].v } : r
}
const must = async (who, fn, args) => { const r = await call(who, fn, args); if (!r.ok) throw new Error(`${fn}: ${r.error}`); return r.v }
const refused = async (name, who, fn, args, like) => { const r = await call(who, fn, args); check(name, !r.ok && (!like || like.test(r.error)), r) }
const rupees = n => n * 100

// ── E1: two businesses, staff and accountant ─────────────────────────────────
const biz = await must('owner', 'acct_create_business', ['Sharma Traders', '29', '29ABCDE0000F1Z5'])
const other = await must('rival', 'acct_create_business', ['Rao Stores', '29', null])
check('E1 add accountant', (await must('owner', 'acct_add_member', [biz, 'accountant@example.test', 'accountant'])) === true)
await must('owner', 'acct_add_member', [biz, 'staff@example.test', 'staff'])
await must('owner', 'acct_add_member', [biz, 'staff2@example.test', 'staff'])
check('E1 unknown email is reported', (await must('owner', 'acct_add_member', [biz, 'nobody@example.test', 'staff'])) === false)
await refused('an accountant cannot add people', 'accountant', 'acct_add_member', [biz, 'rival@example.test', 'staff'])
await refused('a second owner cannot be made', 'owner', 'acct_add_member', [biz, 'rival@example.test', 'owner'])

// ── E2, E3: customers, supplier, items ───────────────────────────────────────
const anand = await must('owner', 'acct_add_party', [biz, 'customer', 'Anand Stores', '29', '29ABCDE1234F1Z5'])
const mehta = await must('accountant', 'acct_add_party', [biz, 'customer', 'Mehta Retail', '27', '27ABCDE5678G1Z3'])
const kaveri = await must('owner', 'acct_add_party', [biz, 'supplier', 'Kaveri Wholesale', '29', null])
await refused('E2 a short GSTIN is refused', 'owner', 'acct_add_party', [biz, 'customer', 'Bad', '29', '29ABC'])
await refused('a GSTIN from another state is refused', 'owner', 'acct_add_party', [biz, 'customer', 'Bad', '29', '27ABCDE5678G1Z3'])
const cooker = await must('owner', 'acct_add_item', [biz, 'PC1', 'Pressure cooker', 'goods', rupees(1000), 18])
const delivery = await must('owner', 'acct_add_item', [biz, 'DEL', 'Delivery', 'service', rupees(500), 5])

// ── The transactions, in the scorecard's order ───────────────────────────────
await must('owner', 'acct_journal', [biz, '2026-04-01', 'Opening balances', JSON.stringify([{ account: 'bank', debit: rupees(100000) }, { account: 'capital', credit: rupees(100000) }])])
await refused('stock cannot be sold before it is bought', 'owner', 'acct_invoice', [biz, anand, '2026-04-02', '2026-05-02', JSON.stringify([{ item: cooker, qty: 1 }])], /in stock/)
const p1 = await must('accountant', 'acct_purchase', [biz, kaveri, '2026-04-02', 'KW-1', JSON.stringify([{ item: cooker, qty: 20, rate: rupees(600) }])])
await refused('the same supplier bill cannot be entered twice', 'owner', 'acct_purchase', [biz, kaveri, '2026-04-03', 'kw-1', JSON.stringify([{ item: cooker, qty: 1, rate: 1 }])])
const inv1 = await must('owner', 'acct_invoice', [biz, anand, '2026-04-05', '2026-04-20', JSON.stringify([{ item: cooker, qty: 5 }, { item: delivery, qty: 2 }])])
const inv2 = await must('owner', 'acct_invoice', [biz, mehta, '2026-04-06', '2026-05-06', JSON.stringify([{ item: cooker, qty: 3 }])])
const r1 = await must('owner', 'acct_money_in_or_out', [biz, 'receipt', anand, '2026-04-10', rupees(4000)])
await must('accountant', 'acct_money_in_or_out', [biz, 'payment', kaveri, '2026-04-11', rupees(10000)])
const x1 = await must('staff', 'acct_submit_expense', [biz, 'travel', '2026-04-12', rupees(1180), 'Travel', `${biz}/receipt-1.jpg`])
await refused('E8 staff cannot approve their own claim', 'staff', 'acct_decide_expense', [x1, true])
await refused('E8 an accountant cannot approve claims', 'accountant', 'acct_decide_expense', [x1, true])
await refused('a claim cannot be paid before approval', 'owner', 'acct_reimburse_expense', [x1, '2026-04-13'], /approved/)
await must('owner', 'acct_decide_expense', [x1, true])
await refused('a claim cannot be decided twice', 'owner', 'acct_decide_expense', [x1, true], /already/)
await must('owner', 'acct_reimburse_expense', [x1, '2026-04-13'])
await refused('a claim cannot be paid twice', 'owner', 'acct_reimburse_expense', [x1, '2026-04-13'])
const own = await must('owner', 'acct_submit_expense', [biz, 'office', '2026-04-12', 100, '', null])
await refused('E8 the owner cannot approve their own claim either', 'owner', 'acct_decide_expense', [own, true], /own expense/)

// ── The expected results ─────────────────────────────────────────────────────
const doc = async d => (await as('owner', 'select * from acct_documents where id = $1', [d])).rows[0]
const figures = d => [d.taxable_paise, d.cgst_paise, d.sgst_paise, d.igst_paise, d.total_paise].map(Number)
check('INV1 figures: CGST and SGST chosen', JSON.stringify(figures(await doc(inv1))) === JSON.stringify([600000, 47500, 47500, 0, 695000]), await doc(inv1))
check('INV2 figures: IGST chosen', JSON.stringify(figures(await doc(inv2))) === JSON.stringify([300000, 0, 0, 54000, 354000]), await doc(inv2))
check('P1 total 14,160', Number((await doc(p1)).total_paise) === rupees(14160))
check('invoice numbers are unique and in order', (await doc(inv1)).number === 'INV-00001' && (await doc(inv2)).number === 'INV-00002')

const balances = async () => Object.fromEntries((await as('owner', 'select * from acct_party_balances($1)', [biz])).rows.map(r => [r.name, r]))
let b = await balances()
check('owed by Anand 2,950', Number(b['Anand Stores'].balance_paise) === rupees(2950), b)
check('owed by Mehta 3,540', Number(b['Mehta Retail'].balance_paise) === rupees(3540), b)
check('owed to Kaveri 4,160', Number(b['Kaveri Wholesale'].balance_paise) === rupees(4160), b)
check('E5 oldest unpaid due date for Anand is INV1’s', new Date(b['Anand Stores'].oldest_unpaid_due).getUTCDate() >= 19, b['Anand Stores'])

const tb = async () => (await as('accountant', 'select * from acct_trial_balance($1)', [biz])).rows
let rows = await tb()
const net = code => { const r = rows.find(x => x.code === code); return r ? Number(r.debit_paise) - Number(r.credit_paise) : 0 }
const expected = { bank: 92820, receivable: 6490, inventory: 7200, input_cgst: 1080, input_sgst: 1080, output_cgst: -475, output_sgst: -475, output_igst: -540, payable: -4160, sales: -9000, cost_of_goods: 4800, travel: 1180, capital: -100000, claims_payable: 0 }
for (const [code, value] of Object.entries(expected)) check(`balance of ${code} is ${value}`, net(code) === rupees(value), { got: net(code) / 100 })
const total = key => rows.reduce((n, r) => n + Number(r[key]), 0)
check('trial balance is 1,14,650 each side', total('debit_paise') === rupees(114650) && total('credit_paise') === rupees(114650), { d: total('debit_paise'), c: total('credit_paise') })
const sum = kind => rows.filter(r => r.kind === kind).reduce((n, r) => n + Number(r.debit_paise) - Number(r.credit_paise), 0)
const profit = -(sum('income') + sum('expense'))
check('profit 3,020', profit === rupees(3020), profit / 100)
check('balance sheet: assets 1,08,670 = liabilities 5,650 + capital and profit 1,03,020', sum('asset') === rupees(108670) && -sum('liability') === rupees(5650) && -sum('equity') + profit === rupees(103020), { a: sum('asset'), l: sum('liability'), e: sum('equity') })
const stock = (await as('owner', 'select stock_qty, stock_value_paise from acct_items where id = $1', [cooker])).rows[0]
check('stock 12 cookers worth 7,200', Number(stock.stock_qty) === 12 && Number(stock.stock_value_paise) === rupees(7200), stock)

// ── E7 and E1: who can see what ──────────────────────────────────────────────
check('E7 the owner sees the staff claim and its photo', (await as('owner', 'select receipt_path from acct_expenses where id = $1', [x1])).rows[0]?.receipt_path?.endsWith('receipt-1.jpg'))
check('staff see their own claim', (await as('staff', 'select * from acct_expenses')).rows.length === 1)
check('staff do not see other people’s claims', (await as('staff2', 'select * from acct_expenses')).rows.length === 0)
for (const t of ['acct_entries', 'acct_lines', 'acct_documents', 'acct_parties', 'acct_items', 'acct_money', 'acct_log']) {
  const r = await as('staff', `select * from ${t}`)
  check(`E1 staff cannot open ${t}`, r.ok && r.rows.length === 0, r)
}
await refused('E1 staff cannot open reports', 'staff', 'acct_trial_balance', [biz, null])
for (const t of ['acct_businesses', 'acct_documents', 'acct_lines', 'acct_expenses', 'acct_parties', 'acct_log']) {
  const r = await as('rival', `select * from ${t}`)
  check(`E1 another business sees none of ${t}`, r.ok && r.rows.every(x => (x.business_id ?? x.id) === other), r)
}
check('E1 changing an ID shows nothing', (await as('rival', 'select * from acct_documents where id = $1', [inv1])).rows.length === 0)
await refused('E1 another business cannot read reports by ID', 'rival', 'acct_trial_balance', [biz, null])
await refused('another business cannot post by ID', 'rival', 'acct_money_in_or_out', [biz, 'receipt', anand, '2026-04-20', 100])
await refused('another business cannot use this customer on its own invoice', 'rival', 'acct_invoice', [other, anand, '2026-04-20', null, JSON.stringify([{ item: cooker, qty: 1 }])])
await refused('another business cannot decide a claim by ID', 'rival', 'acct_decide_expense', [own, true])
await refused('another business cannot correct money by ID', 'rival', 'acct_correct_money', [r1, '2026-04-10', 1])
const anonRead = await as(null, 'select * from acct_documents', [], 'anon')
check('a visitor reads nothing', !anonRead.ok, anonRead)
const anonCall = await as(null, `select public.acct_create_business('x', '29', null)`, [], 'anon')
check('a visitor can call nothing', !anonCall.ok, anonCall)

// ── No direct writing ────────────────────────────────────────────────────────
for (const q of [
  `insert into acct_lines (entry_id, business_id, account_code, debit_paise) values (gen_random_uuid(), '${biz}', 'bank', 1)`,
  `update acct_documents set total_paise = 1`, `delete from acct_entries`, `update acct_members set role = 'owner'`,
  `update acct_expenses set status = 'approved'`, `update acct_businesses set locked_through = null`, `update acct_items set stock_qty = 999`,
]) { const r = await as('owner', q); check('even the owner cannot write directly: ' + q.slice(0, 40), !r.ok, r) }
const inner = await as('owner', `select acct_private.post($1, '2026-04-20', 'x', 'journal', null, '[]'::jsonb)`, [biz])
check('the inner posting function cannot be called', !inner.ok, inner)

// ── E9: journals ─────────────────────────────────────────────────────────────
await refused('E9 a journal that does not balance is refused', 'owner', 'acct_journal', [biz, '2026-04-20', 'bad', JSON.stringify([{ account: 'bank', debit: 100 }, { account: 'capital', credit: 99 }])], /balance/)
await refused('a journal cannot touch customer balances', 'owner', 'acct_journal', [biz, '2026-04-20', 'bad', JSON.stringify([{ account: 'receivable', debit: 100 }, { account: 'sales', credit: 100 }])])
await refused('staff cannot post journals', 'staff', 'acct_journal', [biz, '2026-04-20', 'x', JSON.stringify([{ account: 'bank', debit: 1 }, { account: 'capital', credit: 1 }])])
const unbalanced = await db.query('select entry_id from acct_lines group by entry_id having sum(debit_paise) <> sum(credit_paise)')
check('E9 every entry balances', unbalanced.rows.length === 0, unbalanced.rows)
check('a refused change leaves nothing behind', (await tb()).reduce((n, r) => n + Number(r.debit_paise), 0) === rupees(114650))

// ── E11: edit, log, lock ─────────────────────────────────────────────────────
await must('owner', 'acct_correct_money', [r1, '2026-04-10', rupees(3500)])
b = await balances()
check('E11 the correction changes what is owed', Number(b['Anand Stores'].balance_paise) === rupees(3450), b['Anand Stores'])
await must('owner', 'acct_correct_money', [r1, '2026-04-10', rupees(4000)])
rows = await tb()
check('E11 changing it back restores the books', net('bank') === rupees(92820) && net('receivable') === rupees(6490))
const log = (await as('accountant', `select who, at, old_values->>'amount_paise' as was, new_values->>'amount_paise' as now_is from acct_log where what = 'acct_money' and action = 'update' order by id`)).rows
check('E11 the log shows who, when, old and new', log.length === 2 && log[0].who === U.owner && log[0].at && Number(log[0].was) === rupees(4000) && Number(log[0].now_is) === rupees(3500), log)
for (const [who, q] of [['owner', 'delete from acct_log'], ['owner', `update acct_log set who = null`], ['accountant', 'truncate acct_log']]) check('E11 no signed-in role can erase the log: ' + q, !(await as(who, q)).ok)
let hard = null
try { await db.exec('delete from acct_log') } catch (e) { hard = e.message }
check('E11 not even the database owner deletes log rows by accident', /cannot be edited/.test(hard ?? ''), hard)
await must('owner', 'acct_set_due_date', [inv1, '2026-04-25'])
await refused('an accountant cannot lock the period', 'accountant', 'acct_lock_through', [biz, '2026-04-30'])
await must('owner', 'acct_lock_through', [biz, '2026-04-30'])
await refused('E11 a locked invoice cannot be edited', 'owner', 'acct_set_due_date', [inv1, '2026-05-30'], /locked/)
await refused('E11 a locked receipt cannot be corrected', 'owner', 'acct_correct_money', [r1, '2026-05-02', rupees(1)], /locked/)
await refused('nothing new can be dated inside the locked period', 'owner', 'acct_money_in_or_out', [biz, 'receipt', anand, '2026-04-30', 100], /locked/)
await refused('the locked date cannot move back', 'owner', 'acct_lock_through', [biz, '2026-03-31'], /forward/)
check('work continues after the locked date', (await call('owner', 'acct_money_in_or_out', [biz, 'receipt', anand, '2026-05-02', 100])).ok)

console.log(failures ? `${failures} FAILED, ${passes} passed` : `all ${passes} checks passed`)
process.exit(failures ? 1 : 0)
