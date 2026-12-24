// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/book')
    for (const [i, name] of ['Winnie Castle', 'Hugo Lamb', 'Saoirse Kelly'].entries()) await api('/public/order', 'POST', { pattern: d.patterns[i].id, yarn: d.yarns.find((y) => y.colour === 'Oatmeal').id, name, email: `k${i}@example.test`, chest: 96 + i * 4, length: 62, sleeve: 58 })
    const s = await api('/studio')
    await api(`/orders/${s.orders[0].id}/pay`, 'POST', { amount: s.orders[0].deposit })
    await api(`/orders/${s.orders[0].id}/assign`, 'POST', { knitter: s.knitters[0].id })
    await api('/public/knitter/' + s.knitters[0].token, 'POST', { order: s.orders[0].id, progress: 45 })
  },
  screens: [['Order', '/?book', 'Hand knits made to order'], ['Order book', '/', 'Winnie Castle'], ['Yarn and knitters', 'Yarn and knitters', 'Brenda']],
}
