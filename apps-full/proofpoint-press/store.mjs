// Sample activity and screens for the store pictures. The artwork is drawn here.
const art = (title) => 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#f7efe2"/><circle cx="440" cy="150" r="90" fill="#e8743b"/><path d="M0 320 Q150 250 300 310 T600 290 V400 H0Z" fill="#2f6f63"/><text x="40" y="110" font-family="Georgia" font-size="52" fill="#23303a">${title}</text><text x="40" y="160" font-family="Arial" font-size="24" fill="#23303a">Saturday 12 June, the old market</text></svg>`).toString('base64')
export default {
  async demo(api) {
    const { today } = await api('/proofs')
    const a = await api('/proofs', 'POST', { job: 'Summer market poster', client: 'Riverside Traders', email: 'r@example.test', due: today })
    await api(`/proofs/${a.id}/versions`, 'POST', { data: art('Summer Market') })
    const token = (await api('/proofs/' + a.id)).token
    await api(`/public/proof/${token}`, 'POST', { version: 1, x: 130, y: 390, body: 'Should say Sunday 13 June' })
    await api('/proofs', 'POST', { job: 'Menu cards', client: 'Olive Bistro', email: 'o@example.test', due: today })
  },
  screens: [['Jobs', '/', 'Summer market poster']],
}
