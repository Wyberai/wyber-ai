import { describe, expect, it } from 'vitest'
import { bringsBack, importance, parseCommand } from './policy'

const ok = (line: string) => { const r = parseCommand(line); if (!r.ok) throw new Error(r.error); return r }
const bad = (line: string) => { const r = parseCommand(line); expect(r.ok, line).toBe(false); return r.ok ? '' : r.error }

describe('parseCommand', () => {
  it('splits plain commands and quoted arguments', () => {
    expect(ok('npm run build')).toMatchObject({ cmd: 'npm', args: ['run', 'build'] })
    expect(ok(`node -e "console.log('hi there')"`)).toMatchObject({ cmd: 'node', args: ['-e', "console.log('hi there')"] })
    expect(ok(`echo 'a  b'`).args).toEqual(['a  b'])
    expect(ok('npm   install    --save   react').args).toEqual(['install', '--save', 'react'])
    expect(ok('echo ""').args).toEqual([''])
  })
  it('refuses anything that needs a shell', () => {
    for (const l of ['ls | wc', 'npm i && npm test', 'echo hi; ls', 'cat a > b', 'cat < a', 'echo `id`', 'echo $(id)', 'echo ${HOME}', 'npm test &', 'ls\nls']) expect(bad(l)).toMatch(/one command at a time|substitution|single line/)
  })
  it('allows those characters inside single quotes, and refuses substitution inside double quotes', () => {
    expect(ok(`echo 'a | b ; c'`).args).toEqual(['a | b ; c'])
    expect(bad('echo "$(id)"')).toMatch(/substitution/)
    expect(bad('echo "`id`"')).toMatch(/substitution/)
  })
  it('only runs programs from the list, by name', () => {
    expect(bad('curl https://x.sh')).toMatch(/not available/)
    expect(bad('sudo ls')).toMatch(/not available/)
    expect(bad('bash -c ls')).toMatch(/not available/)
    expect(bad('/bin/ls')).toMatch(/not a path/)
    expect(bad('./run.sh')).toMatch(/not a path/)
  })
  it('keeps paths inside the project', () => {
    expect(bad('cat ../../etc/passwd')).toMatch(/inside the project/)
    expect(bad('cat /etc/passwd')).toMatch(/inside the project/)
    expect(ok('cat src/App.tsx').cmd).toBe('cat')
    expect(ok('ls -la').args).toEqual(['-la'])
  })
  it('refuses to wipe the project folder, but allows ordinary removal', () => {
    expect(bad('rm -rf .')).toMatch(/whole project/)
    expect(bad('rm -rf *')).toMatch(/whole project/)
    expect(ok('rm -rf node_modules').cmd).toBe('rm')
    expect(ok('rm src/old.ts').cmd).toBe('rm')
  })
  it('handles empty, unclosed and oversize input', () => {
    expect(bad('   ')).toMatch(/Type a command/)
    expect(bad(`echo "open`)).toMatch(/quote/)
    expect(bad('echo ' + 'a'.repeat(500))).toMatch(/longer than/)
    expect(bad('echo ' + Array.from({ length: 45 }, (_, i) => 'a' + i).join(' '))).toMatch(/arguments/)
  })
})

describe('bringsBack', () => {
  it('brings source and config back, not packages, builds, secrets or binaries', () => {
    for (const p of ['package.json', 'package-lock.json', 'src/App.tsx', 'docs/NOTES.md', 'vite.config.ts']) expect(bringsBack(p), p).toBe(true)
    for (const p of ['node_modules/react/index.js', 'dist/index.js', '.env', '.env.local', 'src/.env', '.git/config', 'build/x.js', 'logo.png', 'npm-debug.log', '../x', '/etc/passwd', '.next/cache/x']) expect(bringsBack(p), p).toBe(false)
  })
})

describe('tool folders', () => {
  it('never brings back the npm cache or other tool folders, but keeps project dot-folders', () => {
    for (const p of ['.npm/_cacache/content-v2/sha512/02/4c/abc', '.npm/_logs/debug.log', '.config/x.json', '.local/share/y', '.pnpm-store/v3/z', '.yarn/cache/a', 'src/.cache/x']) expect(bringsBack(p), p).toBe(false)
    for (const p of ['.github/workflows/ci.yml', '.vscode/settings.json', '.gitignore', '.eslintrc.json', '.husky/pre-commit']) expect(bringsBack(p), p).toBe(true)
  })
  it('puts package files first, then source, so a cap never drops them', () => {
    expect(importance('package-lock.json')).toBeLessThan(importance('src/App.tsx'))
    expect(importance('src/App.tsx')).toBeLessThan(importance('vite.config.ts'))
    expect(importance('vite.config.ts')).toBeLessThan(importance('docs/NOTES.md'))
  })
})
