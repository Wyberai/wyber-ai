// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    for (const [title, client, other, area, stage, days] of [['Boundary dispute', 'Priya Shah', 'Hollis Estates', 'Property', 'active', 4], ['Unfair dismissal', 'Tom Alder', 'Brightwell Ltd', 'Employment', 'hearing', 12], ['Will and probate', 'Ines Moreau', '', 'Private client', 'intake', 25], ['Supply contract', 'Kofi Mensah', 'Orion Foods', 'Commercial', 'active', -2]]) {
      const { number } = await api('/matters', 'POST', { title, client, other, area })
      await api('/matters/' + number, 'PATCH', { stage })
      await api(`/matters/${number}/deadlines`, 'POST', { title: 'File statement', date: day(days), kind: 'filing' })
      await api(`/matters/${number}/time`, 'POST', { minutes: 50 + number * 17, note: 'Review papers' })
    }
    await api('/matters/1/bill', 'POST', {})
  },
  screens: [['Matters', '/', 'Boundary dispute'], ['Deadlines', 'Deadlines', 'File statement'], ['Billing', 'Billing', 'Unbilled']],
}
