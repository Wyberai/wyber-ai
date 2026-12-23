// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, planId, paid, trial] of [['Noor Hassan', 'p3', true], ['Piotr Wolski', 'p1', true], ['Lucía Ferrer', 'p2', true], ['Sam Adeleke', 'p1', false, true], ['Ida Brandt', 'p1', false]]) {
      const { number } = await api('/members', 'POST', { name, email: name.split(' ')[0].toLowerCase().normalize('NFD').replace(/[^a-z]/g, '') + '@example.test', planId, trial: !!trial })
      if (!paid) continue
      await api(`/members/${number}/pay`, 'POST', { method: 'card' })
      await api('/checkin', 'POST', { code: (await api('/members/' + number)).code })
    }
  },
  screens: [['Door', '/', 'Scan or type'], ['Members', 'Members', 'Noor Hassan'], ['Health', 'Health', 'Worth a month'], ['Join page', '/?join', 'Quarterly']],
}
