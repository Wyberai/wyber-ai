// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/trips')
    for (const [i, name] of ['Gwen Ashby', 'Rafael Costa', 'Yuki Tanaka'].entries()) { const { token } = await api('/public/book', 'POST', { trip: d.trips[i === 2 ? 1 : 0].id, seats: 2 + i, name, email: `s${i}@example.test`, phone: '555 70' + i }); await api('/public/booking/' + token, 'POST', { action: 'person', name, age: 34 + i, contact: 'Home 555 0100', waiver: true }) }
  },
  screens: [['Trips', '/?sail', 'Days on the water'], ['Harbour', '/', 'Gwen Ashby'], ['Plan trips', 'Plan trips', 'Kittiwake']],
}
