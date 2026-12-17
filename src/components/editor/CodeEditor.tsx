'use client';
import { errorHeadline } from '@/lib/error-headline';
import { useEditorStore } from '@/store/editor';
import { useCallback, useEffect, useRef, useState } from 'react';
import { persistProjectFiles } from '@/lib/persist-project';
import { useChangeReview } from '@/store/change-review';
import { unsavedPaths, forSaving, savedPaths } from '@/lib/hand-edits';
import dynamic from 'next/dynamic';
import { useT } from '@/lib/i18n/useT';
import { EDITOR_CORE_UI_STRINGS } from '@/lib/i18n/dict/editor-core-ui';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), { ssr: false });
const MonacoDiff = dynamic(() => import('@monaco-editor/react').then(m => m.DiffEditor), { ssr: false });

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

// What each file held before it was typed in, so a file or the whole set can be put back. Kept for the page's lifetime.
const baselines = new Map<string, string>();

export function CodeEditor({ readOnly = false }: { readOnly?: boolean } = {}) {
  const { files, activeFile, setFile, markFileDirty } = useEditorStore();
  const t = useT(EDITOR_CORE_UI_STRINGS);
  const file = activeFile ? files[activeFile] : null;

  const handleChange = useCallback((value: string | undefined) => {
    if (!activeFile || value === undefined) return;
    const current = useEditorStore.getState().files[activeFile];
    if (current && !current.isDirty && !baselines.has(activeFile)) baselines.set(activeFile, current.content);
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
    if (ok) {
      const done = savedPaths(sent, useEditorStore.getState().files, dirty);
      for (const path of done) useEditorStore.getState().markFileDirty(path, false);
      // What the person typed and saved is theirs, so it does not show up as an AI change in the review.
      useChangeReview.getState().acceptPaths(done);
    }
    setSaving(false);
  }, [readOnly]);
  const previewError = useEditorStore(s => s.previewError);
  const [showDiff, setShowDiff] = useState(false);
  const revert = useCallback((paths: string[]) => {
    const st = useEditorStore.getState();
    for (const path of paths) {
      const original = baselines.get(path);
      if (original === undefined || !st.files[path]) continue;
      st.setFile(path, original);
      st.markFileDirty(path, false);
      baselines.delete(path);
    }
  }, []);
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
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '5px 10px', background: 'var(--app-raised)', color: 'var(--app-text)', fontSize: 12 }}>
        <span role="status" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={previewError ?? undefined}>
          Unsaved edits in {unsaved} file{unsaved === 1 ? '' : 's'}
          {previewError ? <span style={{ color: 'var(--app-bad)' }}> · this does not build yet: {errorHeadline(previewError, 90)}</span> : null}
        </span>
        <span style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
        <button type="button" onClick={() => revert(unsavedPaths(useEditorStore.getState().files))} disabled={saving} title="Put every unsaved file back as it was"
          style={{ padding: '3px 10px', borderRadius: 6, border: '1px solid rgba(232,238,247,.3)', background: 'transparent', color: 'var(--app-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Revert all</button>
        {activeFile && file?.isDirty && baselines.has(activeFile) ? (
          <button type="button" onClick={() => setShowDiff(d => !d)} title="Compare this file with how it was before you typed"
            style={{ padding: '3px 10px', borderRadius: 6, border: '1px solid rgba(232,238,247,.3)', background: showDiff ? 'rgba(232,238,247,.15)' : 'transparent', color: 'var(--app-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{showDiff ? 'Back to editor' : 'View changes'}</button>
        ) : null}
        {activeFile && file?.isDirty ? (
          <button type="button" onClick={() => revert([activeFile])} disabled={saving} title="Put this file back as it was"
            style={{ padding: '3px 10px', borderRadius: 6, border: '1px solid rgba(232,238,247,.3)', background: 'transparent', color: 'var(--app-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Revert file</button>
        ) : null}
        <button type="button" onClick={() => void save()} disabled={saving || isGenerating} title="Save (Ctrl+S)"
          style={{ padding: '3px 12px', borderRadius: 6, border: 'none', background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 12, fontWeight: 700, cursor: saving || isGenerating ? 'default' : 'pointer', opacity: saving || isGenerating ? 0.6 : 1 }}>
          {saving ? 'Saving…' : isGenerating ? 'Wait for the build' : previewError ? 'Save anyway' : 'Save'}
        </button>
        </span>
      </div>
    )}
    <div style={{ flex: 1, minHeight: 0 }}>
    {showDiff && file.isDirty && baselines.has(activeFile ?? '') ? (
      <MonacoDiff height="100%" language={file.language} original={baselines.get(activeFile ?? '') ?? ''} modified={file.content} theme="vs-dark"
        options={{ readOnly: true, renderSideBySide: false, fontSize: 13, minimap: { enabled: false }, scrollBeyondLastLine: false }} />
    ) : (
    <MonacoEditor
      key={activeFile}
      height="100%"
      language={file.language}
      value={file.content}
      theme="vs-dark"
      options={readOnly ? { ...MONACO_OPTIONS, readOnly: true, domReadOnly: true } : MONACO_OPTIONS}
      onChange={handleChange}
      beforeMount={(monaco) => {
        // Only the project's own text is open here, not its packages, so type checking reports false "Cannot find module" errors.
        // Syntax errors stay on, which is what shows a typo.
        const ts = monaco.languages.typescript;
        for (const defaults of [ts.typescriptDefaults, ts.javascriptDefaults]) {
          defaults.setDiagnosticsOptions({ noSemanticValidation: true, noSuggestionDiagnostics: true, noSyntaxValidation: false });
          defaults.setCompilerOptions({ target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.ReactJSX, allowJs: true, allowNonTsExtensions: true, moduleResolution: ts.ModuleResolutionKind.NodeJs });
        }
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
            'editor.lineHighlightBackground': 'var(--app-raised)',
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
    )}
    </div>
    </div>
  );
}
