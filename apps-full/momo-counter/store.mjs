// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const m = await api('/public/menu')
    for (const [i, name] of ['Asha', 'Ben', 'Mira', 'Kiran'].entries()) await api('/counter', 'POST', { name, lines: [{ plate: m.plates[i % 4].id, qty: 1 + (i % 2), sauce: m.sauces[i % 3] }] })
    const k = await api('/kitchen')
    await api(`/tickets/${k.tickets[0].id}/next`, 'POST', {})
    await api(`/tickets/${k.tickets[0].id}/next`, 'POST', {})
    await api(`/tickets/${k.tickets[1].id}/next`, 'POST', {})
    await api(`/tickets/${k.tickets[0].id}/paid`, 'POST', {})
  },
  screens: [['Menu', '/?menu', 'Jhol momo'], ['Kitchen', '/', 'Mira']],
}
