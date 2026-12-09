'use client';
import { useEditorStore } from '@/store/editor';
import { useState, useMemo } from 'react';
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
  const { activeFile, openFile, files } = useEditorStore();
  const isActive = node.path === activeFile;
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
    <button
      type="button"
      title={node.path}
      aria-current={isActive ? 'true' : undefined}
      onClick={() => openFile(node.path)}
      style={{
        ...ROW, gap: 6,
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
  );
}

export function FileTree() {
  const { files, project } = useEditorStore();
  const t = useT(EDITOR_CORE_UI_STRINGS);
  const paths = Object.keys(files);
  const tree = useMemo(() => buildTree(paths), [paths.join(',')]);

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
      {tree.length === 0 ? (
        <div style={{ padding: '24px 16px', color: 'var(--text-muted)', fontSize: 12, textAlign: 'center' }}>
          {t('fileTreeEmptyTitle')}<br />{t('fileTreeEmptyHint')}
        </div>
      ) : (
        tree.map(node => <TreeItem key={node.path} node={node} />)
      )}
      <style>{`
        .file-tree-row:hover { background: var(--bg-hover) !important; color: var(--text-primary) !important; }
      `}</style>
    </div>
  );
}
