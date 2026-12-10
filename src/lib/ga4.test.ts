import { describe, expect, it } from 'vitest'
import ts from 'typescript'
import { canInstallGa4, installGa4, isMeasurementId, readGa4Id, removeGa4 } from './ga4'

const file = (content: string) => ({ path: 'x', content, language: 'typescript' })
const APP = () => ({ 'src/App.tsx': file('export default function App() { return <main>Hi</main> }\n') })
const text = (v: unknown) => (v as { content: string }).content

describe('Google Analytics 4', () => {
  it('knows a Measurement ID when it sees one', () => {
    expect(isMeasurementId('G-ABC123XYZ9')).toBe(true)
    expect(isMeasurementId(' G-ABC123XYZ9 ')).toBe(true)
    expect(isMeasurementId('UA-12345-1')).toBe(false)
    expect(isMeasurementId('G-')).toBe(false)
    expect(isMeasurementId("G-ABC123'); alert(1);//")).toBe(false)
  })
  it('adds one small file and one import, and reads the ID back', () => {
    const out = installGa4(APP(), 'G-ABC123XYZ9')
    expect(text(out['src/wyber-analytics/ga4.ts'])).toContain("GA4_ID = 'G-ABC123XYZ9'")
    expect(text(out['src/App.tsx']).match(/wyber-analytics\/ga4/g)).toHaveLength(1)
    expect(readGa4Id(out)).toBe('G-ABC123XYZ9')
  })
  it('changes the ID without adding a second import', () => {
    const twice = installGa4(installGa4(APP(), 'G-ABC123XYZ9'), 'G-ZZZ999YYY8')
    expect(text(twice['src/App.tsx']).match(/wyber-analytics\/ga4/g)).toHaveLength(1)
    expect(readGa4Id(twice)).toBe('G-ZZZ999YYY8')
  })
  it('takes everything away again', () => {
    const back = removeGa4(installGa4(APP(), 'G-ABC123XYZ9'))
    expect(readGa4Id(back)).toBeNull()
    expect(text(back['src/App.tsx'])).not.toContain('wyber-analytics')
    expect(Object.keys(back).some(p => p.includes('wyber-analytics'))).toBe(false)
  })
  it('refuses a bad ID, and a project with nothing to start from', () => {
    expect(() => installGa4(APP(), 'nope')).toThrow()
    expect(canInstallGa4({ 'README.md': file('x') })).toBe(false)
    expect(() => installGa4({ 'README.md': file('x') }, 'G-ABC123XYZ9')).toThrow()
  })
  it('writes code that compiles, for TypeScript and for JavaScript projects', () => {
    const tsOut = text(installGa4(APP(), 'G-ABC123XYZ9')['src/wyber-analytics/ga4.ts'])
    const jsOut = text(installGa4({ 'src/App.jsx': file('export default () => null') }, 'G-ABC123XYZ9')['src/wyber-analytics/ga4.js'])
    for (const [name, code] of [['ts', tsOut], ['js', jsOut]]) {
      const r = ts.transpileModule(code, { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2020 }, fileName: `ga4.${name}` })
      expect(r.diagnostics?.map(d => ts.flattenDiagnosticMessageText(d.messageText, ' ')) ?? [], name).toEqual([])
    }
    expect(jsOut).not.toContain('as unknown')
    // It stays off in the preview and in the shared frame, where it cannot keep its cookie.
    expect(tsOut).toContain("location.protocol === 'https:'")
    expect(tsOut).toContain('preview-builder')
  })
})
