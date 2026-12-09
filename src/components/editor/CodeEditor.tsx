'use client';
import { useEditorStore } from '@/store/editor';
import { useCallback, useEffect, useRef, useState } from 'react';
import { persistProjectFiles } from '@/lib/persist-project';
import { unsavedPaths, forSaving, savedPaths } from '@/lib/hand-edits';
import dynamic from 'next/dynamic';
import { useT } from '@/lib/i18n/useT';
import { EDITOR_CORE_UI_STRINGS } from '@/lib/i18n/dict/editor-core-ui';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), { ssr: false });

const MONACO_OPTIONS = {
  fontSize: 13,
  fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
  fontLigatures: true,
  lineHeight: 20,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  renderLineHighlight: 'line' as const,
  padding: { top: 16, bottom: 16 },
  tabSize: 2,
  wordWrap: 'on' as const,
  lineNumbers: 'on' as const,
  glyphMargin: false,
  folding: true,
  lineDecorationsWidth: 8,
  lineNumbersMinChars: 3,
  overviewRulerBorder: false,
  scrollbar: { verticalScrollbarSize: 6, horizontalScrollbarSize: 6 },
  smoothScrolling: true,
  cursorBlinking: 'smooth' as const,
  cursorSmoothCaretAnimation: 'on' as const,
  bracketPairColorization: { enabled: true },
  guides: { bracketPairs: true, indentation: true },
};

export function CodeEditor({ readOnly = false }: { readOnly?: boolean } = {}) {
  const { files, activeFile, setFile, markFileDirty } = useEditorStore();
  const t = useT(EDITOR_CORE_UI_STRINGS);
  const file = activeFile ? files[activeFile] : null;

  const handleChange = useCallback((value: string | undefined) => {
    if (!activeFile || value === undefined) return;
    setFile(activeFile, value);
    markFileDirty(activeFile, true);
  }, [activeFile, setFile, markFileDirty]);

  // Typing changes only what is on screen; saving writes the project, as chat changes do.
  const isGenerating = useEditorStore(s => s.isGenerating);
  const unsaved = readOnly ? 0 : unsavedPaths(files).length;
  const [saving, setSaving] = useState(false);
  const save = useCallback(async () => {
    const state = useEditorStore.getState();
    const dirty = unsavedPaths(state.files);
    const projectId = state.project?.id;
    // A running build writes the same files and saves them itself.
    if (readOnly || !dirty.length || !projectId || state.isGenerating) return;
    setSaving(true);
    const sent = forSaving(state.files);
    const ok = await persistProjectFiles(projectId, sent, state.project?.userId);
    if (ok) for (const path of savedPaths(sent, useEditorStore.getState().files, dirty)) useEditorStore.getState().markFileDirty(path, false);
    setSaving(false);
  }, [readOnly]);
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void saveRef.current(); }
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('keydown', keys);
    return () => { window.removeEventListener('beforeunload', warn); window.removeEventListener('keydown', keys); };
  }, [unsaved]);

  if (!file) {
    return (
      <div style={{
        height: '100%', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        color: 'var(--text-muted)', gap: 12,
      }}>
        <div style={{ fontSize: 32, opacity: 0.3 }}>⚡</div>
        <div style={{ fontSize: 13 }}>{t('codeEditorNoFileOpenTitle')}</div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', opacity: 0.6 }}>
          {t('codeEditorNoFileOpenHint')}
        </div>
      </div>
    );
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
    {unsaved > 0 && (
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '5px 10px', background: '#14202e', color: '#e8eef7', fontSize: 12 }}>
        <span role="status">Unsaved edits in {unsaved} file{unsaved === 1 ? '' : 's'}</span>
        <button type="button" onClick={() => void save()} disabled={saving || isGenerating} title="Save (Ctrl+S)"
          style={{ padding: '3px 12px', borderRadius: 6, border: 'none', background: '#0EA5E9', color: '#03111c', fontSize: 12, fontWeight: 700, cursor: saving || isGenerating ? 'default' : 'pointer', opacity: saving || isGenerating ? 0.6 : 1 }}>
          {saving ? 'Saving…' : isGenerating ? 'Wait for the build' : 'Save'}
        </button>
      </div>
    )}
    <div style={{ flex: 1, minHeight: 0 }}>
    <MonacoEditor
      key={activeFile}
      height="100%"
      language={file.language}
      value={file.content}
      theme="vs-dark"
      options={readOnly ? { ...MONACO_OPTIONS, readOnly: true, domReadOnly: true } : MONACO_OPTIONS}
      onChange={handleChange}
      beforeMount={(monaco) => {
        // Override theme to match our dark IDE
        monaco.editor.defineTheme('forge-dark', {
          base: 'vs-dark',
          inherit: true,
          rules: [
            { token: 'comment', foreground: '4a4a6a', fontStyle: 'italic' },
            { token: 'keyword', foreground: 'c792ea' },
            { token: 'string', foreground: 'c3e88d' },
            { token: 'number', foreground: 'f78c6c' },
            { token: 'type', foreground: '82aaff' },
            { token: 'function', foreground: '82aaff' },
            { token: 'variable', foreground: 'eeffff' },
          ],
          colors: {
            'editor.background': '#141416',
            'editor.foreground': '#eeffff',
            'editor.lineHighlightBackground': '#14202e',
            'editorLineNumber.foreground': '#2e2e50',
            'editorLineNumber.activeForeground': '#5555aa',
            'editor.selectionBackground': '#3d3d6680',
            'editorCursor.foreground': '#7c6ef7',
            'editorIndentGuide.background1': '#2a2a3a',
            'editorBracketHighlight.foreground1': '#7c6ef7',
            'editorBracketHighlight.foreground2': '#c3e88d',
            'editorBracketHighlight.foreground3': '#f78c6c',
          },
        });
        monaco.editor.setTheme('forge-dark');
      }}
    />
    </div>
    </div>
  );
}
