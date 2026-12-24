// Sample activity and screens for the store pictures. Couples are made up.
export default {
  async demo(api) {
    const v = await api('/public/venue')
    for (const [i, couple, guests] of [[0, 'Robin and Jess', 110], [1, 'Amara and Theo', 70]]) {
      const d = await api('/public/dates?package=' + v.packages[i].id)
      await api('/public/weddings', 'POST', { package: v.packages[i].id, date: d.dates[i * 3], couple, guests, email: `c${i}@example.test`, phone: '07000 000000' })
    }
    const b = await api('/book')
    await api(`/weddings/${b.weddings[0].id}/confirm`, 'POST', {})
  },
  screens: [['Site', '/', 'one couple a weekend'], ['Dates', '/?admin', 'Robin and Jess'], ['Money', 'Money', 'Balance']],
}
