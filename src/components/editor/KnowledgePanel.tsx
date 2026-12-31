'use client';
import { captureSnapshot, readyForCapture, type Snapshot } from '@/lib/site-export/snapshot';
import { isPhoneProject } from '@/lib/is-phone-project';
import { extractImageDirectives, replaceTokenInFiles } from '@/lib/image-directives';
import { sanitizeFiles } from '@/lib/sanitize-files';
import { useState, useEffect, useRef, useCallback } from 'react';
import { PLAIN_NOTES_EXAMPLE } from '@/lib/plain-words';
import { useEditorStore } from '@/store/editor';
import { useT } from '@/lib/i18n/useT';
import { EDITOR_TOOLS_STRINGS } from '@/lib/i18n/dict/editor-tools';
import { COMMON_STRINGS } from '@/lib/i18n/dict/common';
import { MyRules } from './MyRules';
import { MySkills } from './MySkills';
import { MyChecks } from './MyChecks';
import { McpConnections } from './McpConnections';
import { ProjectGuide } from './ProjectGuide';
import { ProjectMemory } from './ProjectMemory';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';
import { useViewMode } from '@/lib/view-mode';
import { asKnowledgeNote } from '@/lib/mcp-client/note';
import { withProjectRulesTemplate, hasProjectRulesTemplate } from '@/lib/project-rules-template';
import { projectDocument } from '@/lib/project-docs';
import { BusinessDocs } from './BusinessDocs';
import { AppMapView } from './AppMapView';
import { TechnologyCard } from '@/components/editor/TechnologyCard';

interface Props {
  projectId?: string;
}

export function KnowledgePanel({ projectId }: Props) {
  const { developer } = useViewMode();
  const t = useT(EDITOR_TOOLS_STRINGS);
  const tc = useT(COMMON_STRINGS);
  const { knowledge, setKnowledge, files, framework, project } = useEditorStore();
  // The phone editor does not set the project's type, so the type alone would offer a phone app the web downloads.
  const phone = isPhoneProject({ project_type: project?.project_type, framework }, files);
  const [localValue, setLocalValue] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [generating, setGenerating] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load knowledge from store (already hydrated by IDELayout) on mount
  useEffect(() => {
    setLocalValue(knowledge || '');
    setLoaded(true);
  }, [knowledge]);

  // Debounced auto-save to Supabase
  const save = useCallback((value: string) => {
    if (!projectId) return;
    setSaveState('saving');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        await fetch('/api/projects/knowledge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId, knowledge: value }),
        });
        setKnowledge(value); // keep store in sync so generation picks it up
        setSaveState('saved');
        setTimeout(() => setSaveState('idle'), 1500);
      } catch {
        setSaveState('idle');
      }
    }, 700);
  }, [projectId, setKnowledge]);

  const handleChange = (value: string) => {
    setLocalValue(value);
    save(value);
  };

  // Built in the browser from the files themselves: no AI call, no credits.
  const downloadDocument = () => {
    const name = useEditorStore.getState().project?.name ?? 'Project';
    const url = URL.createObjectURL(new Blob([projectDocument(files, { name, knowledge: localValue })], { type: 'text/markdown' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'PROJECT.md'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadWord = async () => {
    const name = useEditorStore.getState().project?.name ?? 'Project';
    const { toDocx } = await import('@/lib/md-docx');
    const bytes = await toDocx(projectDocument(files, { name, knowledge: localValue }));
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'PROJECT.docx'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // The browser's own print dialog saves it as a PDF, so nothing is uploaded anywhere.
  const downloadPdf = async () => {
    const name = useEditorStore.getState().project?.name ?? 'Project';
    const { toPrintPage } = await import('@/lib/md-print');
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
    frame.onload = () => { frame.contentWindow?.focus(); frame.contentWindow?.print(); setTimeout(() => frame.remove(), 60_000); };
    frame.srcdoc = toPrintPage(projectDocument(files, { name, knowledge: localValue }), name);
    document.body.appendChild(frame);
  };

  const downloadSlides = async () => {
    const name = useEditorStore.getState().project?.name ?? 'Project';
    const { toSlides } = await import('@/lib/md-print');
    const url = URL.createObjectURL(new Blob([toSlides(projectDocument(files, { name, knowledge: localValue }), name)], { type: 'text/html' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'PROJECT-slides.html'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const [nextNote, setNextNote] = useState('');
  const downloadAsNext = async () => {
    setNextNote('Preparing…');
    const res = await fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, format: 'nextjs' }) }).catch(() => null);
    if (!res?.ok) { setNextNote((await res?.json().catch(() => null))?.error ?? 'Could not prepare the download'); return; }
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = url; link.download = 'project-nextjs.zip'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNextNote('Downloaded. Read NEXTJS.md inside first.');
  };

  const [htmlNote, setHtmlNote] = useState('');
  const downloadAsHtml = async () => {
    setHtmlNote('Preparing…');
    const res = await fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, format: 'html' }) }).catch(() => null);
    if (!res?.ok) { setHtmlNote((await res?.json().catch(() => null))?.error ?? 'Could not prepare the download'); return; }
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = url; link.download = `${(useEditorStore.getState().project?.name ?? 'app').toString().replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'app'}.html`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setHtmlNote('Downloaded. It opens in any browser and loads React and Tailwind from a CDN, so it needs an internet connection.');
  };

  const [moveNote, setMoveNote] = useState('');
  const downloadAs = async (format: 'wordpress' | 'vue') => {
    setMoveNote('Preparing…');
    try {
      const { project: current, files: now } = useEditorStore.getState();
      let snapshot: Snapshot | undefined;
      let short = '';
      // A website is copied as it looks, so the page is drawn here first. An app is described by its own records file.
      if (format === 'wordpress' || !now['src/build-spec.json'] || current?.project_type === 'website') {
        // The photos the preview already made, so the copy shows them and not placeholders.
        let withPhotos = now;
        const wanted = extractImageDirectives(now);
        if (wanted.length) {
          const got = await fetch('/api/images/resolve-directives', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, directives: wanted, cachedOnly: true }) }).then(r => (r.ok ? r.json() : null)).catch(() => null);
          for (const [token, address] of Object.entries((got?.urls ?? {}) as Record<string, string>)) withPhotos = replaceTokenInFiles(withPhotos, token, address);
        }
        const built = await fetch('/api/web-bundle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files: sanitizeFiles(readyForCapture(withPhotos)), projectId }) }).then(r => r.json());
        if (!built.html || built.error) throw new Error('The preview does not build, so there is nothing to copy yet.');
        snapshot = await captureSnapshot(built.html);
        if (snapshot.missed) short = ` ${snapshot.missed} pages were too many to fit and are not in it.`;
      }
      const res = await fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, format, snapshot }) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Could not prepare the download');
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url; link.download = format === 'wordpress' ? 'wordpress-theme.zip' : 'vue-project.zip'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMoveNote((format === 'wordpress' ? 'Downloaded. In WordPress: Appearance, Themes, Add New, Upload Theme.' : 'Downloaded. Run npm install, then npm run dev.') + short);
    } catch (e) { setMoveNote(e instanceof Error ? e.message : 'Could not prepare the download'); }
  };

  const [flutterNote, setFlutterNote] = useState('');
  const downloadAsFlutter = async () => {
    setFlutterNote('Preparing…');
    const res = await fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, format: 'flutter' }) }).catch(() => null);
    if (!res?.ok) { setFlutterNote((await res?.json().catch(() => null))?.error ?? 'Could not prepare the download'); return; }
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = url; link.download = 'flutter-app.zip'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setFlutterNote('Downloaded. Open README.md inside for the three steps to run it with Flutter.');
  };

  // Auto-generate knowledge from current app files (Lovable's "T=0" feature)
  const handleGenerate = async () => {
    if (generating || Object.keys(files).length === 0) return;
    setGenerating(true);
    try {
      const fileContext = Object.entries(files)
        .slice(0, 12)
        .map(([path, f]) => `<file path="${path}">\n${(f as any).content.slice(0, 1500)}\n</file>`)
        .join('\n\n');

      const prompt = `Analyze this ${framework} app's files and write a concise project knowledge document (a PRD-style brief). Include: product vision (1-2 sentences), core features (bullet list), the design system/visual style observed, and any user roles. Keep it under 300 words. Output ONLY the knowledge document as plain markdown text, no code, no file blocks, no preamble.`;

      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, framework, fileContext, history: [], modelTier: 'fast', projectId }),
      });

      if (!res.body) throw new Error('No response');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let raw = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        raw += decoder.decode(value, { stream: true });
      }
      // Strip any stray file blocks just in case
      const cleaned = raw.replace(/<file[\s\S]*?<\/file>/g, '').trim();
      const finalText = cleaned || raw.trim();
      setLocalValue(finalText);
      save(finalText);
    } catch (err) {
      console.error('Knowledge generation failed:', err);
    }
    setGenerating(false);
  };

  return (
    <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', background: 'var(--bg-surface)' }}>
      {/* Explainer */}
      <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--ide-border)', flexShrink: 0 }}>
        <p style={{ fontSize: 12, color: 'var(--ide-text2)', margin: 0, lineHeight: 1.5 }}>
          {developer ? <>{t('knowledgeExplainerPart1')} <strong style={{ color: 'var(--ide-text)' }}>{t('knowledgeExplainerEveryPrompt')}</strong> {t('knowledgeExplainerPart2')}</> : t('knowledgeSimpleIntro')}
        </p>
      </div>

      {Object.keys(files).length > 0 && <AppMapView files={files} projectId={projectId} />}

      {/* Auto-generate */}
      <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--ide-border)', flexShrink: 0 }}>
        <button
          onClick={handleGenerate}
          disabled={generating || Object.keys(files).length === 0}
          style={{
            width: '100%', padding: '8px 12px', borderRadius: 8,
            border: '1px solid var(--accent-dim)',
            background: generating ? 'var(--bg-overlay)' : 'var(--accent-glow)',
            color: 'var(--accent)', fontSize: 12, fontWeight: 600,
            cursor: generating || Object.keys(files).length === 0 ? 'not-allowed' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            opacity: Object.keys(files).length === 0 ? 0.5 : 1,
          }}
        >
          {generating ? (
            <><span style={{ width: 11, height: 11, border: '2px solid var(--accent)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite', display: 'inline-block' }} /> {t('knowledgeAnalyzing')}</>
          ) : (
            <>{t('knowledgeAutoGenerate')}</>
          )}
        </button>
      </div>

      {/* Editor */}
      <div style={{ flex: '1 0 auto', display: 'flex', flexDirection: 'column', minHeight: 240, padding: '10px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--ide-text3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{developer ? t('knowledgeLabel') : t('knowledgeSimpleLabel')}</span>
          <span style={{ fontSize: 12, color: saveState === 'saved' ? 'var(--ide-green)' : 'var(--ide-text3)' }}>
            {saveState === 'saving' ? tc('saving') : saveState === 'saved' ? t('knowledgeSavedDone') : ''}
          </span>
        </div>
        <textarea aria-label={developer ? t('knowledgePlaceholder') : t('knowledgeSimpleLabel')}
          value={localValue}
          onChange={e => handleChange(e.target.value)}
          placeholder={developer ? t('knowledgePlaceholder') : PLAIN_NOTES_EXAMPLE}
          style={{
            flex: 1, width: '100%', resize: 'none',
            background: 'var(--bg-elevated)', border: '1px solid var(--ide-border)',
            borderRadius: 8, padding: '12px', color: 'var(--ide-text)',
            fontSize: 12, lineHeight: 1.6, fontFamily: 'var(--font-mono, monospace)',
            outline: 'none',
          }}
        />
      </div>
      {developer && loaded && !hasProjectRulesTemplate(localValue) && (
        <div style={{ flexShrink: 0, padding: '0 14px 10px' }}>
          <button type="button" className="btn btn-ghost" onClick={() => handleChange(withProjectRulesTemplate(localValue))} style={{ width: '100%', justifyContent: 'center', fontSize: 12 }}>+ Add project plan and rules headings</button>
        </div>
      )}
      {/* The person's own settings for every project sit above the long reference cards, where they can be found. */}
      <MyRules />
      <MySkills />
      <MyChecks />
      {developer && Object.keys(files).length > 0 && <TechnologyCard projectType={phone ? 'mobile' : project?.project_type} />}
      {developer && Object.keys(files).length > 0 && (
        <div style={{ flexShrink: 0, padding: '0 14px 10px' }}>
          <button type="button" className="btn btn-ghost" onClick={downloadDocument} style={{ width: '100%', justifyContent: 'center', fontSize: 12 }}>↓ Download project document</button>
          <button type="button" className="btn btn-ghost" onClick={downloadWord} style={{ width: '100%', justifyContent: 'center', fontSize: 12 }}>↓ Download it as a Word file</button>
          <button type="button" className="btn btn-ghost" onClick={downloadPdf} style={{ width: '100%', justifyContent: 'center', fontSize: 12 }}>↓ Save it as a PDF</button>
          <button type="button" className="btn btn-ghost" onClick={downloadSlides} style={{ width: '100%', justifyContent: 'center', fontSize: 12 }}>↓ Download it as slides</button>
          {process.env.NEXT_PUBLIC_BUSINESS_DOCS === 'on' && <BusinessDocs />}
          {files['App.tsx'] === undefined && (
            <button type="button" className="btn btn-ghost" onClick={downloadAsNext} style={{ width: '100%', justifyContent: 'center', fontSize: 12 }}>↓ Download as Next.js (TypeScript)</button>
          )}
          {nextNote && <p role="status" style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--ide-text2)' }}>{nextNote}</p>}
          {!phone && (
            <button type="button" className="btn btn-ghost" onClick={downloadAsHtml} style={{ width: '100%', justifyContent: 'center', fontSize: 12 }}>↓ Download as one HTML file</button>
          )}
          {!phone && project?.project_type === 'website' && (
            <button type="button" className="btn btn-ghost" onClick={() => downloadAs('wordpress')} style={{ width: '100%', justifyContent: 'center', fontSize: 12 }}>↓ Download as a WordPress theme</button>
          )}
          {!phone && (
            <button type="button" className="btn btn-ghost" onClick={() => downloadAs('vue')} style={{ width: '100%', justifyContent: 'center', fontSize: 12 }}>↓ Download as a Vue project</button>
          )}
          {moveNote && <p role="status" style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--ide-text2)' }}>{moveNote}</p>}
          {phone && process.env.NEXT_PUBLIC_FLUTTER_EXPORT === 'on' && (
            <button type="button" className="btn btn-ghost" onClick={downloadAsFlutter} style={{ width: '100%', justifyContent: 'center', fontSize: 12 }}>↓ Download as a Flutter project</button>
          )}
          {flutterNote && <p role="status" style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--ide-text2)' }}>{flutterNote}</p>}
          {htmlNote && <p role="status" style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--ide-text2)' }}>{htmlNote}</p>}
        </div>
      )}
      {developer && projectId && <ProjectGuide projectId={projectId} />}
      {projectId && <ProjectMemory projectId={projectId} />}
      {projectId && process.env.NEXT_PUBLIC_FULL_MEMORY === 'on' && <a href="/settings?tab=memory" style={{ flexShrink: 0, borderTop: '1px solid var(--ide-border)', padding: '10px 14px', fontSize: 12, fontWeight: 700, color: 'var(--ide-text)', textDecoration: 'none' }}>Memory is in Settings →</a>}
      {developer
        ? <McpConnections onAdd={(source, tool, text) => handleChange(`${localValue.trimEnd()}${localValue.trim() ? '\n\n' : ''}${asKnowledgeNote(source, tool, text)}`)} />
        : null}
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
