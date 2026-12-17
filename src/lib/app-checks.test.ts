import { describe, it, expect } from 'vitest'
import { checkApp, findingsList, RULES } from './app-checks'

// One planted fault per rule, in a file of the kind the rule looks at.
const PLANTED: Record<string, [string, string]> = {
  lorem: ['src/App.tsx', '<p>Lorem ipsum dolor</p>'],
  'placeholder-person': ['src/App.tsx', '<span>John Doe</span>'],
  'placeholder-contact': ['src/App.tsx', '<span>(555) 123-4567</span>'],
  'stock-phrase': ['src/App.tsx', '<h1>Unlock your potential</h1>'],
  'coming-soon': ['src/App.tsx', '<p>Reports coming soon</p>'],
  'empty-click': ['src/App.tsx', '<button onClick={() => {}}>Save</button>'],
  'dead-link': ['src/App.tsx', '<a href="#">Pricing</a>'],
  'alert-stub': ['src/App.tsx', "alert('Checkout is coming soon')"],
  'raw-html': ['src/App.tsx', '<div dangerouslySetInnerHTML={{ __html: comment }} />'],
  eval: ['src/a.ts', 'eval(input)'],
  'service-key': ['src/db.ts', 'const k = env.SUPABASE_SERVICE_ROLE_KEY'],
  'password-stored': ['src/a.ts', "localStorage.setItem('userPassword', p)"],
  'browser-admin': ['src/a.ts', "if (localStorage.getItem('isAdmin')) show()"],
  'open-cors': ['api/pay.ts', "headers: { 'Access-Control-Allow-Origin': '*' }"],
  'sql-glue': ['api/q.ts', 'db.query(`select * from t where id = ${id}`)'],
  'plain-http': ['src/a.ts', "fetch('http://payments.test/charge')"],
}

describe('planted faults are caught', () => {
  it('has one planted fault for every rule', () => expect(Object.keys(PLANTED).sort()).toEqual(RULES.map(r => r.id).sort()))
  it.each(Object.entries(PLANTED))('%s', (id, [path, line]) => {
    expect(checkApp({ [path]: `const a = 1\n${line}` })).toContainEqual(expect.objectContaining({ id, file: path, line: 2 }))
  })
  it('finds a new-tab link without protection, across lines', () => {
    expect(checkApp({ 'src/App.tsx': 'x\n<a href="https://a.test"\n  target="_blank">go</a>' }).map(f => [f.id, f.line])).toEqual([['new-tab', 2]])
  })
})

describe('ordinary code is not flagged', () => {
  it('a working, careful screen', () => {
    expect(checkApp({
      'src/App.tsx': [
        '<button onClick={() => save()}>Save</button>', '<a href="#pricing">Pricing</a>', '<a href="#" onClick={open}>Open</a>',
        '<input placeholder="John Doe" />', "send(email || 'you@example.com')", '<a href="https://a.test" target="_blank" rel="noopener noreferrer">x</a>',
        '// coming soon: refunds', '<div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />',
        '<svg xmlns="http://www.w3.org/2000/svg" />', "fetch('https://api.test')", "fetch('http://localhost:3000')",
      ].join('\n'),
      'api/pay.ts': 'const key = process.env.SUPABASE_SERVICE_ROLE_KEY',
    })).toEqual([])
  })
  it('WyberAi’s own support files, tests and documents are left alone', () => {
    const bad = 'eval(x); const s = "lorem ipsum"'
    expect(checkApp({ 'src/wyber-ui.tsx': bad, 'src/a.test.tsx': bad, 'docs/wyber/x.html': bad, 'index.html': '<script>/* wyber-error-relay */ document.write(1)</script>' })).toEqual([])
  })
  it('limits repeats, and says plainly when nothing matched', () => {
    expect(checkApp({ 'src/a.ts': Array(40).fill('eval(x)').join('\n') })).toHaveLength(8)
    expect(findingsList([], 'security')).toBe('None of the known patterns were found.')
  })
})
