// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/shows')
    for (const [i, name] of ['Edith Warner', 'Felix Adeyemi', 'Rosalind Cho', 'Bram Visser'].entries()) await api('/public/reserve', 'POST', { show: d.shows[0].id, count: 2 + (i % 3), concessions: i % 2, name, email: `t${i}@example.test` })
    const box = await api('/box')
    await api(`/orders/${box.current.orders[0].id}/pay`, 'POST', {})
  },
  screens: [['Shows', '/?shows', 'Community theatre, best seats first'], ['Box office', '/', 'Edith Warner'], ['Performances', 'Performances', 'Seats left']],
}
