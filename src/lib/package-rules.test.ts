import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { approvedPackages, hasPackageRule, unapprovedPackages, usedPackages } from './package-rules'
import { PROJECT_RULES_TEMPLATE } from './project-rules-template'

const f = (content: string) => ({ content })
const files = {
  'package.json': f(JSON.stringify({ dependencies: { react: '^18', zod: '^3' }, devDependencies: { vite: '^5' } })),
  'src/App.tsx': f("import { useState } from 'react'\nimport debounce from 'lodash/debounce'\nimport {\n  Chart,\n} from '@acme/charts/line'\nimport './App.css'\nimport Home from './Home'\nimport x from '@/lib/x'\nconst later = () => import('dayjs')\nconst s = \"from 'not-a-package'\"\n"),
}

describe('packages in use', () => {
  it('counts listed and imported ones, and not the project’s own files or text in strings', () => {
    expect(usedPackages(files)).toEqual(['@acme/charts', 'dayjs', 'lodash', 'react', 'vite', 'zod'])
  })
  it('still reads imports when the package list is broken', () => {
    expect(usedPackages({ 'package.json': f('{'), 'src/a.ts': f("import a from 'axios'") })).toEqual(['axios'])
  })
})

describe('the owner’s package rules', () => {
  it('are found in the starter rules and in an approved list', () => {
    expect(hasPackageRule(PROJECT_RULES_TEMPLATE)).toBe(true)
    expect(approvedPackages('- Approved packages: zod, `lodash`\n  - dayjs\n- other')).toEqual(['zod', 'lodash', 'dayjs'])
    expect(hasPackageRule('We love new packages')).toBe(false)
    expect(hasPackageRule('- Only add a new package if I ask for it, or when it saves a day')).toBe(false)
  })
  it('report only what is new, not asked for and not approved', () => {
    const before = ['react', 'zod', 'vite']
    expect(unapprovedPackages(before, files, PROJECT_RULES_TEMPLATE, 'Add a sales chart')).toEqual(['@acme/charts', 'dayjs', 'lodash'])
    expect(unapprovedPackages(before, files, PROJECT_RULES_TEMPLATE, 'Use lodash and dayjs.')).toEqual(['@acme/charts'])
    expect(unapprovedPackages(before, files, 'Approved packages: lodash, dayjs, @acme/charts', 'Add a chart')).toEqual([])
  })
  it('say nothing when there is no rule', () => {
    expect(unapprovedPackages([], files, '', 'anything')).toEqual([])
  })
})

describe('the editor', () => {
  const guard = fs.readFileSync('src/components/editor/ProtectedFilesGuard.tsx', 'utf8')
  it('checks after a build and only ever writes the request into chat', () => {
    expect(guard).toContain('unapprovedPackages(')
    expect(guard).toContain("'wyber-fill-input'")
    expect(guard).not.toContain("'wyber:chat-prompt'")
  })
})
