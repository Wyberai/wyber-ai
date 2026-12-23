// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/teas')
    for (const [i, name] of ['Imogen Vale', 'Ravi Kapoor', 'Sanne de Wit'].entries()) await api('/public/order', 'POST', { name, email: `t${i}@example.test`, address: '1 Sample Lane', every: i === 1 ? 4 : 0, items: [{ tea: d.teas[i].id, grams: 100, qty: 1 }, { tea: d.teas[(i + 1) % 4].id, grams: 50, qty: 1 }] })
    const c = await api('/counter')
    await api(`/orders/${c.orders[0].id}/paid`, 'POST', {})
  },
  screens: [['Shop', '/?shop', 'Leaf tea with tasting notes'], ['Orders', '/', 'Imogen Vale'], ['Stock', 'Stock', 'best before']],
}
