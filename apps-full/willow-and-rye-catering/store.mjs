// Sample activity and screens for the store pictures. Customers are made up.
export default {
  async demo(api) {
    const { earliest } = await api('/public/kitchen')
    for (const [i, name, occasion, style, heads] of [[0, 'Nadia Karim', 'Wedding feast', 'Staffed', 80], [1, 'Owen Price', 'Office platters', 'Delivered', 20]]) await api('/public/events', 'POST', { name, occasion, style, heads, veg: 6, date: earliest, place: 'The Old Barn', allergies: i ? '' : 'One nut allergy', phone: '07000 000000', email: `h${i}@example.test` })
  },
  screens: [['Site', '/', 'ask about afterwards'], ['Events', '/?admin', 'Nadia Karim'], ['Dishes', 'Dishes', 'Slow lamb shoulder']],
}
