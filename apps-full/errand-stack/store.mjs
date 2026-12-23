// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [what, shop, street, every] of [['Collect prescription', 'Chemist', 'High Street', 28], ['Return library books', 'Library', 'Church Lane', 0], ['Bread and eggs', 'Bakery', 'High Street', 7], ['Post the parcel', 'Post office', 'Station Road', 0]]) await api('/errands', 'POST', { what, shop, street, every })
    const d = await api('/errands')
    await api(`/errands/${d.errands[0].id}/claim`, 'POST', {})
  },
  screens: [['Round', '/', 'High Street'], ['All', 'All📋', 'New errand'], ['Order', 'Order🗺', 'The order you walk them']],
}
