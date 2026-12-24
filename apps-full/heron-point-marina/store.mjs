// Sample activity and screens for the store pictures. Boats and owners are made up.
export default {
  async demo(api) {
    for (const [i, owner, boat, length, draught] of [[0, 'W. Ahlgren', 'Sea Pink', 7.4, 1.1], [1, 'N. Deol', 'Kittiwake', 10.6, 1.6]]) await api('/public/boats', 'POST', { owner, boat, length, draught, term: 'Annual berth', phone: '07000 000000', email: `m${i}@example.test` })
    const d = await api('/office')
    const b = d.boats.find((x) => x.boat === 'Sea Pink')
    await api(`/boats/${b.id}`, 'POST', { what: 'offer', berth: b.fits[0], fee: 180000 })
  },
  screens: [['Site', '/', 'someone watching'], ['Boats', '/?admin', 'Sea Pink'], ['Pontoon', 'Pontoon', 'Crane diary']],
}
