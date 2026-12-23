// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/shop')
    for (const [i, name] of ['Alicia Romero', 'Ben Achterberg', 'Yuki Sato'].entries()) await api('/public/book', 'POST', { name, email: `s${i}@example.test`, racquet: ['Blade 98', 'Pure Drive', 'Ezone 100'][i], string: d.strings.filter((s) => s.stage !== 'out')[i].id, mains: 50 + i * 2, crosses: 50, drop_date: d.today })
  },
  screens: [['Book', '/?shop', 'Racquets strung overnight'], ['Bench', '/', 'Alicia Romero'], ['Strings', 'Strings', 'Sets left']],
}
