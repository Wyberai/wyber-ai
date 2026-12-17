import { describe, it, expect } from 'vitest'
import { mergeSchemaFile } from './schema-file'

const A = 'create table if not exists items (id int);\nalter table items enable row level security;'
const B = 'alter table items add column if not exists done boolean default false;'

describe('the schema kept in the project', () => {
  it('starts the file with a short header and the first schema', () => {
    const f = mergeSchemaFile(undefined, A, '2026-12-07')!
    expect(f.startsWith('-- Database schema for this app')).toBe(true)
    expect(f).toContain('create table if not exists items')
  })
  it('appends a later change under a dated comment and keeps the first', () => {
    const f1 = mergeSchemaFile(undefined, A, '2026-12-07')!
    const f2 = mergeSchemaFile(f1, B, '2026-12-08')!
    expect(f2).toContain('-- Added 2026-12-08')
    expect(f2.indexOf('create table')).toBeLessThan(f2.indexOf('add column'))
  })
  it('adds nothing when the same SQL is already there (even with different spacing), or when empty', () => {
    const f1 = mergeSchemaFile(undefined, A, '2026-12-07')!
    expect(mergeSchemaFile(f1, A.replace(/\n/g, '\n  '), '2026-12-09')).toBeNull()
    expect(mergeSchemaFile(f1, '  ```sql\n```  ', '2026-12-09')).toBeNull()
  })
  it('drops markdown fences that leaked into the SQL', () => {
    expect(mergeSchemaFile(undefined, '```sql\n' + A + '\n```', 'd')).not.toContain('```')
  })
  it('refuses to grow without limit', () => {
    expect(mergeSchemaFile('x'.repeat(79_990), A, 'd')).toBeNull()
  })
})
