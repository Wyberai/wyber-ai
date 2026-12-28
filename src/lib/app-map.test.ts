import { describe, expect, it } from 'vitest'
import { appMap } from './app-map'

const files = {
  'src/App.tsx': '<Route path="/" element={<Home />} /><Route path="/orders" element={<Orders />} />',
  'backend/database.sql.txt': `create table public.orders (id uuid, total numeric(10,2));
    create table notes (id uuid);
    alter table public.orders enable row level security;
    create policy "own" on public.orders for select using (auth.uid() = user_id);
    create policy "add" on orders for insert with check (true);`,
}

describe('the app map', () => {
  it('lists screens, tables and who can do what', () => {
    const map = appMap(files)
    expect(map.screens).toEqual(['/', '/orders'])
    expect(map.tables.map(t => [t.table, t.locked])).toEqual([['notes', false], ['orders', true]])
    expect(map.tables[1].rules).toEqual(['signed-in people, matched to their own id can read rows', 'anyone can add rows'])
  })
})
