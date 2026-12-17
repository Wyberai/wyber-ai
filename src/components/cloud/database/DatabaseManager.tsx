'use client'

import React, { useState, useEffect } from 'react'
import { Database, RefreshCw, Search, Plus, Download, Trash2, Edit2 } from 'lucide-react'
import { TableBrowser } from './TableBrowser'
import { QueryBuilder } from './QueryBuilder'
import { RecordEditor } from './RecordEditor'

interface CloudTable {
  name: string
  schema: string
  rowCount: number
}

type ViewMode = 'tables' | 'query' | 'editor'

export function DatabaseManager({ projectId }: { projectId: string }) {
  const [tables, setTables] = useState<CloudTable[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedTable, setSelectedTable] = useState<CloudTable | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('tables')
  const [searchTerm, setSearchTerm] = useState('')

  const fetchTables = async () => {
    try {
      setLoading(true)
      const res = await fetch(`/api/cloud/database/tables?projectId=${projectId}`)
      if (!res.ok) throw new Error('Failed to fetch tables')
      const data = await res.json()
      setTables(data)
    } catch (err) {
      console.error('Failed to fetch tables:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchTables()
  }, [projectId])

  const filteredTables = tables.filter(t =>
    t.name.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-xl font-bold text-[color:var(--app-text)] mb-2">Database Manager</h3>
          <p className="text-[color:var(--app-text-2)]">Browse tables, edit records, and execute queries</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchTables}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[color:var(--app-accent-soft)] hover:bg-[color:var(--app-raised)] text-[color:var(--app-text-2)] hover:text-[color:var(--app-text)] transition-all duration-200"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* View Mode Tabs */}
      <div className="flex items-center gap-2 border-b border-[color:var(--app-line-2)]">
        {(['tables', 'query', 'editor'] as const).map(mode => (
          <button
            key={mode}
            onClick={() => setViewMode(mode)}
            className={`px-4 py-3 font-medium text-sm transition-all duration-200 ${
              viewMode === mode
                ? 'text-[color:var(--app-accent)] border-b-2 border-cyan-500'
                : 'text-[color:var(--app-text-2)] hover:text-[color:var(--app-text-2)]'
            }`}
          >
            {mode === 'tables' && 'Tables'}
            {mode === 'query' && 'Query Builder'}
            {mode === 'editor' && 'Record Editor'}
          </button>
        ))}
      </div>

      {/* Content */}
      {viewMode === 'tables' && (
        <div className="space-y-4">
          {/* Search Bar */}
          <div className="relative">
            <Search className="absolute left-3 top-3 w-5 h-5 text-[color:var(--app-text-3)]" />
            <input
              type="text"
              placeholder="Search tables..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 rounded-lg bg-[color:var(--app-raised)] border border-[color:var(--app-line-2)] text-[color:var(--app-text)] placeholder-[color:var(--app-text-3)] focus:outline-none focus:border-cyan-500 transition-colors"
            />
          </div>

          {/* Tables Grid */}
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => (
                <div key={i} className="h-20 bg-[color:var(--app-accent-soft)] rounded-lg animate-pulse"></div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTables.length === 0 ? (
                <div className="text-center py-12">
                  <Database className="w-12 h-12 text-[color:var(--app-text-3)] mx-auto mb-4" />
                  <p className="text-[color:var(--app-text-2)]">No tables found</p>
                </div>
              ) : (
                filteredTables.map(table => (
                  <div
                    key={`${table.schema}.${table.name}`}
                    className="rounded-lg bg-[color:var(--app-raised)] border border-[color:var(--app-line-2)] p-4 hover:border-[color:var(--app-line-2)] transition-all duration-200 cursor-pointer group"
                    onClick={() => {
                      setSelectedTable(table)
                      setViewMode('tables')
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-blue-500/10 group-hover:bg-blue-500/20 transition-colors">
                          <Database className="w-5 h-5 text-[color:var(--app-accent)]" />
                        </div>
                        <div>
                          <h3 className="font-semibold text-[color:var(--app-text)]">{table.name}</h3>
                          <p className="text-xs text-[color:var(--app-text-2)]">{table.schema} schema • {table.rowCount} rows</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedTable(table)
                            setViewMode('query')
                          }}
                          className="p-2 rounded-lg bg-[color:var(--app-accent-soft)] hover:bg-[color:var(--app-raised)] text-[color:var(--app-text-2)] hover:text-[color:var(--app-text)] transition-colors"
                          title="Query"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedTable(table)
                            setViewMode('editor')
                          }}
                          className="p-2 rounded-lg bg-[color:var(--app-accent-soft)] hover:bg-[color:var(--app-raised)] text-[color:var(--app-text-2)] hover:text-[color:var(--app-text)] transition-colors"
                          title="Edit Records"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {viewMode === 'query' && (
        <QueryBuilder projectId={projectId} selectedTable={selectedTable} onBack={() => setViewMode('tables')} />
      )}

      {viewMode === 'editor' && selectedTable && (
        <TableBrowser projectId={projectId} table={selectedTable} onBack={() => setViewMode('tables')} />
      )}
    </div>
  )
}
