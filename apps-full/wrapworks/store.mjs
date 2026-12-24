// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/shop')
    const arrive = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10)
    for (const [i, name] of ['Bea Lockwood', 'Samir Patel', 'Ines Duarte'].entries()) await api('/public/order', 'POST', { service: d.services[i].id, paper: d.papers.filter((p) => p.kind === 'paper')[i].id, ribbon: d.papers.filter((p) => p.kind === 'ribbon')[i].id, name, email: `g${i}@example.test`, to_name: ['Gran', 'Theo', 'Aunt Rosa'][i], to_address: '5 Sample Terrace', arrive, message: 'Happy birthday!' })
  },
  screens: [['Order', '/?order', 'Gifts wrapped and posted'], ['Bench', '/', 'Bea Lockwood'], ['Stock', 'Paper and sizes', 'Midnight stars']],
}
