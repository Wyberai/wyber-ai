// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/waters', 'POST', { name: 'Mill Pool', rules: 'Barbless hooks only' })
    const d = await api('/log')
    for (const [species, grams, bait, time, released] of [['tench', 2100, 'sweetcorn', '06:10', true], ['roach', 320, 'maggot', '07:45', true], ['perch', 640, 'worm', '19:20', false], ['tench', 1650, 'sweetcorn', '06:55', true]]) await api('/catches', 'POST', { water: d.waters[0].id, species, grams, bait, time, released, weather: 'Overcast', degrees: 14 })
  },
  screens: [['Log', '/', 'Log a catch'], ['What works', 'What works🪱', 'Biggest of each'], ['Waters', 'Waters🌊', 'Mill Pool']],
}
