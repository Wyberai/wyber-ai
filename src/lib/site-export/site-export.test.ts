import { describe, it, expect } from 'vitest'
import { cleanSnapshot, ownerOf } from './clean'
import { editableText, wordPressTheme } from './wordpress-theme'
import { modelOf, vueApp, vueSite } from './vue-project'
import { readyForCapture } from './snapshot'

const page = cleanSnapshot({ body: '<h1>Sweet &amp; Co</h1><p>It\'s a <b>bakery</b> \\ shop</p><?php system("x") ?><script>steal()</script><img src="x" onerror="steal()"><a href="javascript:steal()">x</a><button data-go="https://wa.me/91">Order</button><button data-go="javascript:steal()">Bad</button>', css: '.a{} </style><?php evil() ?>', lang: 'en', fonts: ['https://fonts.googleapis.com/css?family=A', 'https://evil.example/x.css'] })

describe('a copied page', () => {
  it('carries nothing that runs, here or on a WordPress server', () => {
    const all = JSON.stringify(page)
    for (const bad of ['<?', 'steal()</script', 'onerror', 'href="javascript', 'data-go="javascript', 'evil.example', '</style']) expect(all).not.toContain(bad)
    expect(page.body).toContain('data-go="https://wa.me/91"')
  })
  it('makes each line of text editable, and escapes it for PHP', () => {
    const { template, texts } = editableText(page.body)
    expect(texts).toContain('Sweet & Co')
    expect(template).toContain('<h1><?php wyber_text(1); ?></h1>')
    const theme = wordPressTheme('Shop */ <?php', page, { whatsapp: '91', email: '' })
    expect(theme['functions.php']).toContain("'It\\'s a'")
    expect(theme['style.css'].split('*/')[0]).not.toContain('*/ <')
    expect(Object.keys(theme).sort()).toEqual(['README.txt', 'front-page.php', 'functions.php', 'index.php', 'site.js', 'style.css'])
  })
  it('reads where the enquiry form sends', () => {
    expect(ownerOf({ 'src/owner-details.ts': 'export const OWNER = {\n  whatsapp: "+91 900",\n  email: "a@b.in",\n}' })).toEqual({ whatsapp: '91900', email: 'a@b.in' })
  })
  it('asks each button where it leads while copying', () => {
    const out = readyForCapture({ 'src/App.tsx': 'const go = (href: string) => { if (href) window.location.href = href }' })
    expect(out['src/App.tsx']).toContain('__wyberAsk')
  })
})

describe('Vue', () => {
  const model = { appName: 'Tiffin', tagline: '', homeIntro: '', metrics: [], entities: [{ id: 'people', label: 'People', singular: 'Person', title: 'name', blurb: '', fields: [{ id: 'name', label: 'Name', type: 'text' as const }], sample: [{ name: 'Fake' }] }] }
  it('builds an app from its description, without the sample rows', () => {
    const files = vueApp(model, '₹')
    expect(files['src/schema.js']).toContain('"label": "People"')
    expect(files['src/schema.js']).not.toContain('Fake')
    expect(files['package.json']).toContain('"vue"')
    expect(modelOf({ 'src/build-spec.json': JSON.stringify({ model }) })?.model.appName).toBe('Tiffin')
    expect(modelOf({})).toBeNull()
  })
  it('shows a website as written', () => expect(vueSite('A', page, { whatsapp: '', email: '' })['src/App.vue']).toContain('<div v-pre>'))
})
