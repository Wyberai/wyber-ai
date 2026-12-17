// @vitest-environment node
// The phone version, put through the same bundler as the in-app phone preview.
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { loginKitFiles } from './install'
import { POST } from '@/app/api/rn-web-bundle/route'

describe('sign-in in a phone app', () => {
  it('bundles with the phone preview', async () => {
    const files = { 'App.tsx': "import { Text, View } from 'react-native'\nimport AsyncStorage from '@react-native-async-storage/async-storage'\nexport default function App() {\n  AsyncStorage.setItem('opened', '1')\n  return <View><Text>Orders</Text></View>\n}\n" }
    const r = loginKitFiles(files, { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_abcdefghijklmnop', name: 'Orders', projectType: 'mobile' })
    if (!r.ok) throw new Error(r.reason)
    const res = await POST(new NextRequest('http://internal.invalid/api/rn-web-bundle', { method: 'POST', body: JSON.stringify({ files: { ...files, ...r.written }, projectId: 'p' }) }))
    const built = await res.json() as { html?: string; error?: string }
    expect(built.error).toBeFalsy()
    expect(built.html).toContain('Create your account')
  }, 60_000)
})
