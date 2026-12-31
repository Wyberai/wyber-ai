// Sends a phone app to the App Store and Google Play from the owner's own accounts: these files let their GitHub repository
// build it with Expo and submit it. We run no build and charge nothing for it; Apple, Google and Expo bill the owner.

type Files = Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' ? v : String((v as { content?: unknown } | null)?.content ?? ''))

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'app'

const EAS = JSON.stringify({ cli: { appVersionSource: 'remote' }, build: { production: { autoIncrement: true } }, submit: { production: { android: { track: 'internal' } } } }, null, 2) + '\n'

const WORKFLOW = `name: Send to the app stores
on:
  workflow_dispatch:
    inputs:
      platform:
        description: Which store
        type: choice
        options: [all, ios, android]
        default: all
jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm install
      - uses: expo/expo-github-action@v8
        with:
          eas-version: latest
          token: \${{ secrets.EXPO_TOKEN }}
      - run: eas build --platform \${{ inputs.platform }} --profile production --non-interactive --auto-submit
`

const GUIDE = `# Sending your app to the stores

Done once:
1. Apple Developer Program (99 US dollars a year) and a Google Play developer account (25 US dollars, once). Both in your name.
2. A free Expo account. On your own computer, in this project, run \`npx eas-cli init\`, then \`npx eas-cli credentials\` and follow it for each store: it stores your signing keys and store access with Expo.
3. Google only: upload the first build by hand in Play Console. Google requires it before anything can be sent automatically.
4. In your GitHub repository, under Settings, Secrets and variables, Actions, add EXPO_TOKEN (from your Expo account settings).

Each release: GitHub, Actions, "Send to the app stores", Run workflow. It builds, then sends to TestFlight and to Play's internal test track.
Releasing to everyone, the store text, pictures and Apple's review are done in each store's own site.
`

export type StoreKit = { ok: true; written: Record<string, string> } | { ok: false; reason: string }

export function storeKitFiles(files: Files, name: string, projectId: string): StoreKit {
  if (!('App.tsx' in files) && !('app.json' in files)) return { ok: false, reason: 'This is for phone apps. Nothing was changed.' }
  let app: { expo?: Record<string, any> } = {}
  if ('app.json' in files) {
    try { app = JSON.parse(text(files['app.json'])) } catch { return { ok: false, reason: 'app.json could not be read, so nothing was changed.' } }
  }
  const expo = app.expo ?? {}
  // A store identity cannot be changed after the first upload, so one already chosen is kept.
  const id = 'com.' + 'app' + projectId.replace(/[^a-z0-9]/gi, '').slice(0, 10).toLowerCase() + '.' + slug(name).replace(/-/g, '').replace(/^(?=\d)/, 'a')
  const written: Record<string, string> = {
    'app.json': JSON.stringify({ ...app, expo: { name, slug: slug(name), version: '1.0.0', ...expo, ios: { ...expo.ios, bundleIdentifier: expo.ios?.bundleIdentifier ?? id }, android: { ...expo.android, package: expo.android?.package ?? id } } }, null, 2) + '\n',
    'docs/STORE.md': GUIDE,
    '.github/workflows/store-release.yml': WORKFLOW,
  }
  if (!('eas.json' in files)) written['eas.json'] = EAS
  return { ok: true, written }
}
