// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    for (const [i, name, kind, cover, detail] of [[0, 'Nia Holloway', 'Family recipes', 'Cloth', 'Gran\'s loose cards, to be kept in order.'], [1, 'Theo Brandt', 'Thesis binding', 'Leather', 'Two copies for submission.']]) await api('/public/projects', 'POST', { name, kind, cover, detail, copies: i + 1, pages: 120, lettering: '', email: `b${i}@example.test` })
    const p = (await api('/bench')).projects.find((x) => x.name === 'Nia Holloway')
    await api(`/projects/${p.id}`, 'POST', { what: 'quote', price: 14500, hours: 9, sample: 'Green linen over boards, sewn on tapes.' })
  },
  screens: [['Site', '/', 'sewn and covered'], ['Projects', '/?admin', 'Nia Holloway']],
}
