// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const cooks = []
    for (const [name, area] of [['Amara', 'Elm Street'], ['Joon', 'Canal Side'], ['Rosa', 'The Terraces']]) cooks.push(await api('/public/apply', 'POST', { name, area, email: name + '@example.test', address: '12 Sample Road', registration: 'FR-100' }))
    const d = await api('/circle')
    for (const c of d.cooks) await api('/cooks/' + c.id, 'POST', { state: 'approved' })
    const { today } = await api('/public/feed')
    const next = new Date(Date.parse(today + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)
    for (const [i, [name, about, allergens, price]] of [['Jollof and chicken', 'Smoky rice, plantain', 'none', 900], ['Kimchi stew', 'With rice and egg', 'soy, egg, fish', 850], ['Aubergine parmigiana', 'Still bubbling', 'milk', 800]].entries()) await api('/public/cook/' + cooks[i].token, 'POST', { action: 'post', name, about, allergens, price, portions: 6, date: next, opens: '18:00', closes: '20:00' })
    const f = await api('/public/feed')
    await api('/public/reserve', 'POST', { meal: f.meals[0].id, qty: 2, name: 'Sam', email: 's@example.test' })
  },
  screens: [['Neighbour page', '/?eat', 'Kimchi stew'], ['Kitchens', '/', 'Amara']],
}
