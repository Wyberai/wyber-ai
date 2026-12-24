// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
    await api('/gear', 'POST', { name: 'Regulator set', serviced: day(200), months: 12 })
    await api('/gear', 'POST', { name: 'Cylinder visual', serviced: day(400), months: 12 })
    await api('/gear', 'POST', { name: 'Mask and fins' })
    await api('/checks', 'POST', { site: 'North wall', mix: 32 })
  },
  screens: [['Checks', '/', 'North wall'], ['Kit', 'Kit🧰', 'Add kit'], ['Me', 'Me⚙', 'home screen']],
}
