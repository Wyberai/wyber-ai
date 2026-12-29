import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { documentXml, toDocx } from './md-docx'

describe('the project document as a Word file', () => {
  it('keeps headings, bullets and code, and escapes what is written', () => {
    const xml = documentXml('# Shop <A&B>\n\n- **One**\n```\n# not a heading\n```\n')
    expect(xml).toContain('<w:pStyle w:val="Heading1"/>')
    expect(xml).toContain('Shop &lt;A&amp;B&gt;')
    expect(xml).toContain('• One')
    expect(xml).toContain('<w:pStyle w:val="Code"/></w:pPr><w:r><w:t xml:space="preserve"># not a heading')
  })

  it('is a package Word can open', async () => {
    const zip = await JSZip.loadAsync(await toDocx('hello'))
    expect(Object.keys(zip.files)).toEqual(expect.arrayContaining(['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml']))
  })
})
