// Sample activity and screens for the store pictures.
import { deflateSync, crc32 } from 'node:zlib'

// A small drawn scene, so the gallery has something to show without photos.
function scene(wall, roof) {
  const w = 320, h = 240, rows = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c = y < 150 ? [170 - y / 3, 205 - y / 4, 235] : [105, 122, 88]
    if (x > 70 && x < 250 && y > 110 && y < 190) c = wall
    if (y > 55 && y <= 110 && Math.abs(x - 160) < (y - 55) * 1.9) c = roof
    if (x > 145 && x < 175 && y > 145 && y < 190) c = [74, 52, 40]
    rows.set(c, y * (w * 3 + 1) + 1 + x * 3)
  }
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, sum]) }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8)
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]).toString('base64')
}
const screens = [['Jobs', '/', 'Roof repair'], ['Gallery', '/', 'completed'], ['Again', '/', 'Kitchen refit']]
export default {
  async demo(api) {
    const roof = await api('/jobs', 'POST', { name: 'Roof repair', address: '14 Orchard Lane', client: 'Mr Haines' })
    await api('/jobs', 'POST', { name: 'Kitchen refit', address: '3 Mill Court' })
    for (const [shot, caption, colour] of [['Before', 'Slipped tiles', [130, 110, 100]], ['During', 'Battens replaced', [176, 140, 96]], ['After', 'Retiled and pointed', [178, 70, 52]]]) await api(`/jobs/${roof.id}/photos`, 'POST', { shot, caption, data: scene([214, 196, 170], colour) })
    await api(`/jobs/${roof.id}/file`, 'POST', {})
    screens[1][1] = `/?gallery=${(await api(`/jobs/${roof.id}`)).token}`
  },
  screens,
}
