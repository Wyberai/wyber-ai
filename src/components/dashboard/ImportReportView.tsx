'use client';
import type { ImportReport } from '@/lib/import/collect';

const SHOWN = 200;

/** What an import will keep, leave out and change, shown before the project is created. */
export function ImportReportView({ report }: { report: ImportReport }) {
  return (
    <div role="status" style={{ padding: '10px 13px', borderRadius: 8, marginBottom: 13, background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.35)', fontSize: 12.5, color: 'var(--ide-text)', lineHeight: 1.55, maxHeight: 260, overflowY: 'auto' }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>Before you import</div>
      <div>{report.technology} project. {report.kept} file{report.kept === 1 ? '' : 's'} will come in. Nothing has been created yet.</div>
      {report.overview?.length > 0 && (
        <details open style={{ marginTop: 8 }}>
          <summary style={{ cursor: 'pointer' }}>What is in it</summary>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{report.overview.map(line => <li key={line} style={{ overflowWrap: 'anywhere' }}>{line}</li>)}</ul>
          <div style={{ color: 'var(--ide-text2)' }}>Read from your files. WyberAi has not run or tested them.</div>
        </details>
      )}
      {report.notes.length > 0 && (
        <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>{report.notes.map(note => <li key={note}>{note}</li>)}</ul>
      )}
      {report.leftOut.length > 0 && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ cursor: 'pointer' }}>Left out ({report.leftOut.length})</summary>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {report.leftOut.slice(0, SHOWN).map(item => <li key={item.path} style={{ wordBreak: 'break-all' }}><code>{item.path}</code>: {item.reason}</li>)}
          </ul>
          {report.leftOut.length > SHOWN && <div>And {report.leftOut.length - SHOWN} more.</div>}
        </details>
      )}
      {report.changed.length > 0 && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ cursor: 'pointer' }}>Files WyberAi will adjust so the preview can run ({report.changed.length})</summary>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{report.changed.slice(0, SHOWN).map(path => <li key={path} style={{ wordBreak: 'break-all' }}><code>{path}</code></li>)}</ul>
        </details>
      )}
      <div style={{ marginTop: 8, color: 'var(--ide-text2)' }}>WyberAi also adds its own support files to React web apps.</div>
    </div>
  );
}
