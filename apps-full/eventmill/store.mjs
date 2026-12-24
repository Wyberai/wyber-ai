// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    for (const [title, client, roomId, guests, when, steps] of [['Okafor wedding', 'Ada Okafor', 'r1', 140, 4, 2], ['Product launch', 'Marek Zielinski', 'r2', 50, 6, 1], ['Summer supper club', 'Rosa Lima', 'r3', 70, 10, 0], ['Charity quiz night', 'Ben Carter', 'r1', 90, 13, 1]]) {
      const { id } = await api('/events', 'POST', { title, client, email: 'client@example.test', date: later(when), start: '18:00', finish: '23:00', roomId, guests })
      await api(`/events/${id}/items`, 'POST', { name: 'Supper', qty: guests, price: 3200 })
      for (const [time, what, who] of [['16:00', 'Suppliers arrive', 'Sam'], ['18:00', 'Doors', 'Front of house'], ['19:30', 'Food served', 'Kitchen']]) await api(`/events/${id}/cues`, 'POST', { time, what, who })
      if (!steps) continue
      await api(`/events/${id}/propose`, 'POST', {})
      if (steps < 2) continue
      const e = await api('/events/' + id)
      await api('/public/event/' + e.token, 'POST', { name: client, total: e.total })
      await api(`/events/${id}/pay`, 'POST', { amount: e.deposit })
    }
  },
  screens: [['Calendar', '/', 'Okafor wedding'], ['Money', 'Money', 'Owing'], ['Enquiry page', '/?enquire', 'Courtyard']],
}
