import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { buildExpoProject, expoRunGuide, importedPackages } from './expo-project'
import { scanForExposedSecrets } from './security-scan'

const source = {
  'App.tsx': `import React from 'react'
import { View } from 'react-native'
import { NavigationContainer } from '@react-navigation/native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { Ionicons } from '@expo/vector-icons'
import Home from './screens/HomeScreen'
export default function App() { return <View /> }
`,
  'screens/HomeScreen.tsx': `import {
  useSafeAreaInsets,
} from 'react-native-safe-area-context'
import Animated from 'react-native-reanimated'
import type { Row } from '../lib/db'
export default function Home() { return null }
`,
  'lib/db.ts': `import AsyncStorage from '@react-native-async-storage/async-storage'
// import Fake from 'commented-out-package'
/*
import Other from 'also-commented'
*/
export type Row = { id: string }
const sql = "select * from 'not-a-package'"
`,
}

const json = (r: ReturnType<typeof buildExpoProject>, p: string) => JSON.parse(r.files[p].content)

describe('buildExpoProject', () => {
  const built = buildExpoProject(source, { name: 'Gym Log', sdk: '54' })
  const pkg = json(built, 'package.json')

  it('adds what a source-only project lacks to start in Expo', () => {
    for (const p of ['package.json', 'app.json', 'index.js', 'tsconfig.json', '.gitignore']) expect(built.files[p], p).toBeTruthy()
    expect(pkg.main).toBe('index.js')
    expect(built.files['index.js'].content).toContain("import App from './App'")
    expect(built.files['index.js'].content).toContain('registerRootComponent(App)')
    expect(pkg.scripts.start).toBe('expo start')
    expect(json(built, 'app.json').expo).toMatchObject({ name: 'Gym Log', slug: 'gym-log', version: '1.0.0' })
  })

  it('keeps the app source unchanged and adds no web (Vite) files', () => {
    for (const [p, c] of Object.entries(source)) expect(built.files[p].content).toBe(c)
    for (const p of Object.keys(built.files)) expect(p).not.toMatch(/vite|index\.html|tailwind|^src\//)
  })

  it('pins SDK 54 versions for what the code imports, plus the peers it does not import', () => {
    expect(pkg.dependencies).toMatchObject({
      expo: '~54.0.0', react: '19.1.0', 'react-native': '0.81.5',
      '@react-navigation/native': '^7.0.0', '@react-navigation/bottom-tabs': '^7.0.0',
      '@expo/vector-icons': '^15.0.3', 'expo-font': '~14.0.12',
      'react-native-reanimated': '~4.1.1', 'react-native-worklets': '0.5.1',
      'react-native-screens': '~4.16.0', 'react-native-safe-area-context': '~5.6.0',
      '@react-native-async-storage/async-storage': '2.2.0',
    })
    expect(built.unpinned).toEqual([])
  })

  it('ignores imports that are only in comments or strings, and the project own files', () => {
    const found = importedPackages(source)
    expect(found).not.toContain('commented-out-package')
    expect(found).not.toContain('also-commented')
    expect(found).not.toContain('not-a-package')
    expect(found.filter(n => n.startsWith('.'))).toEqual([])
  })

  it('lists a library it has no version for as * and reports it', () => {
    const r = buildExpoProject({ 'App.tsx': "import x from 'some-rare-lib/sub'\nexport default x" }, { sdk: '54' })
    expect(r.unpinned).toEqual(['some-rare-lib'])
    expect(json(r, 'package.json').dependencies['some-rare-lib']).toBe('*')
    expect(expoRunGuide('X', r.unpinned)).toContain('some-rare-lib')
  })

  it('drops app.json image references to files that do not exist, and keeps those that do', () => {
    const app = { expo: { name: 'N', icon: './assets/icon.png', splash: { image: './assets/splash.png', backgroundColor: '#000' }, android: { adaptiveIcon: { foregroundImage: './assets/a.png' } } } }
    const r = buildExpoProject({ ...source, 'app.json': JSON.stringify(app), 'assets/a.png': 'x' }, { sdk: '54' })
    const expo = json(r, 'app.json').expo
    expect(expo.icon).toBeUndefined()
    expect(expo.splash).toEqual({ backgroundColor: '#000' })
    expect(expo.android.adaptiveIcon.foregroundImage).toBe('./assets/a.png')
  })

  it('keeps a real Expo package.json and only fills gaps', () => {
    const given = { name: 'mine', main: 'index.js', dependencies: { expo: '~53.0.0', 'react-native-svg': '15.0.0' }, scripts: { lint: 'eslint .' } }
    const r = buildExpoProject({ ...source, 'index.js': "import { registerRootComponent } from 'expo'\nregisterRootComponent(() => null)\n", 'package.json': JSON.stringify(given) }, { sdk: '54' })
    const p = json(r, 'package.json')
    expect(p.dependencies.expo).toBe('~53.0.0')
    expect(p.dependencies['react-native-svg']).toBe('15.0.0')
    expect(p.scripts).toMatchObject({ lint: 'eslint .', start: 'expo start' })
    expect(r.files['index.js'].content).toContain('registerRootComponent(() => null)')
  })

  it('replaces a web package.json that Expo could not start', () => {
    const web = { name: 'w', type: 'module', scripts: { dev: 'vite' }, dependencies: { 'react-dom': '^18', react: '^18', zustand: '^4.0.0' } }
    const p = json(buildExpoProject({ ...source, 'package.json': JSON.stringify(web) }, { name: 'App', sdk: '54' }), 'package.json')
    expect(p.type).toBeUndefined()
    expect(p.scripts.dev).toBeUndefined()
    expect(p.dependencies['react-dom']).toBeUndefined()
    expect(p.dependencies.react).toBe('19.1.0')
    expect(p.dependencies.zustand).toBe('^4.0.0')
  })

  it('finds an entry under src/ and drops unsafe paths', () => {
    const r = buildExpoProject({ 'src/App.tsx': 'export default () => null', '../evil.ts': 'x', 'a//b.ts': 'x' }, { sdk: '54' })
    expect(r.files['index.js'].content).toContain("from './src/App'")
    expect(Object.keys(r.files).some(p => p.includes('evil') || p.includes('//'))).toBe(false)
  })

  it('gives the same result when run on its own output, and adds no secrets', () => {
    const again = buildExpoProject(built.files, { name: 'Gym Log', sdk: '54' })
    expect(again.files).toEqual(built.files)
    expect(scanForExposedSecrets(built.files).ok).toBe(true)
  })
})

describe('a mobile project leaves the editor as an Expo project', () => {
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')

  it('zip export, editor push and MCP push all use the builder, only for mobile', () => {
    expect(read('src/app/api/export/route.ts')).toContain("project.project_type === 'mobile' ? buildExpoProject(")
    expect(read('src/app/api/github/route.ts')).toContain("project.project_type === 'mobile'")
    expect(read('src/app/api/github/push/route.ts')).toContain("projectType === 'mobile' ? buildExpoProject(")
    expect(read('src/app/api/mcp/route.ts')).toContain('projectType: project.project_type')
  })

  it('the mobile editor has GitHub and saves a chosen repository', () => {
    expect(read('src/components/editor/MobileRightPanel.tsx')).toContain('<GitHubPanel')
    expect(read('src/components/github/GitHubPanel.tsx')).toContain("action: 'link_repo'")
    expect(read('src/app/api/github/route.ts')).toContain("action === 'link_repo'")
    expect(read('src/app/project/[id]/page.tsx')).toContain('github_repo: project.github_repo')
  })
})

describe('web top-bar GitHub button', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'src/components/editor/TopBar.tsx'), 'utf8')

  it('matches the message the route sends when no repository is linked, and opens the GitHub tab', () => {
    const route = fs.readFileSync(path.join(process.cwd(), 'src/app/api/github/route.ts'), 'utf8')
    expect(route).toContain("error: 'No GitHub repo connected'")
    expect(src).toContain("data.error === 'No GitHub repo connected'")
    expect(src).toContain("'wyber-open-panel-tab', { detail: 'github' }")
  })

  it('shows other failures instead of swallowing them', () => {
    const handler = src.slice(src.indexOf('const handleGitHubPush'), src.indexOf('const handleCustomDomain'))
    expect(handler).not.toContain('catch {}')
    expect(handler.match(/alert\(t\('githubPushFailedPrefix'\)/g)).toHaveLength(2)
  })
})
