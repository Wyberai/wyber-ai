'use client';
// The Payments tab: taking payments (setting up) and Money (seeing what came in). One entry in both views.
import { useState } from 'react';
import { PaymentsPanel } from './PaymentsPanel';
import { FinancialsPanel } from './FinancialsPanel';

export function MoneyHub({ projectId, onSwitchToChat }: { projectId: string; onSwitchToChat?: () => void }) {
  const [tab, setTab] = useState<'take' | 'money'>('money');
  const pill = (on: boolean) => ({ flex: 1, padding: '7px 10px', borderRadius: 8, border: '1px solid ' + (on ? 'var(--accent, var(--app-accent))' : 'var(--ide-border)'), background: on ? 'rgba(14,165,233,0.12)' : 'none', color: 'var(--ide-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const);
  return (
    <div>
      <div role="tablist" aria-label="Payments" style={{ display: 'flex', gap: 6, padding: '10px 14px 0' }}>
        <button type="button" role="tab" aria-selected={tab === 'money'} style={pill(tab === 'money')} onClick={() => setTab('money')}>Money</button>
        <button type="button" role="tab" aria-selected={tab === 'take'} style={pill(tab === 'take')} onClick={() => setTab('take')}>Take payments</button>
      </div>
      {tab === 'money' ? <FinancialsPanel projectId={projectId} /> : <PaymentsPanel projectId={projectId} onSwitchToChat={onSwitchToChat} />}
    </div>
  );
}
