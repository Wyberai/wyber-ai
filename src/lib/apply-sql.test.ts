import { describe, it, expect } from 'vitest'
import { applySql } from './apply-sql'

describe('applySql', () => {
  it('runs a clean script once', async () => {
    const seen: string[] = []
    expect(await applySql(async q => { seen.push(q) }, 'create table a (id int);')).toEqual({ applied: true })
    expect(seen).toHaveLength(1)
  })
  it('runs the later statements when an earlier one is already there', async () => {
    const done: string[] = []
    const run = async (q: string) => {
      if (q.includes(';') && q.trim().split(';').filter(Boolean).length > 1) throw new Error('relation "a" already exists')
      if (q.startsWith('create table a')) throw new Error('relation "a" already exists')
      done.push(q)
    }
    const r = await applySql(run, 'create table a (id int); alter table b add column c int; create table d (id int);')
    expect(r).toEqual({ applied: true, note: 'already-exists' })
    expect(done).toEqual(['alter table b add column c int', 'create table d (id int)'])
  })
  it('reports a real error instead of saying it worked', async () => {
    const run = async (q: string) => { if (q.includes('b')) throw new Error('relation "b" does not exist'); if (q.includes('a (')) throw new Error('relation "a" already exists') }
    const r = await applySql(run, 'create table a (id int); alter table b add column c int;')
    expect(r.applied).toBe(false)
  })
  it('does not retry on a plain failure', async () => {
    let calls = 0
    const r = await applySql(async () => { calls++; throw new Error('syntax error') }, 'selec 1')
    expect(r.applied).toBe(false); expect(calls).toBe(1)
  })
})
