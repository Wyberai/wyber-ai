import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// An unpublished address used to answer HTTP 200 with a "This page isn't available" page. It now answers 404.
const page = readFileSync('src/app/app/[slug]/page.tsx', 'utf8')
const notFoundPage = readFileSync('src/app/app/[slug]/not-found.tsx', 'utf8')

describe('unpublished page answers 404', () => {
  it('asks Next for a 404 when nothing is published at the address, and only then', () => {
    expect(page).toContain("import { notFound } from 'next/navigation'")
    expect(page).toContain("if (loaded === 'missing') notFound()")
    expect(page).not.toMatch(/unreachable'\)\s*notFound\(\)/)
  })
  it('shows the same words as the page it replaces', () => {
    const title = page.match(/missing:\s*\{\s*title:\s*'([^']+)'/)?.[1]
    const detail = page.match(/missing:\s*\{[^}]*detail:\s*'([^']+)'/)?.[1]
    expect(title).toBeTruthy()
    expect(notFoundPage).toContain(title!)
    expect(notFoundPage).toContain(detail!)
  })
})
