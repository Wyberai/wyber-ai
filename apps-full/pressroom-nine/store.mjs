// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, outlet, beat] of [['Lena Ortiz', 'City Gazette', 'Local business'], ['Raj Mehta', 'Food Weekly', 'Food'], ['Claire Dunn', 'Radio North', 'Community'], ['Theo Blake', 'Trade Post', 'Retail']]) await api('/journalists', 'POST', { name, outlet, beat, email: name.split(' ')[0].toLowerCase() + '@example.test' })
    await api('/stories', 'POST', { headline: 'Bakery opens third shop', body: 'A family bakery opens its third shop, adding twelve jobs.' })
    const d = await api('/desk')
    for (const j of d.journalists) await api('/pitches', 'POST', { story: d.stories[0].id, journalist: j.id, angle: 'Local jobs' })
    const { pitches } = await api('/desk')
    for (const p of pitches.slice(0, 3)) await api(`/pitches/${p.id}/send`, 'POST', {})
    await api(`/pitches/${pitches[0].id}/reply`, 'POST', { note: 'Send photos' })
    await api(`/pitches/${pitches[1].id}/coverage`, 'POST', { title: 'Third shop for family bakery', url: 'https://example.test/story', date: d.today, reach: 24000, tone: 'positive' })
  },
  screens: [['Desk', '/', 'Lena Ortiz'], ['Journalists', 'Journalists', 'Food Weekly'], ['Coverage', 'Coverage', 'Third shop']],
}
