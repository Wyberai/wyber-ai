// Sample activity and screens for the store pictures.
import { deflateSync, crc32 } from 'node:zlib'
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, crc]) }
const png = (w, h) => { const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8); const rows = Buffer.alloc(h * (1 + w * 3)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows.set(x < w / 3 ? [196, 0, 106] : y > h * 0.7 ? [255, 213, 0] : [245, 245, 240], y * (1 + w * 3) + 1 + x * 3); return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]).toString('base64') }
export default {
  async demo(api) {
    const d = await api('/public/products')
    const cards = d.products.find((p) => p.name === 'Business cards')
    for (const [i, name] of ['Delta Cafe', 'Nia Okoro', 'Harbour Choir'].entries()) await api('/public/job', 'POST', { product: cards.id, qty: cards.prices[i].qty, name, email: `p${i}@example.test`, file: png(1063, 650), rush: i === 1 })
    const s = await api('/shop')
    await api(`/jobs/${s.jobs[1].id}/proof`, 'POST', { message: 'The phone number is close to the edge.' })
  },
  screens: [['Order', '/?order', 'Upload, proof, collect'], ['Press', '/', 'Harbour Choir']],
}
