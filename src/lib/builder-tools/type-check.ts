// Mistakes that bundle cleanly and fail when the screen is opened: a misspelled name, an import of something that is not
// exported, a property an object does not have. Only those kinds are reported. Packages have no types here, so anything that
// comes from one is left alone, and a file is never faulted for style or strictness.
import path from 'node:path'
import type TS from 'typescript'

export interface TypeFault { path: string; line: number; message: string }

/** Cannot find name, no such export, no default export, unknown property, wrong number of arguments. */
const REPORTED = new Set([1192, 2304, 2305, 2339, 2551, 2552, 2554, 2555, 2613, 2614])
// The browser adds to these at run time, and narrowing them is a nicety the app does not need in order to work.
const LOOSE_OWNER = /on type '(Window[^']*|typeof globalThis|EventTarget[^']*|Element|HTMLElement[^']*|ImportMeta|Navigator|Document)'/
const ROOT = '/app/'
const MAX_FILES = 200

export async function typeFaults(files: Record<string, string>, limit = 10): Promise<TypeFault[]> {
  const ts = (await import('typescript')).default as typeof TS
  const sources = new Map<string, string>()
  for (const [name, text] of Object.entries(files)) {
    // Server functions run on Deno, not in the browser: checked against browser types they would all look broken.
    if (/^\/?supabase\/functions\//.test(name)) continue
    if (/\.(tsx|ts|jsx|js)$/.test(name)) sources.set(ROOT + name.replace(/^\/+/, ''), text)
  }
  if (!sources.size || sources.size > MAX_FILES) return []
  // Without this a class built on a package (React.Component) is reported as having no props of its own.
  sources.set(ROOT + 'wyber-packages.d.ts', "declare module '*';")
  const options: TS.CompilerOptions = {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.Preserve, allowJs: true, checkJs: false, noEmit: true, strict: false, skipLibCheck: true,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], types: [], baseUrl: ROOT, paths: { '@/*': ['src/*'] },
  }
  const real = ts.createCompilerHost(options)
  const libDir = path.dirname(ts.getDefaultLibFilePath(options))
  const isLib = (f: string) => path.dirname(path.resolve(f)) === path.resolve(libDir)
  const host: TS.CompilerHost = {
    ...real,
    getCurrentDirectory: () => ROOT,
    fileExists: f => sources.has(f) || (isLib(f) && real.fileExists(f)),
    readFile: f => sources.get(f) ?? (isLib(f) ? real.readFile(f) : undefined),
    directoryExists: d => [...sources.keys()].some(k => k.startsWith(d.replace(/\/?$/, '/'))),
    getSourceFile: (f, target) => {
      const own = sources.get(f)
      if (own !== undefined) return ts.createSourceFile(f, own, target)
      return isLib(f) ? real.getSourceFile(f, target) : undefined
    },
  }
  const program = ts.createProgram([...sources.keys()], options, host)
  const found: TypeFault[] = []
  for (const source of program.getSourceFiles()) {
    if (!sources.has(source.fileName) || !/\.(tsx|ts)$/.test(source.fileName)) continue
    for (const d of program.getSemanticDiagnostics(source)) {
      if (!REPORTED.has(d.code)) continue
      const message = ts.flattenDiagnosticMessageText(d.messageText, ' ')
      // "React" used as a namespace without an import is supplied by the preview's JSX setup.
      if (LOOSE_OWNER.test(message) || /name '(React|JSX|process)'/.test(message)) continue
      found.push({ path: source.fileName.slice(ROOT.length), line: source.getLineAndCharacterOfPosition(d.start ?? 0).line + 1, message: message.slice(0, 200) })
      if (found.length >= limit) return found
    }
  }
  return found
}
