// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, amount, monthly, paid] of [['Ada Mensah', 25000, false, true], ['Ben Okafor', 5000, true, true], ['Carla Ruiz', 100000, false, true], ['Dev Patel', 2500, true, false], ['Elsa Lind', 500000, false, true], ['Finn Hart', 15000, false, false]]) {
      const { id } = await api('/pledges', 'POST', { campaignId: 'c1', name, email: name.split(' ')[0].toLowerCase() + '@example.test', amount, monthly, message: 'Happy to help.' })
      if (paid) await api(`/pledges/${id}/gifts`, 'POST', { method: 'bank' })
    }
  },
  screens: [['Campaigns', '/', 'Winter meals'], ['Pledges', 'Pledges', 'Ada Mensah'], ['Public page', '/?give=winter', 'supporters']],
}
