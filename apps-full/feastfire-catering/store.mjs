// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/menus')
    const next = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
    const made = []
    for (const [i, name] of ['Hollis Wedding', 'Rowan & Co summer party', 'Fatima Okonjo'].entries()) made.push(await api('/public/enquire', 'POST', { menu: d.menus[i].id, date: next(6 + i), guests: 40 + i * 20, place: 'The Old Barn', name, email: `f${i}@example.test`, veg: 6 }))
    const diary = await api('/diary')
    await api(`/events/${diary.events[0].id}/quote`, 'POST', { travel: 8000 })
    await api('/public/event/' + made[0].token, 'POST', { action: 'accept' })
  },
  screens: [['Menus', '/?menus', 'Feed a crowd without cooking'], ['Diary', '/', 'Hollis Wedding'], ['Shopping', 'Shopping list', 'Amount']],
}
