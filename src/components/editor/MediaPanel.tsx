'use client';
// Media: the pictures in the app and the videos for it, in one place, for the simple view and the developer view alike.
import { useState } from 'react';
import { ImagesPanel } from './ImagesPanel';
import { VideoPanel } from './VideoPanel';

export function MediaPanel({ projectId }: { projectId?: string }) {
  const [tab, setTab] = useState<'images' | 'video'>('images');
  const pill = (on: boolean) => ({ flex: 1, padding: '7px 10px', borderRadius: 8, border: '1px solid ' + (on ? 'var(--accent, var(--app-accent))' : 'var(--ide-border)'), background: on ? 'rgba(14,165,233,0.12)' : 'none', color: 'var(--ide-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const);
  return (
    <div>
      <div role="tablist" aria-label="Media" style={{ display: 'flex', gap: 6, padding: '10px 14px 0' }}>
        <button type="button" role="tab" aria-selected={tab === 'images'} style={pill(tab === 'images')} onClick={() => setTab('images')}>Images</button>
        <button type="button" role="tab" aria-selected={tab === 'video'} style={pill(tab === 'video')} onClick={() => setTab('video')}>Video</button>
      </div>
      {tab === 'images' ? <ImagesPanel projectId={projectId} /> : <VideoPanel projectId={projectId} />}
    </div>
  );
}
