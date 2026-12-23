// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/spots', 'POST', { name: 'North Point', min_cm: 80, max_cm: 250, min_period: 10, offshore: 'E', tide: 'mid', hazards: 'Rocks on the inside at low tide' })
    await api('/spots', 'POST', { name: 'Town Beach', min_cm: 40, max_cm: 180, min_period: 7, offshore: 'NE', tide: 'any' })
    const d = await api('/surf')
    const by = (n) => d.spots.find((s) => s.name === n).id
    await api(`/spots/${by('North Point')}/check`, 'POST', { cm: 140, period: 12, wind: 'E', knots: 8, tide: 'mid', call: 'Clean sets, go early' })
    await api(`/spots/${by('Town Beach')}/check`, 'POST', { cm: 90, period: 6, wind: 'W', knots: 16, tide: 'high' })
    await api(`/spots/${by('North Point')}/going`, 'POST', {})
    await api(`/spots/${by('Town Beach')}/surfed`, 'POST', { minutes: 75, stars: 3, note: 'Small and fun' })
  },
  screens: [['Call', '/', 'North Point'], ['Log', 'Log📒', 'Log a session'], ['Spots', 'Spots📍', 'Add a spot']],
}
