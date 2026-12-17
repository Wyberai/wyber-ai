// Which files an imported project may bring in, judged by path alone. No dependencies: the browser uses these too, so a
// folder is sorted on the person's own computer before anything is sent.

export const MAX_FILE_CHARS = 150_000
export const MAX_TOTAL_CHARS = 5 * 1024 * 1024

export const TEXT_EXTS = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'css', 'scss', 'sass', 'less', 'html', 'json', 'md', 'mdx', 'vue', 'svelte', 'astro', 'svg', 'txt', 'sql', 'yml', 'yaml', 'toml', 'prisma', 'graphql', 'gql', 'sh', 'example', 'sample', 'template'])
export const TEXT_NAMES = new Set(['.gitignore', '.npmrc', '.nvmrc', '.editorconfig', '.prettierrc', '.eslintrc', '.babelrc', 'Dockerfile', 'Procfile', 'LICENSE', '_redirects', '_headers'])

/** Folders that are never part of the source, wherever they are. */
export const NEVER = new Set(['node_modules', '.git', '.next', '.expo', '.vercel', '.turbo', '.dart_tool', '__pycache__', '__MACOSX', 'coverage'])
/** Build output, but only at the project's top: "app/build/page.tsx" is a page called build. */
export const TOP_OUTPUT = new Set(['dist', 'build', 'out'])
export const extOf = (path: string): string => { const name = path.slice(path.lastIndexOf('/') + 1); return name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '' }
export const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

/** Environment files hold passwords and keys. Examples of them are fine. */
export const isSecretFile = (path: string): boolean => {
  const name = nameOf(path).toLowerCase()
  if (/\.(example|sample|template)$/.test(name)) return false
  return name === '.env' || name.startsWith('.env.') || name.endsWith('.env') || name === 'env.json' || /\.(pem|key|p12|pfx|keystore|jks)$/.test(name) || /^(serviceaccount|service-account|google-services|credentials)[\w.-]*\.json$/.test(name)
}

export function skippedFolder(path: string): 'never' | 'output' | '' {
  const parts = path.split('/')
  const folders = parts.slice(0, -1)
  if (folders.some(f => NEVER.has(f))) return 'never'
  return folders.length && TOP_OUTPUT.has(folders[0]) ? 'output' : ''
}

/** When there are more files than fit, the ones a project cannot do without come first. */
export const priority = (path: string): number =>
  /^(package\.json|index\.html|app\.json|pubspec\.yaml)$/.test(path) ? 0
    : /^(src|app|pages|components|lib|screens)\//.test(path) || !path.includes('/') ? 1
      : 2

/** Whether this kind of file is stored as text. Pictures, fonts and other binary files are not imported yet. */
export const isImportable = (path: string, ext: string): boolean => TEXT_EXTS.has(ext) || TEXT_NAMES.has(nameOf(path))
