'use client';
import { useEditorStore } from '@/store/editor';
import { useState, useMemo } from 'react';
import { searchFiles } from '@/lib/code-search';
import { isProtected, lockPath, protectedPatterns, unlockPath } from '@/lib/protected-files';
import { useT } from '@/lib/i18n/useT';
import { EDITOR_CORE_UI_STRINGS } from '@/lib/i18n/dict/editor-core-ui';

const FILE_ICONS: Record<string, { icon: string; color: string }> = {
  tsx: { icon: '⚛', color: '#61dafb' },
  ts: { icon: 'TS', color: '#3178c6' },
  jsx: { icon: '⚛', color: '#61dafb' },
  js: { icon: 'JS', color: '#f0db4f' },
  css: { icon: '✦', color: '#264de4' },
  html: { icon: '◇', color: '#e44d26' },
  json: { icon: '{}', color: '#fbc02d' },
  md: { icon: '¶', color: '#888' },
  vue: { icon: '▲', color: '#42b883' },
  svg: { icon: '◈', color: '#ff9800' },
};

function getFileIcon(path: string) {
  const ext = path.split('.').pop() ?? '';
  return FILE_ICONS[ext] ?? { icon: '·', color: 'var(--text-muted)' };
}

function fileName(path: string) {
  return path.split('/').pop() ?? path;
}

const ROW = {
  display: 'flex', alignItems: 'center', width: '100%', textAlign: 'left',
  borderWidth: 0, fontFamily: 'inherit',
} as const;
const NAME = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;

interface TreeNode {
  name: string;
  path: string;
  type: 'file' | 'dir';
  children?: TreeNode[];
}

function buildTree(paths: string[]): TreeNode[] {
  const root: TreeNode[] = [];
  const dirMap = new Map<string, TreeNode>();

  // A real filesystem can never have a file and a folder share the same
  // path, but the generated-app file map isn't guaranteed to respect that
  // (e.g. a stub/import-fixup writing a nested path like
  // "src/index.css/extra.ts" alongside the real file "src/index.css"). Left
  // unfiltered, the loop below would create a 'file' node AND a 'dir' node
  // at the identical path as siblings — the exact "two children with the
  // same key" React warning (and the growing re-render loop that came with
  // it). Drop any path whose full string is also a strict prefix of another
  // path — it can't be represented as a tree node either way, so it's
  // excluded from the tree (the file itself is untouched; this only affects
  // this sidebar's rendering).
  const usablePaths = paths.filter(path =>
    !paths.some(other => other !== path && other.startsWith(path + '/'))
  );

  for (const path of usablePaths.sort()) {
    const parts = path.split('/');
    let current = root;
    let accumulated = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accumulated = accumulated ? `${accumulated}/${part}` : part;

      if (i === parts.length - 1) {
        current.push({ name: part, path, type: 'file' });
      } else {
        let dir = dirMap.get(accumulated);
        if (!dir) {
          dir = { name: part, path: accumulated, type: 'dir', children: [] };
          dirMap.set(accumulated, dir);
          current.push(dir);
        }
        current = dir.children!;
      }
    }
  }
  return root;
}

function TreeItem({ node, depth = 0 }: { node: TreeNode; depth?: number }) {
  const [open, setOpen] = useState(true);
  const { activeFile, openFile, files, knowledge, setKnowledge, project } = useEditorStore();
  const isActive = node.path === activeFile;
  const locked = node.type === 'file' && isProtected(node.path, protectedPatterns(knowledge));
  // Locking writes the project's own "Never change these files" rule; builds are told to follow it and the editor offers to put a file back.
  const toggleLock = async (e: { stopPropagation: () => void; preventDefault: () => void }) => {
    e.stopPropagation(); e.preventDefault();
    if (!project?.id) return;
    const next = locked ? unlockPath(knowledge, node.path) : lockPath(knowledge, node.path);
    setKnowledge(next);
    try { await fetch('/api/projects/knowledge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId: project.id, knowledge: next }) }); }
    catch { setKnowledge(knowledge); }
  };
  const isDirty = node.type === 'file' && files[node.path]?.isDirty;

  if (node.type === 'dir') {
    return (
      <div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(o => !o)}
          style={{
            ...ROW, background: 'transparent', gap: 5,
            padding: `3px 8px 3px ${16 + depth * 12}px`,
            cursor: 'pointer', color: 'var(--text-secondary)',
            fontSize: 12, userSelect: 'none',
          }}
          className="file-tree-row"
        >
          <span style={{ fontSize: 12, opacity: 0.6, width: 10 }}>{open ? '▼' : '▶'}</span>
          <span style={{ fontSize: 12, opacity: 0.5 }}>📁</span>
          <span style={NAME}>{node.name}</span>
        </button>
        {open && node.children?.map(child => (
          <TreeItem key={child.path} node={child} depth={depth + 1} />
        ))}
      </div>
    );
  }

  const { icon, color } = getFileIcon(node.path);

  return (
    <div className="file-tree-wrap" style={{ display: 'flex', alignItems: 'center' }}>
    <button
      type="button"
      title={node.path}
      aria-current={isActive ? 'true' : undefined}
      onClick={() => openFile(node.path)}
      style={{
        ...ROW, gap: 6, flex: 1, minWidth: 0, width: 'auto',
        padding: `3px 8px 3px ${22 + depth * 12}px`,
        cursor: 'pointer', fontSize: 12,
        background: isActive ? 'var(--bg-overlay)' : 'transparent',
        color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
        borderLeftStyle: 'solid', borderLeftWidth: 2, borderLeftColor: isActive ? 'var(--accent)' : 'transparent',
        userSelect: 'none',
      }}
      className="file-tree-row"
    >
      <span style={{ fontSize: 12, fontWeight: 700, color, minWidth: 16, textAlign: 'center', fontFamily: 'monospace' }}>
        {icon}
      </span>
      <span style={{ ...NAME, flex: 1 }}>{node.name}</span>
      {isDirty && (
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)', flexShrink: 0 }} />
      )}
    </button>
    <button type="button" aria-label={locked ? 'Unlock file' : 'Lock file'} aria-pressed={locked}
      title={locked ? 'Locked: builds must not change this file. Click to unlock.' : 'Lock this file so builds do not change it'}
      onClick={toggleLock} className={locked ? 'file-lock locked' : 'file-lock'}
      style={{ ...ROW, width: 'auto', background: 'transparent', fontSize: 11, flexShrink: 0, cursor: 'pointer', padding: '2px 6px' }}>{locked ? '🔒' : '🔓'}</button>
    </div>
  );
}

export function FileTree() {
  const { files, project } = useEditorStore();
  const t = useT(EDITOR_CORE_UI_STRINGS);
  const paths = Object.keys(files);
  const tree = useMemo(() => buildTree(paths), [paths.join(',')]);
  const { openFile } = useEditorStore();
  const [query, setQuery] = useState('');
  const hits = useMemo(() => searchFiles(files, query), [files, query]);
  const jump = (path: string, line: number) => {
    openFile(path);
    // The editor shows the file a moment later; then the line is brought into view.
    setTimeout(() => {
      const w = window as unknown as { monaco?: { editor: { getEditors: () => Array<{ revealLineInCenter: (n: number) => void; setPosition: (p: { lineNumber: number; column: number }) => void }> } } };
      const ed = w.monaco?.editor.getEditors()[0];
      ed?.revealLineInCenter(line); ed?.setPosition({ lineNumber: line, column: 1 });
    }, 350);
  };

  return (
    <div style={{ height: '100%', overflow: 'auto', paddingTop: 4 }}>
      {/* Project name header */}
      <div style={{
        padding: '8px 12px', fontSize: 12, fontWeight: 600,
        color: 'var(--text-muted)', textTransform: 'uppercase',
        letterSpacing: '0.08em',
      }}>
        <div style={NAME}>{project?.name ?? t('fileTreeDefaultProjectName')}</div>
      </div>
      <div style={{ padding: '0 8px 6px' }}>
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search in files" aria-label="Search in files"
          style={{ width: '100%', boxSizing: 'border-box', padding: '4px 8px', fontSize: 12, borderRadius: 6, border: '1px solid var(--ide-border, rgba(150,190,235,.25))', background: 'var(--bg-elevated, rgba(255,255,255,.04))', color: 'var(--text-primary)' }} />
      </div>
      {query.trim().length >= 2 ? (
        hits.length === 0 ? (
          <div style={{ padding: '12px 14px', color: 'var(--text-muted)', fontSize: 12 }}>Nothing found for “{query.trim()}”.</div>
        ) : (
          <div role="list" aria-label="Search results">
            {hits.map((h, i) => (
              <button key={h.path + ':' + h.line + ':' + i} type="button" role="listitem" onClick={() => jump(h.path, h.line)} title={h.path + ':' + h.line}
                style={{ ...ROW, flexDirection: 'column', alignItems: 'flex-start', gap: 1, padding: '4px 10px', background: 'transparent', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: 11 }} className="file-tree-row">
                <span style={{ ...NAME, maxWidth: '100%', color: 'var(--text-primary)' }}>{h.path.split('/').pop()}<span style={{ opacity: 0.6 }}> : {h.line}</span></span>
                <span style={{ ...NAME, maxWidth: '100%', fontFamily: 'monospace', opacity: 0.8 }}>{h.text}</span>
              </button>
            ))}
          </div>
        )
      ) : tree.length === 0 ? (
        <div style={{ padding: '24px 16px', color: 'var(--text-muted)', fontSize: 12, textAlign: 'center' }}>
          {t('fileTreeEmptyTitle')}<br />{t('fileTreeEmptyHint')}
        </div>
      ) : (
        tree.map(node => <TreeItem key={node.path} node={node} />)
      )}
      <style>{`
        .file-tree-row:hover { background: var(--bg-hover) !important; color: var(--text-primary) !important; }
        .file-lock { opacity: 0; transition: opacity .12s; }
        .file-tree-wrap:hover .file-lock, .file-lock:focus, .file-lock.locked { opacity: .75; }
      `}</style>
    </div>
  );
}
