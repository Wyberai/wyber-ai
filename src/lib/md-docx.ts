// The project document as a Word file. A .docx is a zip of XML, so it is made here: headings, bullets, paragraphs and code.
import JSZip from 'jszip'

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const plain = (s: string) => s.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1')

const paragraph = (text: string, style?: string) =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`

export function documentXml(markdown: string): string {
  let code = false
  const body: string[] = []
  for (const line of markdown.replace(/\r/g, '').split('\n')) {
    if (/^\s*```/.test(line)) { code = !code; continue }
    if (code) { body.push(paragraph(line, 'Code')); continue }
    const heading = /^(#{1,3})\s+(.*)/.exec(line)
    const bullet = /^\s*[-*]\s+(.*)/.exec(line)
    if (heading) body.push(paragraph(plain(heading[2]), `Heading${heading[1].length}`))
    else if (bullet) body.push(paragraph(`• ${plain(bullet[1])}`, 'Bullet'))
    else if (line.trim()) body.push(paragraph(plain(line)))
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}</w:body></w:document>`
}

const style = (id: string, name: string, size: number, extra = '', bold = false) =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:pPr><w:spacing w:after="120"/>${extra}</w:pPr><w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr></w:style>`

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${
  style('Heading1', 'heading 1', 36, '', true)}${style('Heading2', 'heading 2', 28, '', true)}${style('Heading3', 'heading 3', 24, '', true)}${
  style('Bullet', 'Bullet', 22, '<w:ind w:left="360"/>')}${style('Code', 'Code', 18, '<w:ind w:left="360"/>')}</w:styles>`

export async function toDocx(markdown: string): Promise<Uint8Array> {
  const zip = new JSZip()
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>')
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
  zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')
  zip.file('word/styles.xml', STYLES)
  zip.file('word/document.xml', documentXml(markdown))
  return zip.generateAsync({ type: 'uint8array' })
}
