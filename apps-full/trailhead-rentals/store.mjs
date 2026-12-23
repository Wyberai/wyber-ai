// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const c = await api('/counter')
    const later = (n) => new Date(Date.parse(c.today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    const by = (n) => c.kits.find((k) => k.name === n).id
    for (const [name, start, finish, items] of [['Ari Vale', 0, 2, [['Two person tent', 1], ['Down sleeping bag', 2]]], ['Bo Kite', 0, 1, [['Kayak and paddle', 2]]], ['Cy Moor', 3, 9, [['65 L backpack', 1], ['Canister stove', 1]]]]) await api('/public/reserve', 'POST', { name, email: 'x@example.test', phone: '555 0100', start: later(start), finish: later(finish), items: items.map(([n, qty]) => ({ kit: by(n), qty })) })
    const d = await api('/counter')
    await api(`/hires/${d.hires[0].id}/out`, 'POST', {})
    await api('/units/' + d.units.find((u) => u.tag === 'STV-5').id, 'POST', { state: 'repair', note: 'Valve sticking' })
  },
  screens: [['Hire gear', '/?gear', 'Two person tent'], ['Counter', '/', 'Out on the hill'], ['Gear wall', 'Gear', 'STV-5']],
}
