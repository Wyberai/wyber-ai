'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Report = { name: string; pages: string[]; posts: number; pictures: number };

// Bring a WordPress site in, by its address or its export file. What was found is shown first; nothing is made until then.
export function WordPressImport({ name, onClose }: { name: string; onClose: () => void }) {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [found, setFound] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async (confirm: boolean) => {
    if (!file && !url.trim()) { setError('Enter the site’s address, or choose its export file.'); return; }
    setBusy(true); setError('');
    try {
      let body: BodyInit;
      const headers: Record<string, string> = {};
      if (file) {
        const form = new FormData();
        form.append('file', file);
        form.append('name', name);
        if (confirm) form.append('confirm', 'true');
        body = form;
      } else {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify({ url: url.trim(), name, confirm });
      }
      const res = await fetch('/api/projects/import-wordpress', { method: 'POST', headers, body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || 'The site could not be imported.');
      else if (data.needsConfirm) setFound(data.report);
      else { onClose(); router.push(`/project/${data.project.id}?type=${data.project_type}`); }
    } catch { setError('Could not reach the server.'); }
    finally { setBusy(false); }
  };

  const input = { width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid rgba(148,163,184,0.25)', background: 'transparent', color: 'inherit', fontSize: 13.5, boxSizing: 'border-box' } as const;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 13 }}>
      <label style={{ fontSize: 12.5, fontWeight: 600 }}>
        Your WordPress site’s address
        <input value={url} onChange={e => { setUrl(e.target.value); setFound(null); }} placeholder="https://yourshop.com" style={{ ...input, marginTop: 5 }} />
      </label>
      <label style={{ fontSize: 12.5, fontWeight: 600 }}>
        Or its export file (WordPress: Tools, then Export)
        <input type="file" accept=".xml,text/xml,application/xml" onChange={e => { setFile(e.target.files?.[0] ?? null); setFound(null); }} style={{ ...input, marginTop: 5 }} />
      </label>
      <p style={{ fontSize: 12, opacity: 0.7, margin: 0, lineHeight: 1.5 }}>Your pages, posts and pictures come across into a new design. Plugins, the old theme, shop orders and forms do not. Free. Import only a site you own.</p>
      {found && (
        <div role="status" style={{ fontSize: 12.5, lineHeight: 1.6, border: '1px solid var(--sg-soft)', borderRadius: 8, padding: '9px 12px' }}>
          <strong>{found.name || 'Your site'}</strong>: {found.pages.length} page{found.pages.length === 1 ? '' : 's'}, {found.posts} post{found.posts === 1 ? '' : 's'}, {found.pictures} picture{found.pictures === 1 ? '' : 's'}.
          {found.pages.length > 0 && <div style={{ opacity: 0.75 }}>{found.pages.slice(0, 8).join(' · ')}</div>}
        </div>
      )}
      {error && <div role="alert" style={{ fontSize: 12.5, color: 'var(--app-bad)' }}>{error}</div>}
      <button type="button" disabled={busy} onClick={() => send(Boolean(found))} style={{ padding: '10px 18px', borderRadius: 9, border: 'none', background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 13.5, fontWeight: 700, cursor: busy ? 'wait' : 'pointer' }}>
        {busy ? 'Working…' : found ? 'Bring it in' : 'Look at my site'}
      </button>
    </div>
  );
}
