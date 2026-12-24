// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/chargers')
    const next = new Date(Date.now() + 864e5).toISOString().slice(0, 10)
    for (const [i, name] of ['Priya Raman', 'Jonas Weber', 'Carla Mendes'].entries()) await api('/public/book', 'POST', { charger: d.chargers[i].id, date: next, start: `${10 + i}:00`, mins: 45, name, email: `d${i}@example.test` })
  },
  screens: [['Find', '/?find', 'Reserve a charger on your route'], ['Chargers', '/', 'Mill Lane driveway'], ['Sessions', 'Sessions', 'Priya Raman']],
}
