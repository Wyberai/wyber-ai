// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const { blocks } = await api('/proposals')
    for (const [i, [title, client, price]] of [['Website rebuild', 'Alder & Co', 840000], ['Brand refresh', 'Northstar Foods', 520000], ['Booking system', 'Cedar Dental', 1260000]].entries()) {
      const { id } = await api('/proposals', 'POST', { title, client, email: 'client@example.test', valid: 30, sections: blocks.map((b) => ({ title: b.title, body: b.body })), items: [{ name: 'Delivery', qty: 1, price, optional: false }, { name: 'Care plan, per month', qty: 6, price: 15000, optional: true }] })
      if (i < 2) await api(`/proposals/${id}/submit`, 'POST', {})
      if (i === 0) await api(`/proposals/${id}/review`, 'POST', { ok: true })
    }
  },
  screens: [['Proposals', '/', 'Website rebuild'], ['Library', 'Library', 'How we work']],
}
