'use client';
import { useEffect, useRef } from 'react';
import { useEditorStore } from '@/store/editor';

/**
 * After a build has finished and the project has code but no launch pack (a free-form build, an import, an older project), asks the server to
 * add it once. The planned builders add the pack themselves, so for them this does nothing. It never runs while a build is running, only adds
 * files that are missing, and tries a project once per visit. When the feature is off the server answers "not found" and nothing happens.
 */
export function LaunchPackEnsurer() {
  const isGenerating = useEditorStore(s => s.isGenerating);
  const projectId = useEditorStore(s => s.project?.id);
  const hasCode = useEditorStore(s => Object.keys(s.files ?? {}).some(p => /\.(tsx?|jsx?|html)$/.test(p) && !p.startsWith('docs/')));
  const hasPack = useEditorStore(s => 'BUILD_SCORE.md' in (s.files ?? {}));
  const tried = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!projectId || isGenerating || !hasCode || hasPack || tried.current.has(projectId)) return;
    // A short wait, so a build that is about to save its last files is not interrupted.
    const timer = setTimeout(async () => {
      if (useEditorStore.getState().isGenerating) return;
      tried.current.add(projectId);
      try {
        const r = await fetch('/api/launch-pack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) });
        if (!r.ok) return;
        const j = await r.json() as { files?: Record<string, { path: string; content: string; language: string }> };
        if (!j.files || !Object.keys(j.files).length) return;
        const state = useEditorStore.getState();
        if (state.project?.id !== projectId) return;
        state.setFiles({ ...state.files, ...j.files });
      } catch { /* the pack is a bonus, never a reason to disturb the editor */ }
    }, 8000);
    return () => clearTimeout(timer);
  }, [projectId, isGenerating, hasCode, hasPack]);

  return null;
}
