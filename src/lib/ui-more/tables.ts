import { piece, PRODUCT, type Piece } from './define'

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const pad = (inner: string) => `<div className="mx-auto max-w-4xl p-6">${inner}</div>`
const t = (id: string, label: string, blurb: string, usage: string, source: string, credits = 6): Piece =>
  piece({ id, label: 'Table: ' + label, category: 'Tables and lists', kinds: PRODUCT, credits, blurb, usage: pad(usage) }, source.split('FOCUS').join(FOCUS))
const ROWS = `[{ id: 1, name: 'Anita Deshmukh', city: 'Pune', orders: 14, spent: 18400, status: 'Active' }, { id: 2, name: 'Rahul Mehta', city: 'Mumbai', orders: 3, spent: 2900, status: 'New' }, { id: 3, name: 'Farah Khan', city: 'Pune', orders: 22, spent: 41200, status: 'Active' }, { id: 4, name: 'Vikram Rao', city: 'Nashik', orders: 0, spent: 0, status: 'Lapsed' }, { id: 5, name: 'Meera Iyer', city: 'Pune', orders: 9, spent: 12600, status: 'Active' }]`
const COLS = `[{ key: 'name', label: 'Customer' }, { key: 'city', label: 'City' }, { key: 'orders', label: 'Orders', numeric: true }, { key: 'spent', label: 'Spent', numeric: true }]`
const TYPES = String.raw`type TbRow = Record<string, string | number>
type TbCol = { key: string; label: string; numeric?: boolean }`

export const TABLES: Piece[] = [
  t('TableSortable', 'click a heading to sort', 'Headings that sort the rows up or down when pressed, with an arrow on the one in use.', `<TableSortable columns={${COLS}} rows={${ROWS}} />`, TYPES + String.raw`
export function TableSortable({ columns = [], rows = [] }: { columns?: TbCol[]; rows?: TbRow[] }) {
  const [by, setBy] = useState<string | null>(null)
  const [dir, setDir] = useState<1 | -1>(1)
  const sorted = useMemo(() => by ? [...rows].sort((a, b) => (a[by] > b[by] ? 1 : a[by] < b[by] ? -1 : 0) * dir) : rows, [rows, by, dir])
  const press = (k: string) => { if (by === k) setDir(d => (d === 1 ? -1 : 1)); else { setBy(k); setDir(1) } }
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-border">{columns.map(c => <th key={c.key} scope="col" aria-sort={by === c.key ? (dir === 1 ? 'ascending' : 'descending') : 'none'} className={cn('px-4 py-3 font-medium', c.numeric && 'text-right')}><button type="button" onClick={() => press(c.key)} className={cn('inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground FOCUS', by === c.key && 'text-foreground')}>{c.label}{by === c.key && (dir === 1 ? <IcChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <IcChevronDown className="h-3.5 w-3.5" aria-hidden="true" />)}</button></th>)}</tr></thead>
        <tbody>{sorted.map((r, i) => <tr key={i} className="border-b border-border last:border-b-0">{columns.map(c => <td key={c.key} className={cn('px-4 py-3 text-foreground', c.numeric && 'text-right tabular-nums')}>{typeof r[c.key] === 'number' ? (r[c.key] as number).toLocaleString() : r[c.key]}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}`),
  t('TableTickAndAct', 'tick rows, then act on them', 'Tick boxes on each row; a bar appears saying how many are chosen with buttons for them.', `<TableTickAndAct columns={${COLS}} rows={${ROWS}} />`, String.raw`
export function TableTickAndAct({ columns = [], rows = [], actions = ['Export', 'Delete'] }: { columns?: TbCol[]; rows?: TbRow[]; actions?: string[] }) {
  const [on, setOn] = useState<number[]>([])
  const all = on.length === rows.length && rows.length > 0
  const flip = (i: number) => setOn(o => o.includes(i) ? o.filter(x => x !== i) : [...o, i])
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className={cn('flex items-center justify-between border-b border-border px-4 text-sm transition-colors', on.length ? 'h-12 bg-primary/10' : 'h-12')}>
        <span className="text-foreground" aria-live="polite">{on.length ? on.length + ' chosen' : 'Choose rows to act on them'}</span>
        <span className="flex gap-2">{on.length > 0 && actions.map(a => <button key={a} type="button" onClick={() => setOn([])} className="rounded-md border border-border bg-background px-3 py-1 text-xs text-foreground transition-colors hover:bg-muted FOCUS">{a}</button>)}</span>
      </div>
      <table className="w-full text-sm"><thead><tr className="border-b border-border"><th className="w-10 px-4 py-3"><input type="checkbox" aria-label="Choose all" checked={all} onChange={() => setOn(all ? [] : rows.map((_, i) => i))} className="h-4 w-4 accent-primary" /></th>{columns.map(c => <th key={c.key} scope="col" className={cn('px-4 py-3 font-medium text-muted-foreground', c.numeric && 'text-right')}>{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className={cn('border-b border-border last:border-b-0', on.includes(i) && 'bg-primary/5')}><td className="px-4 py-3"><input type="checkbox" aria-label={'Choose row ' + (i + 1)} checked={on.includes(i)} onChange={() => flip(i)} className="h-4 w-4 accent-primary" /></td>{columns.map(c => <td key={c.key} className={cn('px-4 py-3 text-foreground', c.numeric && 'text-right tabular-nums')}>{r[c.key]}</td>)}</tr>)}</tbody></table>
    </div>
  )
}`),
  t('TablePeopleStatus', 'people with a status chip', 'A name with a small round picture, a few columns and a coloured status chip at the end.', `<TablePeopleStatus rows={${ROWS}} />`, String.raw`
export function TablePeopleStatus({ rows = [] }: { rows?: TbRow[] }) {
  const tone = (s: string) => s === 'Active' ? 'bg-primary/10 text-primary' : s === 'Lapsed' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-foreground'
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-border text-left text-muted-foreground"><th className="px-4 py-3 font-medium">Customer</th><th className="px-4 py-3 font-medium">City</th><th className="px-4 py-3 text-right font-medium">Spent</th><th className="px-4 py-3 font-medium">Status</th></tr></thead>
        <tbody>{rows.map(r => <tr key={String(r.id ?? r.name)} className="border-b border-border last:border-b-0"><td className="px-4 py-3"><span className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground">{moreInitials(String(r.name))}</span><span className="text-foreground">{r.name}</span></span></td><td className="px-4 py-3 text-muted-foreground">{r.city}</td><td className="px-4 py-3 text-right tabular-nums text-foreground">{typeof r.spent === 'number' ? r.spent.toLocaleString() : r.spent}</td><td className="px-4 py-3"><span className={cn('rounded-md px-2 py-0.5 text-xs', tone(String(r.status)))}>{r.status}</span></td></tr>)}</tbody>
      </table>
    </div>
  )
}`),
  t('TableDetailsList', 'name and value pairs', 'The details of one thing as rows of a name and its value, for a side panel or a profile.', `<TableDetailsList title="Order #1042" rows={[{ label: 'Customer', value: 'Meera Iyer' }, { label: 'Placed', value: '12 March, 4:10 pm' }, { label: 'Total', value: 'Rs 1,850' }, { label: 'Payment', value: 'UPI, paid' }, { label: 'Delivery', value: 'Home, Baner' }]} />`, String.raw`
export function TableDetailsList({ title = 'Order #1042', rows = [] }: { title?: string; rows?: { label: string; value: React.ReactNode }[] }) {
  return (
    <section className="max-w-md rounded-2xl border border-border bg-card">
      <h3 className="border-b border-border px-5 py-4 text-sm font-medium text-foreground">{title}</h3>
      <dl className="divide-y divide-border">{rows.map(r => <div key={r.label} className="grid grid-cols-[7rem_1fr] gap-4 px-5 py-3 text-sm"><dt className="text-muted-foreground">{r.label}</dt><dd className="text-foreground">{r.value}</dd></div>)}</dl>
    </section>
  )
}`, 4),
  t('ListRowActions', 'actions that appear on the row', 'A list where edit and delete appear when you point at a row, and stay visible on touch screens.', `<ListRowActions items={[{ title: 'Full service', note: '2 hours, Rs 1,200' }, { title: 'Puncture repair', note: '20 minutes, Rs 150' }, { title: 'Gear tuning', note: '45 minutes, Rs 400' }]} />`, String.raw`
export function ListRowActions({ items = [], onEdit, onDelete }: { items?: { title: string; note?: string }[]; onEdit?: (i: number) => void; onDelete?: (i: number) => void }) {
  const [list, setList] = useState(items)
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
      {list.map((it, i) => (
        <li key={it.title} className="group flex items-center gap-3 px-5 py-4"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-foreground">{it.title}</p>{it.note && <p className="truncate text-sm text-muted-foreground">{it.note}</p>}</div>
          <span className="flex gap-1 opacity-100 transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
            <button type="button" aria-label={'Edit ' + it.title} onClick={() => onEdit?.(i)} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground FOCUS"><IcPencil className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" aria-label={'Delete ' + it.title} onClick={() => { setList(l => l.filter((_, k) => k !== i)); onDelete?.(i) }} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive FOCUS"><IcTrash2 className="h-4 w-4" aria-hidden="true" /></button>
          </span>
        </li>
      ))}
    </ul>
  )
}`, 5),
  t('ListGroupedByDay', 'grouped under day headings', 'Entries grouped under Today, Yesterday and older days, each heading sticking as you scroll.', `<ListGroupedByDay groups={[{ day: 'Today', items: [{ text: 'Invoice #1042 paid', time: '4:10 pm' }, { text: 'New booking added', time: '11:32 am' }] }, { day: 'Yesterday', items: [{ text: 'Stock order sent', time: '6:45 pm' }, { text: 'Customer note added', time: '2:05 pm' }] }, { day: '10 March', items: [{ text: 'Price list updated', time: '9:30 am' }] }]} />`, String.raw`
export function ListGroupedByDay({ groups = [] }: { groups?: { day: string; items: { text: string; time?: string }[] }[] }) {
  return (
    <div className="max-h-96 overflow-y-auto rounded-2xl border border-border bg-card">
      {groups.map(g => (
        <section key={g.day}>
          <h3 className="sticky top-0 border-b border-border bg-muted px-5 py-2 text-xs font-medium text-muted-foreground">{g.day}</h3>
          <ul className="divide-y divide-border">{g.items.map((it, i) => <li key={i} className="flex justify-between gap-4 px-5 py-3.5 text-sm"><span className="text-foreground">{it.text}</span><span className="shrink-0 tabular-nums text-muted-foreground">{it.time}</span></li>)}</ul>
        </section>
      ))}
    </div>
  )
}`, 5),
  t('ListReorder', 'move items up and down', 'A list where each item has up and down buttons, for putting things in order.', `<ListReorder items={['Welcome message', 'Price list', 'Opening hours', 'How to reach us']} />`, String.raw`
export function ListReorder({ items = [], onChange }: { items?: string[]; onChange?: (next: string[]) => void }) {
  const [list, setList] = useState(items)
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= list.length) return; const next = [...list]; [next[i], next[j]] = [next[j], next[i]]; setList(next); onChange?.(next) }
  return (
    <ol className="max-w-md space-y-2" aria-label="Order of items">
      {list.map((it, i) => (
        <li key={it} className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3"><span className="w-5 text-sm tabular-nums text-muted-foreground">{i + 1}</span><span className="flex-1 text-sm text-foreground">{it}</span>
          <button type="button" aria-label={'Move ' + it + ' up'} disabled={i === 0} onClick={() => move(i, -1)} className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted disabled:opacity-30 FOCUS"><IcChevronUp className="h-4 w-4" aria-hidden="true" /></button>
          <button type="button" aria-label={'Move ' + it + ' down'} disabled={i === list.length - 1} onClick={() => move(i, 1)} className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted disabled:opacity-30 FOCUS"><IcChevronDown className="h-4 w-4" aria-hidden="true" /></button>
        </li>
      ))}
    </ol>
  )
}`, 5),
  t('TableOpenRows', 'rows that open for more', 'Each row opens to show more detail underneath, one at a time.', `<TableOpenRows rows={[{ title: 'Order #1042', right: 'Rs 1,850', more: 'Full service and a new chain. Collected on Saturday by Meera.' }, { title: 'Order #1041', right: 'Rs 640', more: 'Puncture repair, both wheels.' }, { title: 'Order #1040', right: 'Rs 2,200', more: 'Brake pads, gear cable and a tune.' }]} />`, String.raw`
export function TableOpenRows({ rows = [] }: { rows?: { title: string; right?: string; more: string }[] }) {
  const [open, setOpen] = useState<number | null>(0)
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
      {rows.map((r, i) => (
        <li key={r.title}>
          <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center gap-3 px-5 py-4 text-left FOCUS"><IcChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open === i && 'rotate-90')} aria-hidden="true" /><span className="flex-1 text-sm font-medium text-foreground">{r.title}</span><span className="text-sm tabular-nums text-muted-foreground">{r.right}</span></button>
          {open === i && <p className="px-5 pb-5 pl-12 text-sm leading-relaxed text-muted-foreground">{r.more}</p>}
        </li>
      ))}
    </ul>
  )
}`),
  t('TableCardsOnPhone', 'a table that becomes cards on a phone', 'A table on a wide screen that turns into stacked cards, each field labelled, on a narrow one.', `<TableCardsOnPhone columns={${COLS}} rows={${ROWS}} />`, String.raw`
export function TableCardsOnPhone({ columns = [], rows = [] }: { columns?: TbCol[]; rows?: TbRow[] }) {
  return (
    <div className="rounded-2xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead className="hidden md:table-header-group"><tr className="border-b border-border">{columns.map(c => <th key={c.key} scope="col" className={cn('px-4 py-3 font-medium text-muted-foreground', c.numeric ? 'text-right' : 'text-left')}>{c.label}</th>)}</tr></thead>
        <tbody className="block md:table-row-group">{rows.map((r, i) => <tr key={i} className="block border-b border-border p-4 last:border-b-0 md:table-row md:p-0">{columns.map(c => <td key={c.key} className={cn('flex justify-between gap-4 py-1 md:table-cell md:px-4 md:py-3', c.numeric && 'md:text-right')}><span className="text-muted-foreground md:hidden">{c.label}</span><span className="text-foreground">{r[c.key]}</span></td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}`, 7),
  t('TableSearchChips', 'search and filter chips above', 'A search box and status chips above the table that narrow the rows as you type or press.', `<TableSearchChips rows={${ROWS}} />`, String.raw`
export function TableSearchChips({ rows = [] }: { rows?: TbRow[] }) {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('All')
  const statuses = ['All', ...Array.from(new Set(rows.map(r => String(r.status))))]
  const shown = rows.filter(r => (status === 'All' || r.status === status) && String(r.name).toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div className="rounded-2xl border border-border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <label className="relative flex-1 min-w-[10rem]"><span className="sr-only">Search customers</span><IcSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search customers" className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground FOCUS" /></label>
        <div role="group" aria-label="Status" className="flex gap-1.5">{statuses.map(s => <button key={s} type="button" aria-pressed={s === status} onClick={() => setStatus(s)} className={cn('h-8 rounded-full border px-3 text-xs transition-colors FOCUS', s === status ? 'border-foreground bg-foreground text-background' : 'border-border text-foreground hover:bg-muted')}>{s}</button>)}</div>
      </div>
      <ul className="divide-y divide-border" aria-live="polite">{shown.length ? shown.map(r => <li key={String(r.id)} className="flex items-center justify-between px-4 py-3 text-sm"><span className="text-foreground">{r.name}</span><span className="text-muted-foreground">{r.status}</span></li>) : <li className="px-4 py-8 text-center text-sm text-muted-foreground">No one matches that.</li>}</ul>
    </div>
  )
}`, 7),
  t('TablePaged', 'pages with next and back', 'A table that shows a few rows at a time, with page numbers and a count of how many there are.', `<TablePaged columns={${COLS}} rows={[...${ROWS}, ...${ROWS}, ...${ROWS}]} pageSize={4} />`, String.raw`
export function TablePaged({ columns = [], rows = [], pageSize = 5 }: { columns?: TbCol[]; rows?: TbRow[]; pageSize?: number }) {
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const from = page * pageSize
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <table className="w-full text-sm"><thead><tr className="border-b border-border">{columns.map(c => <th key={c.key} scope="col" className={cn('px-4 py-3 font-medium text-muted-foreground', c.numeric ? 'text-right' : 'text-left')}>{c.label}</th>)}</tr></thead><tbody>{rows.slice(from, from + pageSize).map((r, i) => <tr key={i} className="border-b border-border last:border-b-0">{columns.map(c => <td key={c.key} className={cn('px-4 py-3 text-foreground', c.numeric && 'text-right tabular-nums')}>{r[c.key]}</td>)}</tr>)}</tbody></table>
      <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm"><span className="text-muted-foreground">{from + 1} to {Math.min(rows.length, from + pageSize)} of {rows.length}</span><span className="flex items-center gap-1"><button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)} className="flex h-8 w-8 items-center justify-center rounded-md border border-border disabled:opacity-40 FOCUS"><IcChevronLeft className="h-4 w-4" aria-hidden="true" /></button><span className="px-2 tabular-nums text-foreground">{page + 1} / {pages}</span><button type="button" aria-label="Next page" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="flex h-8 w-8 items-center justify-center rounded-md border border-border disabled:opacity-40 FOCUS"><IcChevronRight className="h-4 w-4" aria-hidden="true" /></button></span></div>
    </div>
  )
}`, 7),
  t('TableInvoiceLines', 'invoice lines with totals', 'Items, quantity and price as rows, then the subtotal, the tax and the total underneath.', `<TableInvoiceLines lines={[{ item: 'Full service', qty: 1, price: 1200 }, { item: 'Chain and sprocket', qty: 1, price: 650 }, { item: 'Brake pads', qty: 2, price: 220 }]} taxRate={0.18} />`, String.raw`
export function TableInvoiceLines({ lines = [], taxRate = 0.18, prefix = 'Rs ' }: { lines?: { item: string; qty: number; price: number }[]; taxRate?: number; prefix?: string }) {
  const sub = lines.reduce((n, l) => n + l.qty * l.price, 0)
  const tax = Math.round(sub * taxRate)
  const money = (n: number) => prefix + n.toLocaleString()
  return (
    <div className="max-w-xl overflow-hidden rounded-2xl border border-border bg-card">
      <table className="w-full text-sm"><thead><tr className="border-b border-border text-left text-muted-foreground"><th className="px-5 py-3 font-medium">Item</th><th className="px-3 py-3 text-right font-medium">Qty</th><th className="px-3 py-3 text-right font-medium">Price</th><th className="px-5 py-3 text-right font-medium">Amount</th></tr></thead>
        <tbody>{lines.map(l => <tr key={l.item} className="border-b border-border"><td className="px-5 py-3 text-foreground">{l.item}</td><td className="px-3 py-3 text-right tabular-nums text-muted-foreground">{l.qty}</td><td className="px-3 py-3 text-right tabular-nums text-muted-foreground">{l.price.toLocaleString()}</td><td className="px-5 py-3 text-right tabular-nums text-foreground">{(l.qty * l.price).toLocaleString()}</td></tr>)}</tbody></table>
      <dl className="space-y-2 px-5 py-4 text-sm"><div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="tabular-nums text-foreground">{money(sub)}</dd></div><div className="flex justify-between"><dt className="text-muted-foreground">Tax ({Math.round(taxRate * 100)}%)</dt><dd className="tabular-nums text-foreground">{money(tax)}</dd></div><div className="flex justify-between border-t border-border pt-3 text-base font-medium"><dt className="text-foreground">Total</dt><dd className="tabular-nums text-foreground">{money(sub + tax)}</dd></div></dl>
    </div>
  )
}`, 6),
]
