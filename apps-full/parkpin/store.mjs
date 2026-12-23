// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const car = (await api('/garage')).vehicles[0].id
    await api('/spots', 'POST', { vehicle: car, place: 'Riverside car park', minutes: 120, cost: 450 })
    await api('/spots', 'POST', { vehicle: car, place: 'Station car park', level: 'Level 3', note: 'By the lift', minutes: 90, cost: 600 })
  },
  screens: [['Find', '/', 'Station car park'], ['Park', 'Park🅿', 'Pin it'], ['History', 'History🧾', 'Where you park most']],
}
