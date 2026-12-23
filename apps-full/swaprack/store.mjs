// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const people = []
    for (const [name, area] of [['Lena', 'Eastside'], ['Marco', 'Docks'], ['Noor', 'Hillview']]) people.push(await api('/public/join', 'POST', { name, email: name + '@example.test', area }))
    const items = [['Cord jacket', 'outerwear', 'M', 'good', '#8a5a2b'], ['Green knit', 'tops', 'S', 'as new', '#3f7a52'], ['Slip dress', 'dresses', '10', 'good', '#8a2f4f'], ['Canvas boots', 'shoes', '39', 'well loved', '#44566b'], ['Wool scarf', 'accessories', 'one', 'new with tags', '#c9812b'], ['Wide jeans', 'bottoms', '30', 'good', '#345b8c']]
    for (const [i, [title, category, size, condition, colour]] of items.entries()) await api('/public/me/' + people[i % 3].token, 'POST', { action: 'list', title, category, size, condition, colour, about: '' })
    const lena = await api('/public/me/' + people[0].token)
    await api('/public/me/' + people[0].token, 'POST', { action: 'offer', want: lena.rail.find((i) => i.title === 'Green knit').id, give: lena.items[0].id })
    const marco = await api('/public/me/' + people[1].token)
    await api('/public/me/' + people[1].token, 'POST', { action: 'report', item: marco.rail.find((i) => i.title === 'Slip dress').id, why: 'Looks like a shop listing' })
  },
  screens: [['Rail', '/?rail', 'Cord jacket'], ['Club', '/', 'Slip dress']],
}
