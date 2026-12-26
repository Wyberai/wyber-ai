'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { UpgradeModal } from './UpgradeModal';

// What someone on the free holiday build sees when they try to publish or download: the plans, in their own currency.
export function UnlockWindow({ projectName, onClose }: { projectName?: string; onClose: () => void }) {
  const [account, setAccount] = useState<{ currency: 'USD' | 'INR'; plan?: string } | null>(null);

  useEffect(() => {
    fetch('/api/credits/deduct')
      .then(r => r.json())
      .then((d: { currency?: string; plan?: string }) => setAccount({ currency: d.currency === 'INR' ? 'INR' : 'USD', plan: d.plan }))
      .catch(() => setAccount({ currency: 'USD' }));
  }, []);

  // Nothing until the currency is known, so nobody sees the wrong prices for a moment.
  if (!account) return null;
  return createPortal(
    <UpgradeModal open trigger="publish-locked" currency={account.currency} currentPlan={account.plan} projectName={projectName} onClose={onClose} />,
    document.body,
  );
}
