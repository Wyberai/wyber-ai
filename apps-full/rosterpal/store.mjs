// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/people', 'POST', { name: 'Jo Bright', email: 'jo@example.test', password: 'preview-only-pass' })
    const d = await api('/roster')
    const at = (n) => new Date(Date.parse(d.today) + n * 864e5).toISOString().slice(0, 10)
    for (const [i, p] of d.people.entries()) await api('/shifts', 'POST', { person: p.id, date: at(i + 1), start: '09:00', end: '17:00', role: 'Floor', weeks: 2 })
  },
  screens: [['Mine', '/', 'Confirm'], ['Swaps', 'Swaps🔁', 'cover'], ['Team', 'Team👥', 'Offer a shift']],
}
