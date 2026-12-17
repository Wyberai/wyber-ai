'use client';
// Puts the fixed booking screens (lib/backend-kit/screens) into the open project, or takes them out. No AI, no credits.
import { useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { persistProjectFiles } from '@/lib/persist-project';
import { addBookingScreens, hasBookingScreens, removeBookingScreens, type ProjectFiles } from '@/lib/backend-kit/screens';

const primary = (enabled: boolean) => ({ padding: '9px 14px', borderRadius: 8, border: 'none', background: '#3ecf8e', color: '#06281c', fontSize: 13, fontWeight: 700, cursor: enabled ? 'pointer' : 'not-allowed', opacity: enabled ? 1 : 0.5 }) as const;
const quiet = { padding: '9px 14px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 14%, transparent)', background: 'none', color: 'var(--app-text-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer' } as const;

export function BookingScreens({ projectId }: { projectId: string }) {
  const files = useEditorStore(s => s.files) as unknown as ProjectFiles;
  const building = useEditorStore(s => s.isGenerating);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [problem, setProblem] = useState('');
  const present = hasBookingScreens(files);
  const blocked = busy || building;

  const save = async (next: ProjectFiles, label: string, said: string) => {
    const store = useEditorStore.getState();
    store.pushCheckpoint(label);
    store.setFiles(next as never);
    const saved = await persistProjectFiles(projectId, next, store.project?.userId);
    if (saved) setDone(said);
    else setProblem('The change is on this screen but has not been saved yet. Keep this tab open and check the chat for the save message.');
  };

  const add = async () => {
    setBusy(true); setDone(''); setProblem('');
    try {
      const res = await fetch(`/api/connectors?projectId=${encodeURIComponent(projectId)}`);
      const data = await res.json();
      const connection = (data.connectors as { service: string; api_key: string | null; config: { url?: string } }[] | undefined)?.find(c => c.service === 'supabase');
      if (!connection?.api_key || !connection.config?.url) { setProblem('The Supabase connection could not be read. Reconnect and try again.'); return; }
      const store = useEditorStore.getState();
      const result = addBookingScreens(store.files as unknown as ProjectFiles, { url: connection.config.url, key: connection.api_key, name: store.project?.name || '' });
      if (!result.ok) { setProblem(result.reason); return; }
      await save(result.files, 'Before adding booking screens', present ? 'Booking screens updated.' : 'Booking screens added. In the preview, use the “Book online” button.');
    } catch { setProblem('The screens were not added. Check your connection and try again.'); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true); setDone(''); setProblem('');
    try { await save(removeBookingScreens(useEditorStore.getState().files as unknown as ProjectFiles), 'Before removing booking screens', 'Booking screens removed. Your Supabase data is unchanged.'); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ margin: '12px 0 0', paddingTop: 12, borderTop: '1px solid color-mix(in srgb, var(--app-text) 14%, transparent)' }}>
      <strong style={{ color: 'var(--app-text)' }}>Booking screens</strong>
      <p style={{ margin: '4px 0 8px' }}>
        {present
          ? <>Your app has them. Customers book at <code>#/book</code> and the owner manages at <code>#/book/manage</code>, added to the end of your app’s address.</>
          : <>Adds a customer booking page and an owner page that use this database, plus a “Book online” button over your app. Your app’s other screens stay as they are and still use their own data. No credits are used. Publish again to put them online.</>}
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={add} disabled={blocked} style={primary(!blocked)}>{busy ? 'Working…' : present ? 'Update the screens' : 'Add booking screens to my app'}</button>
        {present && <button type="button" onClick={remove} disabled={blocked} style={quiet}>Remove them</button>}
      </div>
      {building && <p style={{ color: 'var(--app-text-3)', margin: '6px 0 0' }}>Wait for the current build to finish.</p>}
      {done && <p role="status" style={{ color: 'var(--app-ok)', margin: '8px 0 0' }}>{done}</p>}
      {problem && <p role="alert" style={{ color: 'var(--app-bad)', margin: '8px 0 0' }}>{problem}</p>}
    </div>
  );
}
