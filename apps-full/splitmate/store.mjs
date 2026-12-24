// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/trips', 'POST', { name: 'Coast weekend', mates: ['Alex', 'Bea', 'Chidi', 'Dan'] })
    const [t] = (await api('/trips')).trips
    const all = Object.fromEntries(t.mates.map((m) => [m.id, 1]))
    for (const [what, cents, i] of [['Cottage', 42000, 0], ['Food shop', 8640, 1], ['Boat hire', 6000, 2]]) await api(`/trips/${t.id}/costs`, 'POST', { what, cents, paid_by: t.mates[i].id, shares: all })
  },
  screens: [['Trip', '/', 'Cottage'], ['Trips', 'Trips🚐', 'New trip'], ['Me', 'Me⚙', 'home screen']],
}
