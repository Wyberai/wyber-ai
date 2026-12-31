'use client';
import { useState } from 'react';
import type { LicenceFinding } from '@/lib/licences';
import { applyPackageFixes, type PackageFix } from '@/lib/package-fixes';
import { useEditorStore } from '@/store/editor';

// Dependency vulnerability scan — shared by RlsScanPanel (Supabase projects)
// and WyberCloudScanPanel (WyberCloud projects), since it checks package.json
// against OSV.dev regardless of which database connector a project uses.

interface DepFinding { package: string; version: string; id: string; summary: string; severity: 'critical' | 'high' | 'medium' | 'low'; url: string }
interface DepReport { packagesScanned: number; packagesSkipped: number; vulnerabilityCount: number; findings: DepFinding[]; scannedAt: string; fixes?: PackageFix[]; licences?: { checked: number; notChecked: number; findings: LicenceFinding[] } }

const DEP_SEV_COLOR: Record<string, string> = { critical: 'var(--app-bad)', high: '#FF6B35', medium: 'var(--app-warn)', low: 'var(--app-text-2)' };

export function DependencyScanSection({ projectId }: { projectId: string }) {
  const [depScanning, setDepScanning] = useState(false);
  const [depReport, setDepReport] = useState<DepReport | null>(null);
  const [depError, setDepError] = useState<string | null>(null);

  const [updated, setUpdated] = useState<string | null>(null);

  const applyFixes = (fixes: PackageFix[]) => {
    const store = useEditorStore.getState();
    const file = store.files['package.json'];
    const content = file && applyPackageFixes(file.content ?? '', fixes);
    if (!file || !content) { setUpdated('Nothing to change in package.json.'); return; }
    store.pushCheckpoint('Before updating packages');
    store.setFiles({ ...store.files, 'package.json': { ...file, content } });
    setUpdated('package.json updated. Scan again to confirm, then check your app. You can undo this from History.');
  };

  const scanDeps = async () => {
    if (!projectId) { setDepError('Open a saved project first.'); return; }
    setDepScanning(true); setDepError(null); setUpdated(null);
    try {
      const res = await fetch('/api/security/dependency-scan', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId }),
      });
      const json = await res.json();
      if (!res.ok) setDepError(json.error || 'Dependency scan failed');
      else setDepReport(json);
    } catch (e) { setDepError(String(e)); }
    setDepScanning(false);
  };

  return (
    <div style={{ borderTop: '1px solid var(--ide-border)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ide-text)', marginBottom: 4 }}>📦 Dependency vulnerabilities</div>
        <div style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 }}>Checks every package in package.json against OSV.dev's public advisory database — real CVEs, not a guess.</div>
      </div>

      <button onClick={scanDeps} disabled={depScanning}
        style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--bg-surface, var(--app-surface))', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: depScanning ? 'default' : 'pointer', opacity: depScanning ? 0.7 : 1 }}>
        {depScanning ? '⟳ Scanning packages…' : '📦 Scan dependencies'}
      </button>

      {depError && (
        <div style={{ fontSize: 12, color: 'var(--app-bad)', background: 'rgba(240,82,75,0.08)', border: '1px solid rgba(240,82,75,0.25)', borderRadius: 8, padding: '10px 12px' }}>{depError}</div>
      )}

      {depReport && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', background: 'var(--bg-surface, var(--app-surface))', borderRadius: 10, border: '1px solid var(--ide-border)' }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: depReport.vulnerabilityCount === 0 ? 'var(--app-ok)' : 'var(--app-bad)', letterSpacing: '-0.03em' }}>{depReport.vulnerabilityCount}</div>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ide-text)' }}>
                {depReport.vulnerabilityCount === 0 ? 'No known vulnerabilities' : `known ${depReport.vulnerabilityCount === 1 ? 'vulnerability' : 'vulnerabilities'}`}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ide-text3)', marginTop: 2 }}>
                {depReport.packagesScanned} package{depReport.packagesScanned === 1 ? '' : 's'} scanned
                {depReport.packagesSkipped > 0 ? ` · ${depReport.packagesSkipped} skipped (unresolvable version range)` : ''}
              </div>
            </div>
          </div>

          {!!depReport.fixes?.length && (
            <div style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.6 }}>
              {depReport.fixes.map(f => <div key={f.package}>{f.package} {f.from} to {f.to}: clears {f.cleared}{f.left > 0 ? `, ${f.left} need a bigger upgrade` : ''}</div>)}
              <button onClick={() => applyFixes(depReport.fixes!)} disabled={!!updated}
                style={{ marginTop: 8, padding: '8px 14px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--bg-surface, var(--app-surface))', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: updated ? 'default' : 'pointer' }}>
                Update these versions
              </button>
              {updated && <div>{updated}</div>}
            </div>
          )}

          {depReport.licences && (
            <div style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.6 }}>
              <div style={{ fontWeight: 600, color: 'var(--ide-text)' }}>Package licences</div>
              {depReport.licences.findings.length === 0
                ? `No restrictive licence found in ${depReport.licences.checked} listed package${depReport.licences.checked === 1 ? '' : 's'}.`
                : depReport.licences.findings.map(f => (
                  <div key={f.package}>{f.package}@{f.version}: {f.licence} {f.reason === 'restricted' ? '(may limit how you can sell or share your app)' : '(read its terms before relying on it)'}</div>
                ))}
              {depReport.licences.notChecked > 0 && <div>{depReport.licences.notChecked} could not be checked.</div>}
              <div>Covers the packages your app lists, not what they depend on. This is not legal advice.</div>
            </div>
          )}

          {depReport.findings.map((f, i) => (
            <div key={i} style={{ padding: '11px 13px', borderRadius: 8, border: `1px solid ${DEP_SEV_COLOR[f.severity]}40`, background: `${DEP_SEV_COLOR[f.severity]}0c` }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: DEP_SEV_COLOR[f.severity], textTransform: 'uppercase', letterSpacing: '0.06em' }}>{f.severity}</span>
                <a href={f.url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--app-accent)', textDecoration: 'none' }}>{f.id} ↗</a>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ide-text)', marginBottom: 4, fontWeight: 500 }}>{f.package}@{f.version}</div>
              <div style={{ fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 }}>{f.summary}</div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
