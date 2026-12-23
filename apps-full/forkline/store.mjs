// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/settings', 'PATCH', { opens: '00:00', closes: '23:50', perSlot: '20' })
    const { menu, slots } = await api('/public/menu?count=3&prep=20')
    for (const [i, name] of ['Ana', 'Ben', 'Cho', 'Dev', 'Eve'].entries()) await api('/public/order', 'POST', { name, email: 'x@example.test', slot: slots[Math.min(i, slots.length - 1)].slot, items: [{ dish: menu[i % menu.length].id, qty: 2 }, { dish: menu[(i + 1) % menu.length].id, qty: 1 }] })
    const k = await api('/kitchen')
    await api(`/orders/${k.orders[0].id}/advance`, 'POST', {}); await api(`/orders/${k.orders[0].id}/advance`, 'POST', {}); await api(`/orders/${k.orders[1].id}/advance`, 'POST', {})
  },
  screens: [['Order ahead', '/?shop', 'Smoked chicken bowl'], ['Kitchen', '/', 'Kitchen']],
}
