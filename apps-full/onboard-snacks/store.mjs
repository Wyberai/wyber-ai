// Sample activity and screens for the store pictures.
const screens = [['Orders', '/', 'Seat B 24'], ['Trolley', 'Trolley🛒', 'Out now'], ['Passenger', '/', 'Order to my seat']]
export default {
  async demo(api) {
    const d = await api('/trolley')
    await api('/trips', 'POST', { service: '07:12 to the coast', loads: Object.fromEntries(d.menu.map((m) => [m.id, 12])) })
    await api('/orders', 'POST', { seat: 'B 24', items: [{ id: d.menu[1].id, qty: 2 }, { id: d.menu[4].id, qty: 1 }] })
    await api('/orders', 'POST', { seat: 'D 7', items: [{ id: d.menu[0].id, qty: 1 }] })
    screens[2][1] = `/?menu=${(await api('/trolley')).trip.code}`
  },
  screens,
}
