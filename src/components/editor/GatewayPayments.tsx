'use client';
import { useEffect, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { SECRET_NAMES, type Provider, type PayItem } from '@/lib/app-functions/config';
import { buyButtonsPrompt, money } from '@/lib/app-functions/buy-prompt';
import { findItems } from '@/lib/app-functions/find-items';

// Take real payments from a published app. The owner sets the prices and saves the provider's keys here; the keys go to the vault and the
// prices to the project, and the published app asks the platform to start each payment (see lib/app-functions). Shown only when the gateway is on.

type Billing = 'once' | 'month' | 'year'
interface Row { name: string; price: string; productId: string; billing: Billing }
interface State {
  connected: boolean; provider?: Provider; mode?: 'test' | 'live'; currency?: string; items?: Record<string, PayItem>; keysSaved?: boolean; webhookSecretSaved?: boolean; webhookUrl?: string
  invoice?: { businessName: string; address: string; taxId: string; taxName: string; taxRate: number } | null
  subscriptions?: { id: string; item_name: string; status: string; cancel_at_period_end: boolean; email: string | null }[]
  problem?: string
  orders?: { id: string; item_name: string; quantity: number; amount: number; currency: string; status: string; created_at: string }[]
}

const LABEL: Record<string, string> = {
  PAY_RAZORPAY_KEY_ID: 'Razorpay Key ID', PAY_RAZORPAY_KEY_SECRET: 'Razorpay Key Secret', PAY_RAZORPAY_WEBHOOK_SECRET: 'Webhook secret (add it after the first save)',
  PAY_STRIPE_SECRET_KEY: 'Stripe secret key', PAY_STRIPE_WEBHOOK_SECRET: 'Webhook secret (leave empty: set up for you)',
  PAY_DODO_API_KEY: 'Dodo Payments API key', PAY_DODO_WEBHOOK_SECRET: 'Dodo webhook signing secret',
}
const PROVIDER_NAME: Record<Provider, string> = { razorpay: 'Razorpay (India)', stripe: 'Stripe (global)', dodo: 'Dodo Payments (tax handled)' }
const DEFAULT_CURRENCY: Record<Provider, string> = { razorpay: 'INR', stripe: 'USD', dodo: 'USD' }
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item';

const box = { padding: 12, borderRadius: 10, border: '1px solid var(--ide-border)', background: 'var(--ide-bg2, transparent)', display: 'flex', flexDirection: 'column', gap: 8 } as const;
const input = { padding: '7px 9px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text)', fontSize: 12.5, fontFamily: 'inherit', minWidth: 0 } as const;
const btn = (primary = true) => ({ padding: '7px 12px', borderRadius: 7, border: primary ? 'none' : '1px solid var(--ide-border)', background: primary ? 'var(--app-accent)' : 'transparent', color: primary ? 'var(--app-on-solid)' : 'var(--ide-text2)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }) as const;

export function GatewayPayments({ projectId, onSwitchToChat }: { projectId: string; onSwitchToChat?: () => void }) {
  const [state, setState] = useState<State | null>(null);
  const [editing, setEditing] = useState(false);
  const [provider, setProvider] = useState<Provider>('razorpay');
  const [currency, setCurrency] = useState('INR');
  const [rows, setRows] = useState<Row[]>([{ name: '', price: '', productId: '', billing: 'once' }]);
  const [mode, setMode] = useState<'test' | 'live'>('test');
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ webhookUrl: string; next: string; provider: Provider; webhookDone: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [inv, setInv] = useState({ businessName: '', address: '', taxId: '', taxName: '', taxRate: '' });
  const setFiles = useEditorStore(s => s.setFiles);
  const [found, setFound] = useState<string | null>(null);

  const load = () => {
    if (!projectId) { setState({ connected: false }); return; }
    fetch(`/api/app-functions/payments?projectId=${encodeURIComponent(projectId)}`).then(r => r.json()).then(j => setState(j && typeof j === 'object' && 'connected' in j ? j : { connected: false })).catch(() => setState({ connected: false }));
  };
  useEffect(load, [projectId]);

  const pickProvider = (p: Provider) => { setProvider(p); setCurrency(DEFAULT_CURRENCY[p]); setSecrets({}); };

  const connect = async () => {
    setError(null);
    const items: Record<string, { name: string; amount: number; billing?: Billing }> = {};
    for (const r of rows.filter(r => r.name.trim() || r.price.trim())) {
      const price = Number(r.price);
      if (!r.name.trim() || !Number.isFinite(price) || price <= 0) { setError('Give every item a name and a price above zero.'); return; }
      let key = slug(r.name); let n = 2;
      while (items[key]) key = `${slug(r.name)}-${n++}`;
      if (provider === 'dodo' && !r.productId.trim()) { setError('Add the Dodo product id for every item. Create the product in Dodo with the same price.'); return; }
      items[key] = { name: r.name.trim(), amount: Math.round(price * 100), ...(provider === 'dodo' ? { productId: r.productId.trim() } : {}), ...(r.billing !== 'once' ? { billing: r.billing } : {}) };
    }
    if (!Object.keys(items).length) { setError('Add at least one item to sell.'); return; }
    // With keys already saved, the form can be sent without them to change only the prices.
    const typed = Object.fromEntries(Object.entries(secrets).filter(([, v]) => v.trim()));
    setBusy(true);
    try {
      const res = await fetch('/api/app-functions/payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, provider, currency, items, secrets: typed, ...(provider === 'dodo' ? { mode } : { invoice: inv }) }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setError(j.error || 'Could not connect payments.'); return; }
      // The server wrote the two files; put the same copies in the editor so a later save does not undo them.
      const cur = useEditorStore.getState().files ?? {};
      setFiles({ ...cur, ...(j.files ?? {}) } as typeof cur);
      setSecrets({}); setEditing(false); setDone({ webhookUrl: j.webhookUrl, next: [j.next, j.subscriptionNote].filter(Boolean).join(' '), provider, webhookDone: j.webhookDone === true }); setCopied(false); load();
    } catch { setError('Could not reach the server.'); } finally { setBusy(false); }
  };

  // Fill the list from the products already in the app's code. The owner still reviews every name and price before connecting.
  const fillFromApp = () => {
    const items = findItems(useEditorStore.getState().files as Record<string, { content?: string }>);
    if (!items.length) { setFound('No products with a price were found in your app. Add them below.'); return; }
    setRows(items.map(i => ({ name: i.name, price: String(i.price), productId: '', billing: 'once' as Billing })));
    setFound(`Found ${items.length} product${items.length === 1 ? '' : 's'} in your app. Check every name and price, then connect.`);
  };

  const startEdit = () => {
    if (state?.connected && state.items) {
      setProvider(state.provider ?? 'razorpay'); setCurrency(state.currency ?? 'INR'); setMode(state.mode ?? 'test');
      setRows(Object.values(state.items).map(i => ({ name: i.name, price: (i.amount / 100).toString(), productId: i.productId ?? '', billing: (i.billing ?? 'once') as Billing })));
    }
    const was = state?.invoice;
    setInv({ businessName: was?.businessName ?? '', address: was?.address ?? '', taxId: was?.taxId ?? '', taxName: was?.taxName ?? '', taxRate: was?.taxRate ? String(was.taxRate) : '' });
    setDone(null); setEditing(true);
  };

  const addButtons = () => {
    if (!state?.items || !state.currency) return;
    onSwitchToChat?.();
    setTimeout(() => window.dispatchEvent(new CustomEvent('wyber:chat-prompt', { detail: buyButtonsPrompt(state.items!, state.currency!) })), 60);
  };

  if (!state) return <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>Loading…</div>;
  const showForm = editing || !state.connected;
  // Dodo needs its webhook secret, so it is in both lists: show each field once.
  const names = [...new Set([...SECRET_NAMES[provider].required, SECRET_NAMES[provider].webhook])];
  const resave = !!state.connected && state.provider === provider && state.keysSaved;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ide-text)' }}>Take payments from your published app</div>
      {state.problem && <div role="alert" style={{ fontSize: 12, color: 'var(--app-warn)' }}>{state.problem}</div>}

      {done && (
        <div style={{ ...box, borderColor: 'rgba(34,197,94,0.35)' }} role="status">
          <div style={{ fontSize: 12.5, color: 'var(--app-ok)', fontWeight: 700 }}>Payments are connected.</div>
          <div style={{ fontSize: 12, color: 'var(--ide-text2)', lineHeight: 1.55 }}>{done.next}</div>
          {!done.webhookDone && (<>
            <code style={{ fontSize: 11.5, wordBreak: 'break-all', color: 'var(--ide-text2)' }}>{done.webhookUrl}</code>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" style={btn(false)} onClick={async () => { try { await navigator.clipboard.writeText(done.webhookUrl); setCopied(true); } catch { /* the address is shown above */ } }}>{copied ? 'Copied' : 'Copy the address'}</button>
              {done.provider === 'razorpay' && <a style={{ ...btn(false), textDecoration: 'none' }} href="https://dashboard.razorpay.com/app/webhooks" target="_blank" rel="noopener noreferrer">Open Razorpay webhooks</a>}
              {done.provider === 'stripe' && <a style={{ ...btn(false), textDecoration: 'none' }} href="https://dashboard.stripe.com/webhooks" target="_blank" rel="noopener noreferrer">Open Stripe webhooks</a>}
            </div>
          </>)}
        </div>
      )}

      {showForm ? (
        <div style={box}>
          <div style={{ display: 'flex', gap: 6 }}>
            {(['razorpay', 'stripe', 'dodo'] as Provider[]).map(p => (
              <button key={p} type="button" onClick={() => pickProvider(p)} style={{ ...btn(provider === p), flex: 1, padding: '7px 6px' }} aria-pressed={provider === p}>{PROVIDER_NAME[p]}</button>
            ))}
          </div>
          {provider === 'dodo' && (
            <label style={{ fontSize: 12, color: 'var(--ide-text3)' }}>Mode
              <select value={mode} onChange={e => setMode(e.target.value === 'live' ? 'live' : 'test')} style={{ ...input, marginLeft: 8 }} aria-label="Dodo mode">
                <option value="test">Test (no real money)</option><option value="live">Live</option>
              </select>
            </label>
          )}
          <label style={{ fontSize: 12, color: 'var(--ide-text3)' }}>Currency
            <input value={currency} onChange={e => setCurrency(e.target.value.toUpperCase().slice(0, 3))} style={{ ...input, width: 70, marginLeft: 8 }} aria-label="Currency code" />
          </label>
          <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{provider === 'dodo' ? 'What you sell. Create each product in Dodo first and use the same price here: Dodo charges its own product price, and tax is added by Dodo.' : 'What you sell. The price is set here, on the server, so a visitor cannot change it.'}</div>
          <button type="button" onClick={fillFromApp} style={{ ...btn(false), alignSelf: 'flex-start' }}>Fill from my app</button>
          {found && <div role="status" style={{ fontSize: 12, color: 'var(--ide-text2)' }}>{found}</div>}
          {rows.map((r, i) => (
            <div key={i} style={{ display: 'flex', gap: 6 }}>
              <input value={r.name} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Name, e.g. T-shirt" style={{ ...input, flex: 1 }} aria-label={`Item ${i + 1} name`} />
              <input value={r.price} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} placeholder="Price" inputMode="decimal" style={{ ...input, width: 80 }} aria-label={`Item ${i + 1} price`} />
              <select value={r.billing} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, billing: e.target.value as Billing } : x)))} style={{ ...input, width: 92 }} aria-label={`Item ${i + 1} billing`}>
                <option value="once">Once</option><option value="month">Monthly</option><option value="year">Yearly</option>
              </select>
              {provider === 'dodo' && <input value={r.productId} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, productId: e.target.value } : x)))} placeholder="pdt_…" style={{ ...input, width: 90 }} aria-label={`Item ${i + 1} Dodo product id`} />}
              {rows.length > 1 && <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} style={btn(false)} aria-label={`Remove item ${i + 1}`}>×</button>}
            </div>
          ))}
          <button type="button" onClick={() => setRows([...rows, { name: '', price: '', productId: '', billing: 'once' }])} style={{ ...btn(false), alignSelf: 'flex-start' }}>+ Add item</button>
          <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{resave ? 'Your keys are already saved. Leave these empty to keep them.' : 'Use your test keys first. They are checked with the provider, then stored encrypted. They never go in your app.'}</div>
          {names.map(n => (
            <input key={n} type="password" autoComplete="off" value={secrets[n] ?? ''} onChange={e => setSecrets({ ...secrets, [n]: e.target.value })} placeholder={LABEL[n] ?? n} style={input} aria-label={LABEL[n] ?? n} />
          ))}
          {provider !== 'dodo' && (
            <details>
              <summary style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ide-text)', cursor: 'pointer' }}>Invoices (optional)</summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                <div style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 }}>Fill these in and each sale gets a numbered invoice, linked in the receipt. Your prices are treated as already including tax, so nothing extra is charged. Check the invoice with your accountant.</div>
                <input value={inv.businessName} onChange={e => setInv({ ...inv, businessName: e.target.value })} placeholder="Business name" aria-label="Business name" style={input} />
                <textarea value={inv.address} onChange={e => setInv({ ...inv, address: e.target.value })} placeholder="Business address" aria-label="Business address" rows={2} style={{ ...input, resize: 'vertical' }} />
                <div style={{ display: 'flex', gap: 6 }}>
                  <input value={inv.taxName} onChange={e => setInv({ ...inv, taxName: e.target.value })} placeholder="Tax, e.g. GST" aria-label="Tax name" style={{ ...input, width: 100 }} />
                  <input value={inv.taxRate} onChange={e => setInv({ ...inv, taxRate: e.target.value })} placeholder="Rate %" inputMode="decimal" aria-label="Tax rate percent" style={{ ...input, width: 70 }} />
                  <input value={inv.taxId} onChange={e => setInv({ ...inv, taxId: e.target.value })} placeholder="Registration number" aria-label="Tax registration number" style={{ ...input, flex: 1 }} />
                </div>
              </div>
            </details>
          )}
          {error && <div role="alert" style={{ fontSize: 12, color: 'var(--app-bad)' }}>{error}</div>}
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" disabled={busy} onClick={connect} style={btn()}>{busy ? 'Checking your keys…' : state.connected ? 'Save changes' : 'Connect payments'}</button>
            {state.connected && <button type="button" onClick={() => { setEditing(false); setError(null); }} style={btn(false)}>Cancel</button>}
          </div>
        </div>
      ) : (
        <div style={box}>
          <div style={{ fontSize: 12.5, color: 'var(--ide-text)' }}>{state.provider === 'stripe' ? 'Stripe' : state.provider === 'dodo' ? `Dodo Payments (${state.mode})` : 'Razorpay'} · {state.currency} · keys {state.keysSaved ? 'saved' : 'missing'}</div>
          {Object.entries(state.items ?? {}).map(([k, it]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ide-text2)' }}><span>{it.name} <code style={{ opacity: 0.6 }}>{k}</code></span><span>{money(it.amount, state.currency ?? '')}{it.billing ? ` / ${it.billing}` : ''}</span></div>
          ))}
          {state.webhookUrl && <div style={{ fontSize: 11.5, color: 'var(--ide-text3)', wordBreak: 'break-all' }}>Webhook address ({state.webhookSecretSaved ? 'secret saved' : 'secret not saved yet'}): {state.webhookUrl}</div>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" onClick={addButtons} style={btn()}>Add Buy buttons to my app</button>
            <button type="button" onClick={startEdit} style={btn(false)}>Change prices or keys</button>
          </div>
          <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>Publish the app after adding the buttons. Payments work from the published address, not from the editor preview.</div>
        </div>
      )}

      {state.connected && (state.subscriptions?.length ?? 0) > 0 && (
        <div style={box}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ide-text)' }}>Subscribers ({state.subscriptions!.filter(x => x.status === 'active').length} active)</div>
          {state.subscriptions!.slice(0, 10).map(x => (
            <div key={x.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: 'var(--ide-text2)' }}>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.email || 'No email'} · {x.item_name}</span>
              <span style={{ whiteSpace: 'nowrap' }}>{x.status === 'past_due' ? 'Payment failed' : x.status === 'cancelled' ? 'Cancelled' : x.cancel_at_period_end ? 'Ending' : 'Active'}</span>
            </div>
          ))}
        </div>
      )}

      {state.connected && (state.orders?.length ?? 0) > 0 && (
        <div style={box}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ide-text)' }}>Latest orders</span>
            <a href={`/api/app-functions/orders?projectId=${encodeURIComponent(projectId)}`} download style={{ fontSize: 12, color: 'var(--app-accent)' }}>Download all (CSV)</a>
          </div>
          {state.orders!.slice(0, 8).map(o => (
            <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ide-text2)' }}>
              <span>{o.quantity} × {o.item_name}</span><span>{money(o.amount, o.currency)} · {o.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
