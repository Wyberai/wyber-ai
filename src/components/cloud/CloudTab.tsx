'use client'

import React, { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Database, Lock, FileText, TrendingUp, Plus, Trash2, Eye, EyeOff } from 'lucide-react'
import { wyberCloudCreationPaused, WYBERCLOUD_PAUSED_MESSAGE } from '@/lib/wybercloud-pause'

function WyberCloudMark({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
      <path
        d="M7.5 18.5a4.5 4.5 0 0 1-.9-8.91 5.5 5.5 0 0 1 10.63-2.02A4.5 4.5 0 0 1 16.5 18.5h-9Z"
        fill="url(#wyberCloudGrad)"
      />
      <path d="M9 13.2c0-.66.54-1.2 1.2-1.2h3.6c.66 0 1.2.54 1.2 1.2v2.6c0 .66-.54 1.2-1.2 1.2h-3.6A1.2 1.2 0 0 1 9 15.8v-2.6Z" fill="#0b1220" fillOpacity="0.35" />
      <ellipse cx="12" cy="13.2" rx="3" ry="1" fill="#0b1220" fillOpacity="0.35" />
      <defs>
        <linearGradient id="wyberCloudGrad" x1="2" y1="4" x2="20" y2="19" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--app-accent)" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
      </defs>
    </svg>
  )
}

interface CloudDatabase {
  id: string
  db_name: string
  status: 'provisioning' | 'ready' | 'failed'
  created_at: string
}

type TabType = 'overview' | 'databases' | 'query' | 'secrets' | 'logs' | 'usage'

export function CloudTab({ projectId }: { projectId: string }) {
  const [activeTab, setActiveTab] = useState<TabType>('overview')
  const [databases, setDatabases] = useState<CloudDatabase[]>([])
  const [usage, setUsage] = useState<any>(null)
  const [logs, setLogs] = useState<any[]>([])
  const [secrets, setSecrets] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedDatabase, setSelectedDatabase] = useState<CloudDatabase | null>(null)
  const [showProvisionModal, setShowProvisionModal] = useState(false)
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    fetchDatabases()
    fetchUsage()
    fetchLogs()
    fetchSecrets()
    // Navigating away mid-provisioning (e.g. back to the dashboard) must not
    // leave pollProvisioning's interval running forever against a stale
    // closure — it would keep hitting the status endpoint indefinitely.
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current)
    }
  }, [projectId])

  const fetchDatabases = async () => {
    try {
      setLoading(true)
      const res = await fetch(`/api/cloud/databases?projectId=${projectId}`)
      if (!res.ok) throw new Error('Failed to fetch databases')
      const data = await res.json()
      setDatabases(data.databases || [])
      if (data.databases?.length > 0) setSelectedDatabase(data.databases[0])
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }

  const fetchUsage = async () => {
    try {
      const res = await fetch(`/api/cloud/usage?projectId=${projectId}`)
      if (res.ok) setUsage(await res.json())
    } catch (err) {
      console.error('Failed to fetch usage:', err)
    }
  }

  const fetchLogs = async () => {
    try {
      const res = await fetch(`/api/cloud/logs?projectId=${projectId}`)
      if (res.ok) {
        const data = await res.json()
        setLogs(Array.isArray(data) ? data : (data.logs || []))
      }
    } catch (err) {
      console.error('Failed to fetch logs:', err)
    }
  }

  const fetchSecrets = async () => {
    try {
      const res = await fetch(`/api/cloud/secrets?projectId=${projectId}`)
      if (res.ok) {
        const data = await res.json()
        setSecrets(Array.isArray(data) ? data : (data.secrets || []))
      }
    } catch (err) {
      console.error('Failed to fetch secrets:', err)
    }
  }

  const [provisioning, setProvisioning] = useState(false)

  const provisionDatabase = async (dbName: string, dbPassword: string) => {
    if (provisioning) return
    try {
      setProvisioning(true)
      setLoading(true)
      setError(null)
      const res = await fetch('/api/cloud/create-database', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, dbName, dbPassword }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || data.details || 'Provisioning failed')
      setShowProvisionModal(false)
      await fetchDatabases()
      if (data.cloudDatabaseId) pollProvisioning(data.cloudDatabaseId)
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
      setProvisioning(false)
    }
  }

  // Cloud SQL instance creation takes 5-10 minutes — poll instead of blocking.
  const pollProvisioning = (cloudDatabaseId: string) => {
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current)
    pollIntervalRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/cloud/create-database/status?cloudDatabaseId=${cloudDatabaseId}`)
        const data = await res.json()
        if (data.status === 'ready' || data.status === 'failed') {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current)
          pollIntervalRef.current = null
          if (data.status === 'failed') setError(`Provisioning failed: ${data.error}`)
          await fetchDatabases()
        }
      } catch (err) {
        console.error('Failed to poll provisioning status:', err)
      }
    }, 10000)
  }

  // New ones are switched off, so someone with none is shown nothing here: the login above is the way to keep data.
  if (wyberCloudCreationPaused() && databases.length === 0 && !error) return null

  return (
    <div className="wy-journey w-full h-full flex flex-col bg-[color:var(--app-surface)] text-[color:var(--app-text)] overflow-hidden">
      {/* Header */}
      <div className="border-b border-[color:var(--app-line-2)] bg-[color:var(--app-bg)] px-6 py-4 flex-shrink-0">
        <div className="flex items-center gap-2 mb-2">
          <WyberCloudMark className="w-5 h-5" />
          <h2 className="text-xl font-bold tracking-tight">WyberCloud</h2>
          {!wyberCloudCreationPaused() && <span className="ml-1 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded-full bg-blue-500/15 text-[color:var(--app-accent)] border border-blue-500/30">Free · 2 years</span>}
        </div>
        <p className="text-xs text-[color:var(--app-text-2)]">{wyberCloudCreationPaused() ? 'Managed Postgres — query & monitor' : 'Managed Postgres, on us — provision, query & monitor'}</p>
      </div>

      {error && (
        <div className="mx-4 mt-3 p-3 bg-red-500/10 border border-red-700 rounded text-sm text-[color:var(--app-bad)]">
          {error}
          <button onClick={() => setError(null)} className="ml-2 text-[color:var(--app-bad)] underline text-xs">Dismiss</button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[color:var(--app-line-2)] bg-[color:var(--app-bg)] px-4 py-2.5 flex-shrink-0">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'databases', label: 'Databases' },
          { id: 'query', label: 'Query' },
          { id: 'secrets', label: 'Secrets' },
          { id: 'logs', label: 'Logs' },
          { id: 'usage', label: 'Usage' },
        ].map(tab => (
          <button
            key={tab.id} type="button" aria-pressed={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id as TabType)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition border ${
              activeTab === tab.id
                ? 'bg-blue-600 border-blue-500 text-white shadow-sm shadow-blue-900/50'
                : 'bg-[color:var(--app-surface)] border-[color:var(--app-line-2)] text-[color:var(--app-text-2)] hover:border-[color:var(--app-line-2)] hover:text-[color:var(--app-text)] hover:bg-[color:var(--app-raised)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto">
        {loading && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <div className="w-10 h-10 border-3 border-[color:var(--app-line-2)] border-t-blue-400 rounded-full animate-spin mx-auto mb-3"></div>
              <p className="text-[color:var(--app-text-2)] text-sm">Loading...</p>
            </div>
          </div>
        )}

        {!loading && activeTab === 'overview' && <OverviewTab databases={databases} usage={usage} onProvision={() => setShowProvisionModal(true)} />}
        {!loading && activeTab === 'databases' && <DatabasesTab databases={databases} selectedDatabase={selectedDatabase} onSelect={setSelectedDatabase} onProvision={() => setShowProvisionModal(true)} projectId={projectId} />}
        {!loading && activeTab === 'query' && selectedDatabase && <QueryBuilderTab projectId={projectId} />}
        {!loading && activeTab === 'query' && !selectedDatabase && <EmptyState title="No Database" description="Provision a database to execute queries" />}
        {!loading && activeTab === 'secrets' && <SecretsTab projectId={projectId} secrets={secrets} onRefresh={fetchSecrets} />}
        {!loading && activeTab === 'logs' && <LogsTab logs={logs} />}
        {!loading && activeTab === 'usage' && <UsageTab usage={usage} />}
      </div>

      {showProvisionModal && !wyberCloudCreationPaused() && (
        <ProvisionModal
          onCancel={() => setShowProvisionModal(false)}
          onCreate={provisionDatabase}
          submitting={provisioning}
        />
      )}
    </div>
  )
}

function ProvisionModal({ onCancel, onCreate, submitting }: { onCancel: () => void; onCreate: (dbName: string, password: string) => void; submitting: boolean }) {
  const [dbName, setDbName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [acknowledged, setAcknowledged] = useState(false)
  const [touched, setTouched] = useState(false)

  const nameValid = /^[a-zA-Z][a-zA-Z0-9_]{0,62}$/.test(dbName)
  const passwordValid = password.length >= 8
  const passwordsMatch = password === confirmPassword
  const canSubmit = nameValid && passwordValid && passwordsMatch && acknowledged

  // Portal to body: an ancestor panel applies a CSS transform for its
  // slide-in animation, which creates a containing block for descendants —
  // a plain `fixed` modal here gets trapped inside that panel's bounds
  // instead of covering the viewport.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[color:color-mix(in_srgb,var(--app-bg)_70%,transparent)] px-4">
      <div className="w-full max-w-md bg-[color:var(--app-surface)] border border-[color:var(--app-line-2)] rounded-lg p-6 space-y-4">
        <div>
          <h3 className="text-lg font-semibold">Name your database</h3>
          <p className="text-xs text-[color:var(--app-text-2)] mt-1">This is your own database — pick a name and password only you know. We store the password encrypted so tools in this editor (Query, table browser) keep working, but nobody else can read it.</p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[color:var(--app-text-2)] mb-1">Database name</label>
          <input
            autoFocus
            value={dbName}
            onChange={e => setDbName(e.target.value)}
            onBlur={() => setTouched(true)}
            placeholder="e.g. my_shop_db"
            className="w-full px-3 py-2 bg-[color:var(--app-bg)] border border-[color:var(--app-line-2)] rounded text-sm outline-none focus:border-blue-500"
          />
          {touched && !nameValid && (
            <p className="text-xs text-[color:var(--app-bad)] mt-1">Start with a letter; letters, numbers, and underscores only.</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-[color:var(--app-text-2)] mb-1">Database password</label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full px-3 py-2 pr-9 bg-[color:var(--app-bg)] border border-[color:var(--app-line-2)] rounded text-sm outline-none focus:border-blue-500"
            />
            <button type="button" onClick={() => setShowPassword(s => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-[color:var(--app-text-2)] hover:text-[color:var(--app-text)]">
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[color:var(--app-text-2)] mb-1">Confirm password</label>
          <input
            type={showPassword ? 'text' : 'password'}
            value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)}
            placeholder="Re-enter the password"
            className="w-full px-3 py-2 bg-[color:var(--app-bg)] border border-[color:var(--app-line-2)] rounded text-sm outline-none focus:border-blue-500"
          />
          {confirmPassword.length > 0 && !passwordsMatch && (
            <p className="text-xs text-[color:var(--app-bad)] mt-1">Passwords don't match.</p>
          )}
        </div>

        <label className="flex items-start gap-2 text-xs text-[color:var(--app-text-2)]">
          <input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} className="mt-0.5" />
          <span>I've saved this password somewhere safe — I'll need it to connect directly (e.g. from psql or another client).</span>
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onCancel} className="px-4 py-2 text-sm rounded border border-[color:var(--app-line-2)] text-[color:var(--app-text-2)] hover:bg-[color:var(--app-raised)]">Cancel</button>
          <button
            disabled={!canSubmit || submitting}
            onClick={() => onCreate(dbName, password)}
            className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? 'Provisioning…' : 'Provision Database'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

// The button opens the editor's own-Supabase tab (the 'cloud' tab).
function PausedNotice() {
  return (
    <div className="px-4">
      <p className="text-[color:var(--app-text-2)] text-sm mb-3">{WYBERCLOUD_PAUSED_MESSAGE}</p>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'cloud' }))}
        className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
      >
        Connect Supabase
      </button>
    </div>
  )
}

function OverviewTab({ databases, usage, onProvision }: any) {
  return (
    <div className="p-6 space-y-6">
      {databases.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <MetricCard label="Databases" value={databases.length} />
          <MetricCard label="Storage" value={`${(usage?.summary?.peakStorageGB || 0).toFixed(2)} GB`} />
          <MetricCard label="Est. Cost" value={`$${(usage?.summary?.estimatedCost || 0).toFixed(2)}`} />
          <MetricCard label="Peak Conn." value={usage?.summary?.peakConnections || 0} />
        </div>
      )}

      {databases.length === 0 ? (
        <div className="text-center py-12 bg-[color:var(--app-bg)] rounded border border-[color:var(--app-line-2)]">
          <WyberCloudMark className="w-12 h-12 mx-auto mb-3 opacity-60" />
          <h3 className="text-lg font-semibold mb-2">No Databases</h3>
          {wyberCloudCreationPaused() ? <PausedNotice /> : (<>
          <p className="text-[color:var(--app-text-2)] text-sm mb-4">Provision your first database</p>
          <button
            onClick={onProvision}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
          >
            <Plus className="w-4 h-4" />
            Provision Database
          </button>
          </>)}
        </div>
      ) : (
        <div>
          <h3 className="text-lg font-semibold mb-3">Your Databases</h3>
          <div className="space-y-2">
            {databases.map((db: any) => (
              <div key={db.id} className="p-3 bg-[color:var(--app-bg)] border border-[color:var(--app-line-2)] rounded text-sm">
                <div className="flex justify-between items-center">
                  <div>
                    <p className="font-semibold">{db.db_name}</p>
                    <p className="text-[color:var(--app-text-3)] text-xs">{new Date(db.created_at).toLocaleDateString()}</p>
                  </div>
                  <span className={`px-2 py-1 rounded text-xs font-semibold ${
                    db.status === 'ready' ? 'bg-green-500/10 text-[color:var(--app-ok)]' : 'bg-yellow-500/10 text-[color:var(--app-warn)]'
                  }`}>
                    {db.status}
                  </span>
                </div>
                {/* A bare "provisioning" badge with no timeframe reads as stuck
                    after a minute or two — real Cloud SQL provisioning takes
                    5-10 minutes (see the comment in api/cloud/create-database),
                    and without this, an impatient user is liable to delete a
                    database that's actually working normally. */}
                {db.status === 'provisioning' && (
                  <p className="text-[color:var(--app-text-3)] text-xs mt-2">
                    Usually takes 5–10 minutes — safe to leave this panel and come back.
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function DatabasesTab({ databases, selectedDatabase, onSelect, onProvision, projectId }: any) {
  const [tables, setTables] = useState<any[]>([])

  useEffect(() => {
    if (selectedDatabase) {
      fetch(`/api/cloud/database/tables?projectId=${projectId}`)
        .then(r => r.json())
        .then(data => setTables(data.tables || []))
        .catch(err => console.error('Failed to fetch tables:', err))
    }
  }, [selectedDatabase, projectId])

  return (
    <div className="p-6 space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-semibold">Databases</h3>
        {!wyberCloudCreationPaused() && (
        <button
          onClick={onProvision}
          className="inline-flex items-center gap-2 px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
        >
          <Plus className="w-4 h-4" />
          Provision
        </button>
        )}
      </div>
      {wyberCloudCreationPaused() && databases.length === 0 && <PausedNotice />}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {databases.map((db: any) => (
          <div
            key={db.id}
            onClick={() => onSelect(db)}
            className={`p-4 border rounded cursor-pointer transition ${
              selectedDatabase?.id === db.id
                ? 'border-blue-500 bg-blue-900 bg-opacity-20'
                : 'border-[color:var(--app-line-2)] bg-[color:var(--app-bg)] hover:border-[color:var(--app-line-2)]'
            }`}
          >
            <h4 className="font-semibold">{db.db_name}</h4>
            <span className="inline-block mt-2 px-2 py-1 text-xs rounded bg-green-500/10 text-[color:var(--app-ok)]">{db.status}</span>
          </div>
        ))}
      </div>

      {selectedDatabase && (
        <div>
          <h4 className="font-semibold mb-2">Tables</h4>
          {tables.length > 0 ? (
            <div className="space-y-1">
              {tables.map(table => (
                <div key={table.name} className="p-2 bg-[color:var(--app-bg)] border border-[color:var(--app-line-2)] rounded text-sm flex justify-between">
                  <span>{table.name}</span>
                  <span className="text-[color:var(--app-text-3)]">{table.rowCount || 0} rows</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[color:var(--app-text-2)] text-sm">No tables</p>
          )}
        </div>
      )}
    </div>
  )
}

function QueryBuilderTab({ projectId }: any) {
  const [query, setQuery] = useState('SELECT 1')
  const [results, setResults] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [executionTime, setExecutionTime] = useState(0)

  const executeQuery = async () => {
    try {
      setLoading(true)
      setError(null)
      const start = Date.now()
      const res = await fetch(`/api/cloud/database/query?projectId=${projectId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, query }),
      })
      const data = await res.json()
      setExecutionTime(Date.now() - start)
      if (!res.ok) throw new Error(data.message || 'Query failed')
      setResults(data)
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-6 space-y-4">
      <div>
        <label className="block text-sm font-medium mb-2">SQL Query</label>
        <textarea
          value={query}
          onChange={e => setQuery(e.target.value)}
          className="w-full h-24 p-3 font-mono text-sm bg-[color:var(--app-bg)] border border-[color:var(--app-line-2)] rounded text-[color:var(--app-text)]"
          placeholder="SELECT * FROM users LIMIT 10"
        />
      </div>

      <button
        onClick={executeQuery}
        disabled={loading}
        className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 text-sm"
      >
        {loading ? 'Executing...' : 'Execute'}
      </button>

      {executionTime > 0 && <p className="text-xs text-[color:var(--app-text-3)]">Time: {executionTime}ms</p>}
      {error && <div className="p-3 bg-red-500/10 border border-red-700 rounded text-[color:var(--app-bad)] text-sm">{error}</div>}

      {results && (
        <div>
          <h4 className="font-semibold mb-2">Results ({results.rowCount} rows)</h4>
          {results.rows?.length > 0 ? (
            <div className="overflow-x-auto text-sm">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-[color:var(--app-bg)] border-b border-[color:var(--app-line-2)]">
                    {Object.keys(results.rows[0]).map(key => (
                      <th key={key} className="p-2 text-left font-semibold text-[color:var(--app-text-2)] text-xs">{key}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {results.rows.map((row: any, i: number) => (
                    <tr key={i} className="border-b border-[color:var(--app-line-2)] hover:bg-[color:var(--app-bg)]">
                      {Object.values(row).map((val: any, j: number) => (
                        <td key={j} className="p-2 text-[color:var(--app-text-2)] text-xs">{String(val)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[color:var(--app-text-2)] text-sm">No results</p>
          )}
        </div>
      )}
    </div>
  )
}

function SecretsTab({ projectId, secrets, onRefresh }: any) {
  const [newKey, setNewKey] = useState('')
  const [newValue, setNewValue] = useState('')
  const [loading, setLoading] = useState(false)

  const addSecret = async () => {
    if (!newKey || !newValue) return
    try {
      setLoading(true)
      const res = await fetch('/api/cloud/secrets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, key: newKey, value: newValue }),
      })
      if (!res.ok) throw new Error('Failed')
      setNewKey('')
      setNewValue('')
      onRefresh()
    } catch (err) {
      alert('Error: ' + String(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-6 space-y-4">
      <div className="bg-[color:var(--app-bg)] border border-[color:var(--app-line-2)] rounded p-4">
        <h4 className="font-semibold mb-3">Add Secret</h4>
        <div className="space-y-2">
          <input
            type="text"
            value={newKey}
            onChange={e => setNewKey(e.target.value)}
            placeholder="Key"
            className="w-full px-3 py-2 bg-[color:var(--app-surface)] border border-[color:var(--app-line-2)] rounded text-[color:var(--app-text)] text-sm"
          />
          <input
            type="password"
            value={newValue}
            onChange={e => setNewValue(e.target.value)}
            placeholder="Value"
            className="w-full px-3 py-2 bg-[color:var(--app-surface)] border border-[color:var(--app-line-2)] rounded text-[color:var(--app-text)] text-sm"
          />
          <button
            onClick={addSecret}
            disabled={!newKey || !newValue || loading}
            className="w-full px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 text-sm"
          >
            {loading ? 'Adding...' : 'Add'}
          </button>
        </div>
      </div>

      <div>
        <h4 className="font-semibold mb-2">Secrets ({secrets.length})</h4>
        {secrets.length === 0 ? (
          <p className="text-[color:var(--app-text-2)] text-sm">No secrets</p>
        ) : (
          <div className="space-y-2">
            {secrets.map((secret: any) => (
              <div key={secret.id} className="p-3 bg-[color:var(--app-bg)] border border-[color:var(--app-line-2)] rounded flex items-center justify-between text-sm">
                <span className="font-medium">{secret.key}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function LogsTab({ logs }: any) {
  return (
    <div className="p-6">
      <h4 className="font-semibold mb-3">Query Logs</h4>
      {logs.length === 0 ? (
        <p className="text-[color:var(--app-text-2)] text-sm">No logs</p>
      ) : (
        <div className="space-y-2">
          {logs.map((log: any) => (
            <div key={log.id} className="p-3 bg-[color:var(--app-bg)] border border-[color:var(--app-line-2)] rounded text-sm">
              <code className="text-xs block font-mono text-[color:var(--app-text-3)] mb-1">{(log.query || '').substring(0, 80)}</code>
              <div className="flex gap-3 text-xs text-[color:var(--app-text-2)]">
                <span>{log.type}</span>
                <span>{log.status || 'success'}</span>
                <span>{log.duration_ms ?? log.execution_time_ms ?? 0}ms</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function UsageTab({ usage }: any) {
  if (!usage) return <div className="p-6 text-[color:var(--app-text-2)] text-sm">No usage data</div>

  return (
    <div className="p-6 space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <MetricCard label="Compute" value={`${(usage.summary?.totalComputeHours || 0).toFixed(2)}h`} />
        <MetricCard label="Storage" value={`${(usage.summary?.peakStorageGB || 0).toFixed(2)}GB`} />
        <MetricCard label="Conn." value={usage.summary?.peakConnections || 0} />
        <MetricCard label="Cost" value={`$${(usage.summary?.estimatedCost || 0).toFixed(2)}`} />
      </div>
    </div>
  )
}

function MetricCard({ label, value }: any) {
  return (
    <div className="p-3 bg-[color:var(--app-bg)] border border-[color:var(--app-line-2)] rounded">
      <p className="text-xs text-[color:var(--app-text-2)]">{label}</p>
      <p className="text-xl font-bold text-[color:var(--app-text)] mt-1">{value}</p>
    </div>
  )
}

function EmptyState({ title, description }: any) {
  return (
    <div className="flex flex-col items-center justify-center h-96">
      <WyberCloudMark className="w-12 h-12 mb-3 opacity-60" />
      <h3 className="font-semibold mb-1">{title}</h3>
      <p className="text-[color:var(--app-text-2)] text-sm">{description}</p>
    </div>
  )
}
