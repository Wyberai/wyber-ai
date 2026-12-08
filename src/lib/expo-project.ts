// Turns a stored mobile project into a project Expo can actually run.
//
// A generated mobile app is saved as source only (App.tsx, screens/, lib/, components/): usually no package.json, no entry
// file, no tsconfig. The in-editor preview does not need them, but anything that leaves the editor does, so the zip export
// and the GitHub push both pass the files through here. It only fills gaps: files the project already has win, except where
// they would stop Expo from starting (a web-style package.json, or app.json pointing at images that do not exist).
// Nothing here is saved back to the project.

import { activeMobileSdk, SDK_58_VERSIONS, type MobileSdk } from './mobile-sdk'
import { repairStringSeams } from './string-seam'

type FileVal = { content?: string; language?: string } | string
export type ProjectFiles = Record<string, { path: string; content: string; language: string }>

// What Expo SDK 54 expects, from expo@54.0.38/bundledNativeModules.json (read 29 Nov 2026). Deliberately separate from
// SDK_54_VERSIONS in mobile-sdk.ts: that table drives the Snack preview and is older than this for several packages.
const EXPORT_SDK_54: Record<string, string> = {
  '@expo/vector-icons': '^15.0.3', '@expo/metro-runtime': '~6.1.2',
  '@react-native-async-storage/async-storage': '2.2.0', '@react-native-community/datetimepicker': '8.4.4',
  '@react-native-community/netinfo': '11.4.1', '@react-native-community/slider': '5.0.1',
  '@react-native-masked-view/masked-view': '0.3.2', '@react-native-picker/picker': '2.11.1',
  '@react-native-segmented-control/segmented-control': '2.5.7', '@shopify/flash-list': '2.0.2',
  '@shopify/react-native-skia': '2.2.12', '@stripe/stripe-react-native': '0.50.3', '@sentry/react-native': '~7.2.0',
  'expo-apple-authentication': '~8.0.8', 'expo-application': '~7.0.8', 'expo-asset': '~12.0.14', 'expo-audio': '~1.1.1',
  'expo-auth-session': '~7.0.11', 'expo-av': '~16.0.8', 'expo-background-fetch': '~14.0.9', 'expo-background-task': '~1.0.10',
  'expo-battery': '~10.0.8', 'expo-blur': '~15.0.8', 'expo-brightness': '~14.0.8', 'expo-calendar': '~15.0.8',
  'expo-camera': '~17.0.10', 'expo-cellular': '~8.0.8', 'expo-checkbox': '~5.0.8', 'expo-clipboard': '~8.0.8',
  'expo-constants': '~18.0.14', 'expo-contacts': '~15.0.11', 'expo-crypto': '~15.0.9', 'expo-device': '~8.0.10',
  'expo-document-picker': '~14.0.8', 'expo-file-system': '~19.0.24', 'expo-font': '~14.0.12', 'expo-gl': '~16.0.10',
  'expo-glass-effect': '~0.1.10', 'expo-haptics': '~15.0.8', 'expo-image': '~3.0.11', 'expo-image-manipulator': '~14.0.8',
  'expo-image-picker': '~17.0.11', 'expo-intent-launcher': '~13.0.8', 'expo-keep-awake': '~15.0.8',
  'expo-linear-gradient': '~15.0.8', 'expo-linking': '~8.0.12', 'expo-local-authentication': '~17.0.9',
  'expo-localization': '~17.0.9', 'expo-location': '~19.0.8', 'expo-mail-composer': '~15.0.8', 'expo-maps': '~0.12.10',
  'expo-media-library': '~18.2.1', 'expo-navigation-bar': '~5.0.10', 'expo-network': '~8.0.8',
  'expo-notifications': '~0.32.17', 'expo-print': '~15.0.8', 'expo-router': '~6.0.24', 'expo-screen-capture': '~8.0.10',
  'expo-screen-orientation': '~9.0.9', 'expo-secure-store': '~15.0.8', 'expo-sensors': '~15.0.8',
  'expo-sharing': '~14.0.8', 'expo-sms': '~14.0.8', 'expo-speech': '~14.0.8', 'expo-splash-screen': '~31.0.13',
  'expo-sqlite': '~16.0.10', 'expo-status-bar': '~3.0.9', 'expo-store-review': '~9.0.9', 'expo-symbols': '~1.0.8',
  'expo-system-ui': '~6.0.9', 'expo-task-manager': '~14.0.9', 'expo-tracking-transparency': '~6.0.8',
  'expo-updates': '~29.0.20', 'expo-video': '~3.0.16', 'expo-video-thumbnails': '~10.0.8', 'expo-web-browser': '~15.0.11',
  'lottie-react-native': '~7.3.1', 'react-native-gesture-handler': '~2.28.0', 'react-native-get-random-values': '~1.11.0',
  'react-native-keyboard-controller': '1.18.5', 'react-native-maps': '1.20.1', 'react-native-pager-view': '6.9.1',
  'react-native-reanimated': '~4.1.1', 'react-native-safe-area-context': '~5.6.0', 'react-native-screens': '~4.16.0',
  'react-native-svg': '15.12.1', 'react-native-view-shot': '4.0.3', 'react-native-webview': '13.15.0',
  'react-native-worklets': '0.5.1',
}

// Libraries Expo does not version itself.
const COMMUNITY: Record<string, string> = {
  '@react-navigation/native': '^7.0.0', '@react-navigation/native-stack': '^7.0.0', '@react-navigation/stack': '^7.0.0',
  '@react-navigation/bottom-tabs': '^7.0.0', '@react-navigation/drawer': '^7.0.0',
  '@react-navigation/material-top-tabs': '^7.0.0', '@react-navigation/elements': '^2.0.0',
  'react-native-tab-view': '^4.0.0', 'react-native-purchases': '^9.0.0', 'react-native-url-polyfill': '^2.0.0',
  '@supabase/supabase-js': '^2.45.0', 'react-native-paper': '^5.12.0', 'react-native-chart-kit': '^6.12.0',
  'date-fns': '^3.6.0', dayjs: '^1.11.11', zustand: '^4.5.2', axios: '^1.7.2', zod: '^3.23.8', uuid: '^9.0.1',
  nanoid: '^5.0.7', immer: '^10.1.1', lodash: '^4.17.21', 'react-hook-form': '^7.52.0',
  '@tanstack/react-query': '^5.51.0',
}

// Packages a library needs installed beside it, which the app's own code never imports.
const PEERS: Record<string, string[]> = {
  '@react-navigation/native': ['react-native-screens', 'react-native-safe-area-context'],
  '@react-navigation/stack': ['react-native-gesture-handler'],
  '@react-navigation/drawer': ['react-native-gesture-handler', 'react-native-reanimated'],
  '@react-navigation/material-top-tabs': ['react-native-tab-view', 'react-native-pager-view'],
  '@expo/vector-icons': ['expo-font'],
  'react-native-reanimated': ['react-native-worklets'],
  'expo-router': ['expo-linking', 'expo-constants', 'react-native-screens', 'react-native-safe-area-context'],
}

const BASE: Record<MobileSdk, { deps: Record<string, string>; devDeps: Record<string, string> }> = {
  '54': {
    deps: { expo: '~54.0.0', react: '19.1.0', 'react-native': '0.81.5' },
    devDeps: { '@types/react': '~19.1.0', typescript: '~5.9.2' },
  },
  '58': {
    deps: { expo: '~58.0.0', react: '19.3.0', 'react-native': '~0.88.0' },
    devDeps: { '@types/react': '~19.3.0', typescript: '~6.0.0' },
  },
}

// Part of React Native or Node itself, never a dependency to add.
const BUILT_IN = new Set(['react', 'react-native', 'expo', 'fs', 'path', 'crypto', 'events', 'buffer', 'util', 'stream'])

const contentOf = (v: FileVal | undefined): string => (v == null ? '' : typeof v === 'string' ? v : (v.content ?? ''))

const languageOf = (p: string) =>
  /\.tsx?$/.test(p) ? 'typescript' : /\.jsx?$/.test(p) ? 'javascript' : p.endsWith('.json') ? 'json' : p.endsWith('.md') ? 'markdown' : 'plaintext'

const slugify = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'wyber-app'

function parseJson(text: string): Record<string, any> | null {
  try {
    const v = JSON.parse(text)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch { return null }
}

/** npm package names the source imports (relative paths and `@/` aliases are the project's own files). */
export function importedPackages(files: Record<string, FileVal>): string[] {
  const found = new Set<string>()
  const re = /(?:^|[;\n])\s*(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"\n]+)['"]|(?:\bimport|\brequire)\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g
  for (const [path, val] of Object.entries(files)) {
    if (!/\.(tsx?|jsx?)$/.test(path)) continue
    // Comments often show an import as an example (the store-purchase notes do); they must not become dependencies.
    const code = contentOf(val).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const m of code.matchAll(re)) {
      const spec = m[1] || m[2]
      if (!spec || /^(\.|\/|@\/|~\/|node:|https?:)/.test(spec)) continue
      const parts = spec.split('/')
      const name = spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
      if (/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i.test(name) && !BUILT_IN.has(name)) found.add(name)
    }
  }
  return [...found].sort()
}

export interface ExpoProject {
  files: ProjectFiles
  /** Packages with no known compatible version; they are listed as "*" and the owner should check them. */
  unpinned: string[]
}

export function buildExpoProject(
  input: Record<string, FileVal> | null | undefined,
  opts: { name?: string; sdk?: MobileSdk } = {},
): ExpoProject {
  const sdk = opts.sdk ?? activeMobileSdk()
  const appName = (opts.name ?? '').trim() || 'Wyber App'
  const files: ProjectFiles = {}
  const put = (path: string, content: string) => { files[path] = { path, content, language: languageOf(path) } }

  for (const [raw, val] of Object.entries(input ?? {})) {
    const path = String(raw).trim().replace(/^\.?\/+/, '').replace(/\/+$/, '')
    if (!path || path.split('/').some(s => !s.trim() || s === '..')) continue
    const text = contentOf(val)
    put(path, /\.(tsx?|jsx?)$/i.test(path) ? repairStringSeams(path, text).content : text)
  }

  const has = (...paths: string[]) => paths.find(p => p in files)

  // A web page left behind by the starter (src/main.tsx drawing with react-dom) beside the real phone app is not part of it.
  if (has('App.tsx', 'App.ts', 'App.jsx', 'App.js') && /['"]react-dom/.test(files['src/main.tsx']?.content ?? '')) {
    for (const web of ['index.html', 'vite.config.ts', 'src/main.tsx', 'src/App.tsx', 'src/index.css']) delete files[web]
  }
  const version = (name: string): string | undefined =>
    (sdk === '58' ? SDK_58_VERSIONS : EXPORT_SDK_54)[name] ?? COMMUNITY[name]

  // ── package.json ─────────────────────────────────────────────────────────
  const given = parseJson(contentOf(files['package.json'])) ?? {}
  const givenDeps: Record<string, string> = { ...(given.dependencies ?? {}) }
  // A package.json without expo in it is not an Expo one (for example a web scaffold): keep its extra libraries only.
  const isExpoPkg = !!givenDeps.expo
  if (!isExpoPkg) for (const web of ['react', 'react-dom', 'react-native', 'react-router-dom', 'vite']) delete givenDeps[web]

  const wanted = importedPackages(files).filter(n => n !== 'react-dom')
  const queue = [...wanted, ...Object.keys(givenDeps)]
  const all = new Set<string>()
  while (queue.length) {
    const name = queue.shift()!
    if (all.has(name) || BUILT_IN.has(name)) continue
    all.add(name)
    queue.push(...(PEERS[name] ?? []))
  }

  const unpinned: string[] = []
  const deps: Record<string, string> = { ...BASE[sdk].deps }
  for (const name of all) {
    const v = givenDeps[name] ?? version(name)
    if (!v) unpinned.push(name)
    deps[name] = v ?? '*'
  }
  if (isExpoPkg) for (const name of Object.keys(BASE[sdk].deps)) if (givenDeps[name]) deps[name] = givenDeps[name]

  // The entry file must register the root component; Expo's default entry only works for some layouts.
  let main: string = isExpoPkg && typeof given.main === 'string' && (given.main.includes('/') || has(given.main)) ? given.main : ''
  if (!main && deps['expo-router'] && Object.keys(files).some(p => /^(src\/)?app\//.test(p))) main = 'expo-router/entry'
  if (!main) {
    main = has('index.js', 'index.ts', 'index.tsx') ?? ''
    if (main && !/registerRootComponent|registerComponent/.test(files[main].content)) main = ''
  }
  if (!main) {
    const app = has('App.tsx', 'App.ts', 'App.jsx', 'App.js', 'src/App.tsx', 'src/App.jsx', 'src/App.js')
    if (app) {
      main = 'index.js'
      put('index.js', `import { registerRootComponent } from 'expo'\nimport App from './${app.replace(/\.(tsx?|jsx?)$/, '')}'\n\nregisterRootComponent(App)\n`)
    }
  }

  const sorted = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)))
  const pkg: Record<string, any> = {
    ...(isExpoPkg ? given : {}),
    name: slugify(isExpoPkg && given.name ? String(given.name) : appName),
    version: (isExpoPkg && given.version) || '1.0.0',
    private: true,
    ...(main ? { main } : {}),
    scripts: { start: 'expo start', android: 'expo start --android', ios: 'expo start --ios', ...(isExpoPkg ? given.scripts ?? {} : {}) },
    dependencies: sorted(deps),
    devDependencies: sorted({ ...BASE[sdk].devDeps, ...(isExpoPkg ? given.devDependencies ?? {} : {}) }),
  }
  put('package.json', JSON.stringify(pkg, null, 2) + '\n')

  // ── app.json ─────────────────────────────────────────────────────────────
  if (!has('app.config.js', 'app.config.ts')) {
    const parsed = parseJson(contentOf(files['app.json'])) ?? {}
    const expo: Record<string, any> = { ...(parsed.expo && typeof parsed.expo === 'object' ? parsed.expo : {}) }
    expo.name ||= appName
    expo.slug ||= slugify(appName)
    expo.version ||= '1.0.0'
    // The generator names icon and splash images it does not create; a missing file fails the native build.
    const missing = (v: unknown) => typeof v === 'string' && !/^https?:/.test(v) && !(v.replace(/^\.?\/+/, '') in files)
    const prune = (obj: Record<string, any>) => {
      for (const [k, v] of Object.entries(obj)) {
        if (['icon', 'image', 'foregroundImage', 'backgroundImage', 'monochromeImage', 'favicon'].includes(k) && missing(v)) delete obj[k]
        else if (v && typeof v === 'object' && !Array.isArray(v)) {
          obj[k] = { ...v }
          prune(obj[k])
        }
      }
    }
    prune(expo)
    put('app.json', JSON.stringify({ ...parsed, expo }, null, 2) + '\n')
  }

  // ── tooling ──────────────────────────────────────────────────────────────
  if (Object.keys(files).some(p => /\.tsx?$/.test(p)) && !files['tsconfig.json']) {
    put('tsconfig.json', JSON.stringify({ extends: 'expo/tsconfig.base', compilerOptions: { strict: false, strictNullChecks: true } }, null, 2) + '\n')
  }
  if (!files['.gitignore']) {
    put('.gitignore', ['node_modules/', '.expo/', 'dist/', 'web-build/', 'ios/', 'android/', '.env', '.env*.local', '*.jks', '*.p8', '*.p12', '*.key', '*.mobileprovision', '.DS_Store', ''].join('\n'))
  }

  return { files, unpinned }
}

/** The short run guide pushed alongside the code. Not README.md: a repository the user picked may already have one. */
export function expoRunGuide(name: string, unpinned: string[] = []): string {
  return [
    `# Run ${name || 'this app'}`,
    '',
    'This is an Expo (React Native) app. You need Node 20.19 or newer.',
    ...(unpinned.length ? ['', `Check these versions in package.json first (listed as "*"): ${unpinned.join(', ')}`] : []),
    '',
    '~~~bash',
    'npm install',
    'npx expo start',
    '~~~',
    '',
    'Scan the QR code with Expo Go, or press a (Android) or i (iOS simulator).',
    '',
    'Some libraries (for example in-app purchases) do not run inside Expo Go and need a development build:',
    'https://docs.expo.dev/develop/development-builds/introduction/',
    '',
    'Store builds: https://docs.expo.dev/build/introduction/',
    '',
  ].join('\n')
}
