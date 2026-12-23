// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const names = ['Iris Bell', 'Jon Abara', 'Mai Tran', 'Otto Berg', 'Pia Rossi', 'Raj Iyer', 'Sol Marsh', 'Tess Kane']
    for (const name of names) await api('/waiting', 'POST', { name, email: name.split(' ')[0].toLowerCase() + '@example.test' })
    for (let i = 1; i <= 6; i++) {
      const code = 'P' + String(i).padStart(2, '0')
      await api(`/plots/${code}/offer`, 'POST', {})
      const { offers } = await api('/site')
      const token = (await api('/outbox')).find((m) => m.recipient.startsWith(offers.find((o) => o.plot === code).name.split(' ')[0].toLowerCase()) && m.body.includes('Answer by')).body.match(/\?me=([\w-]+)/)[1]
      await api(`/public/me/${token}`, 'POST', { accept: true })
    }
    await api('/plots/P04/inspect', 'POST', { care: 'poor', note: 'Brambles over the path' })
    await api('/plots/P07/offer', 'POST', {})
  },
  screens: [['Plots', '/', 'Waiting list'], ['Rent', 'Rent', 'Iris Bell'], ['Application', '/?apply', 'Join the waiting list']],
}
