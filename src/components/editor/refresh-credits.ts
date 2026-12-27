// Reads the balance again after something that may have charged or refunded, so the number at the top is true.
import { useEditorStore } from '@/store/editor'

export function refreshCredits(): void {
  void fetch('/api/credits/deduct')
    .then(r => r.json())
    .then(d => { if (typeof d?.credits === 'number') useEditorStore.getState().setCredits(d.credits) })
    .catch(() => {})
}
