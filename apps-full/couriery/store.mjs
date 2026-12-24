// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/riders', 'POST', { name: 'Kofi', vehicle: 'Bike', capacity: 15000 })
    await api('/riders', 'POST', { name: 'Marta', vehicle: 'Van', capacity: 600000 })
    const { riders } = await api('/board')
    const jobs = [['12 Mill Lane', 'City Lab', 1200, true], ['Print shop, High St', 'Town Hall', 4000, false], ['Bakery, Dock Rd', 'Hotel Meridian', 9000, false], ['Florist, Elm St', '8 Orchard Close', 800, false]]
    for (const [i, [pickup, dropoff, grams, urgent]] of jobs.entries()) {
      const { number } = await api('/runs', 'POST', { pickup, dropoff, contact: 'Desk', email: 'desk@example.test', zones: 2, grams, urgent })
      if (i < 3) await api(`/runs/${number}/assign`, 'POST', { rider: riders[i % 2].id })
      if (i === 0) await api(`/runs/${number}/collect`, 'POST', {})
    }
  },
  screens: [['Board', '/', 'City Lab'], ['Booking', '/?book', 'Book a collection']],
}
