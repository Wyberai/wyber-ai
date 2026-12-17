'use client';
// The top-bar button for "is this ready to take to market?": shows the number, opens the Launch panel. The number is worked out a
// moment after the project stops changing, and never while it is being built, so it does not slow typing or building.
import { useEffect, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { isPhoneProject } from '@/lib/is-phone-project';
import { computeReadiness, kindOf } from '@/lib/readiness';

export function ReadinessPill({ style }: { style?: React.CSSProperties }) {
  const { files, project, isGenerating } = useEditorStore();
  const [shown, setShown] = useState<{ percent: number; verdict: string } | null>(null);
  useEffect(() => {
    if (isGenerating || Object.keys(files).length < 3) return;
    const timer = setTimeout(() => {
      try {
        const r = computeReadiness({ kind: kindOf(project?.project_type, isPhoneProject(project, files as never)), name: project?.name ?? '', files: files as never, publishedUrl: (project as { deployed_url?: string; published_url?: string } | null)?.published_url ?? project?.deployed_url ?? null });
        setShown({ percent: r.percent, verdict: r.verdict });
      } catch { setShown(null); }
    }, 2500);
    return () => clearTimeout(timer);
  }, [files, project, isGenerating]);
  const colour = shown?.verdict === 'ready' ? 'var(--app-ok)' : shown?.verdict === 'almost' ? 'var(--app-warn)' : shown ? 'var(--app-bad)' : 'var(--ide-text3)';
  return (
    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'actions' }))}
      title="Is it ready to take to market? See what is missing and what to add next"
      style={{ padding: '5px 10px', flexShrink: 0, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6, ...style }}>
      <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: colour }} />
      {shown ? `Ready ${shown.percent}%` : 'Ready?'}
    </button>
  );
}
