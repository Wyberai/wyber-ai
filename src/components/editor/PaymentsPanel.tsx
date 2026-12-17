'use client';
import { useState, useEffect } from 'react';
import { useViewMode } from '@/lib/view-mode';
import { PLAIN_PAYMENTS } from '@/lib/plain-words';
import { GatewayPayments } from './GatewayPayments';

// Payment providers pulled from the same catalog ConnectorsPanel uses — this
// panel doesn't duplicate the integration logic, it's a guided, opinionated
// front door onto the same "add secret → tell the AI to wire it up" flow,
// framed around "accept payments" instead of a generic connector list.
const PAYMENT_PROVIDERS = [
  { id: 'stripe', name: 'Stripe', desc: 'The default choice — cards, subscriptions, invoices, global', icon: '💳', color: '#635BFF', recommended: true, prompt: 'Add Stripe payment integration with checkout, subscriptions, and webhook handling.', secretKeys: [{ name: 'STRIPE_SECRET_KEY', placeholder: 'sk_live_... or sk_test_...' }] },
  { id: 'razorpay', name: 'Razorpay', desc: 'Best for India — UPI, cards, netbanking', icon: '💰', color: '#0C2451', recommended: false, prompt: 'Add Razorpay payment gateway with checkout and subscription billing.', secretKeys: [{ name: 'RAZORPAY_KEY_ID', placeholder: 'Razorpay Key ID' }, { name: 'RAZORPAY_KEY_SECRET', placeholder: 'Razorpay Key Secret' }] },
  { id: 'lemonsqueezy', name: 'Lemon Squeezy', desc: 'Handles sales tax/VAT for you — good for digital products', icon: '🍋', color: '#FFC233', recommended: false, prompt: 'Add Lemon Squeezy for product sales with checkout overlay and license key validation.', secretKeys: [{ name: 'LEMONSQUEEZY_API_KEY', placeholder: 'Lemon Squeezy API key' }] },
  { id: 'paypal', name: 'PayPal', desc: 'Widely recognized checkout button', icon: '🅿', color: '#003087', recommended: false, prompt: 'Add PayPal payment buttons with checkout and order management.', secretKeys: [{ name: 'PAYPAL_CLIENT_ID', placeholder: 'PayPal Client ID' }, { name: 'PAYPAL_CLIENT_SECRET', placeholder: 'PayPal Client Secret' }] },
];

export function PaymentsPanel({ projectId, onSwitchToChat }: { projectId: string; onSwitchToChat?: () => void }) {
  const { developer } = useViewMode();
  const [vaultNames, setVaultNames] = useState<Set<string>>(new Set());

  const loadVault = () => {
    fetch('/api/secrets')
      .then(r => r.json())
      .then(d => setVaultNames(new Set((d.secrets ?? []).map((s: { name: string }) => s.name.toUpperCase()))))
      .catch(() => {});
  };

  useEffect(() => {
    loadVault();
    window.addEventListener('wyber:secrets-saved', loadVault);
    return () => window.removeEventListener('wyber:secrets-saved', loadVault);
  }, []);

  const sendToChat = (eventName: string, detail: unknown) => {
    onSwitchToChat?.();
    setTimeout(() => window.dispatchEvent(new CustomEvent(eventName, { detail })), 60);
  };

  const isConnected = (p: typeof PAYMENT_PROVIDERS[0]) => p.secretKeys.every(k => vaultNames.has(k.name.toUpperCase()));

  const connect = (p: typeof PAYMENT_PROVIDERS[0]) => {
    if (isConnected(p)) { sendToChat('wyber:chat-prompt', p.prompt); return; }
    sendToChat('wyber:request-secrets', { prompt: p.prompt, group: { label: p.name, icon: p.icon, color: p.color, keys: p.secretKeys } });
  };

  const anyConnected = PAYMENT_PROVIDERS.some(isConnected);
  // With the platform gateway on, Stripe and Razorpay are connected through it (a published app has no server of its own to run the old route).
  const gateway = process.env.NEXT_PUBLIC_APP_FUNCTIONS === 'on';
  const shown = gateway ? PAYMENT_PROVIDERS.filter(p => p.id !== 'stripe' && p.id !== 'razorpay') : PAYMENT_PROVIDERS;

  return (
    <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 14, overflow: 'auto', height: '100%' }}>
      <div>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ide-text)', marginBottom: 4 }}>💳 Accept payments</div>
        <p style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.6, margin: 0 }}>
          {developer ? 'Add real payments to your app — checkout, subscriptions, invoices. Pick a provider, add your API key, and WyberAi wires up the checkout flow and webhooks for you.' : PLAIN_PAYMENTS.intro}
        </p>
      </div>

      {anyConnected && (
        <div style={{ fontSize: 12, color: 'var(--app-ok)', background: 'var(--sg-soft)', border: '1px solid rgba(34,197,94,0.25)', borderRadius: 8, padding: '8px 10px' }}>
          {developer ? '✓ A payment provider is already connected on this project.' : PLAIN_PAYMENTS.connected}
        </div>
      )}

      {gateway && <GatewayPayments projectId={projectId} onSwitchToChat={onSwitchToChat} />}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {shown.map(p => {
          const connected = isConnected(p);
          return (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, border: p.recommended ? '1px solid rgba(99,91,255,0.35)' : '1px solid var(--ide-border)', background: 'var(--bg-surface)' }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: p.color + '18', border: `1px solid color-mix(in srgb, ${p.color} 19%, transparent)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>{p.icon}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ide-text)' }}>{p.name}</span>
                  {p.recommended && <span style={{ fontSize: 12, fontWeight: 700, color: 'color-mix(in srgb, #635BFF 60%, var(--app-text))', background: 'rgba(99,91,255,0.12)', borderRadius: 4, padding: '1px 6px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Recommended</span>}
                </div>
                <div style={{ fontSize: 12, color: 'var(--ide-text3)', marginTop: 1 }}>{developer ? p.desc : PLAIN_PAYMENTS.providers[p.id] ?? p.desc}</div>
              </div>
              <button
                onClick={() => connect(p)}
                style={{
                  padding: '6px 12px', borderRadius: 7, border: 'none', flexShrink: 0, fontFamily: 'inherit',
                  background: connected ? 'rgba(34,197,94,0.12)' : p.color,
                  color: connected ? 'var(--app-ok)' : (p.id === 'lemonsqueezy' ? '#1a1400' : '#fff'),
                  fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
                }}
              >
                {connected ? '✓ Connected' : 'Set up'}
              </button>
            </div>
          );
        })}
      </div>

      <div style={{ fontSize: 12.5, color: 'var(--ide-text3)', lineHeight: 1.5 }}>
        {developer ? 'Your API key is stored encrypted in your secrets vault and injected into every deploy — never exposed to the browser or committed to your repo.' : PLAIN_PAYMENTS.footer}
      </div>
    </div>
  );
}
