// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/settings', 'PATCH', { opens: '00:00', closes: '23:59' })
    const d = await api('/public/shop')
    const by = (n) => d.items.find((i) => i.name.startsWith(n)).id
    for (const [i, [name, house, street]] of [['Ada Obi', '14', 'Alder Road'], ['Liam Frost', 'Flat 2', 'Birch Close'], ['Mina Sol', '7', 'Cedar Street']].entries()) await api('/public/order', 'POST', { name, email: `k${i}@example.test`, phone: '555 07' + i, house, street, subs: i !== 1, over_age: true, items: i === 0 ? { [by('Semi')]: 2, [by('Sourdough')]: 1, [by('Free')]: 1 } : i === 1 ? { [by('Pale')]: 1, [by('Bananas')]: 2 } : { [by('Washing')]: 1, [by('Semi')]: 1 } })
  },
  screens: [['Shop', '/?shop', 'Sourdough loaf'], ['Orders', '/', 'CS101']],
}
