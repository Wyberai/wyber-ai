// Sample activity and screens for the store pictures. Clients are made up.
export default {
  async demo(api) {
    for (const [i, client, address, room] of [[0, 'S. Whittaker', '8 Cope Street', 'Living room'], [1, 'O. Balogun', '2 Ferry Court', 'Bedroom']]) {
      const s = await api('/public/studio')
      await api('/public/rooms', 'POST', { client, address, room, love: 'The green armchair from Gran.', budget: 300000, visit: s.visits[0], email: `i${i}@example.test` })
    }
    const r = (await api('/office')).rooms[0]
    await api(`/rooms/${r.id}`, 'POST', { what: 'mood', mood: 'Warm and low, built round the chair.', colours: '#2a6f5b #c96f4a #e7d9c4' })
    await api(`/rooms/${r.id}`, 'POST', { what: 'item', name: 'Green armchair', keep: true })
    await api(`/rooms/${r.id}`, 'POST', { what: 'item', name: 'Wool rug', supplier: 'Loom shop', price: 42000 })
  },
  screens: [['Site', '/', 'you live there'], ['Rooms', '/?admin', 'Cope Street'], ['Orders', 'Orders', 'Nothing on order']],
}
