// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/settings', 'PATCH', { openDays: '0,1,2,3,4,5,6' })
    const d = await api('/public/counter')
    const beef = d.batches.find((b) => b.code === 'BF-14'), cheese = d.batches.find((b) => b.code === 'CH-31')
    for (const [i, name] of ['Martha Quill', 'Devon Price', 'Lucia Marino'].entries()) await api('/public/order', 'POST', { name, email: `f${i}@example.test`, collect: d.days[3], items: { [beef.cuts[i].id]: 1 + (i % 2), [cheese.cuts[0].id]: 1 } })
  },
  screens: [['Shop', '/?counter', 'Meat and dairy with a name'], ['Orders', '/', 'Martha Quill'], ['Batches', 'Batches', 'LB-07']],
}
