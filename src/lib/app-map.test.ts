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
    expect(map.tables[1].rules).toEqual(['signed-in people matched to their own id can read rows', 'anyone can add rows'])
  })
})

describe('how tables point at each other', () => {
  it('reads references from definitions and later changes', () => {
    const map = appMap({ 'supabase/schema.sql': 'create table customers (id uuid primary key);\ncreate table orders (id uuid, customer uuid references public.customers(id));\nalter table only orders add foreign key (id) references shops (id);' })
    expect(map.tables.find(t => t.table === 'orders')?.refs.sort()).toEqual(['customers', 'shops'])
    expect(map.tables.find(t => t.table === 'customers')?.refs).toEqual([])
  })
})
