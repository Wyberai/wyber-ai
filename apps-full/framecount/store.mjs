// Sample activity and screens for the store pictures. Frames are drawn, not photographs.
const frame = (hue, i) => 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="hsl(${hue},45%,62%)"/><circle cx="${60 + i * 28}" cy="60" r="26" fill="hsl(45,90%,80%)"/><path d="M0 200 L${90 + i * 12} 90 L190 160 L240 120 L300 170 L300 200Z" fill="hsl(${hue},35%,30%)"/></svg>`).toString('base64')
export default {
  async demo(api) {
    const { today } = await api('/shoots')
    const { id } = await api('/shoots', 'POST', { title: 'Harbour engagement shoot', client: 'Noor and Eli', email: 'n@example.test', date: today, included: 3, extra: 1200 })
    await api(`/shoots/${id}/shot`, 'POST', {})
    for (let i = 0; i < 8; i++) await api(`/shoots/${id}/frames`, 'POST', { name: `HL_${String(i + 101)}.jpg`, data: frame(190 + i * 18, i) })
    await api(`/shoots/${id}/publish`, 'POST', {})
    await api('/shoots', 'POST', { title: 'Bakery portraits', client: 'Alder Bakery', email: 'a@example.test', date: today, included: 15, extra: 800 })
  },
  screens: [['Shoots', '/', 'Harbour engagement']],
}
