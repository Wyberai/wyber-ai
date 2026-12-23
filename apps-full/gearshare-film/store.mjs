// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const kit = await api('/public/kit')
    for (const [i, name] of ['Juno Park', 'Elliot Shaw', 'Ana Ruiz'].entries()) {
      const { token } = await api('/public/join', 'POST', { name, email: `g${i}@example.test`, area: 'Eastside' })
      const hq = await api('/hq')
      await api(`/members/${hq.members.find((m) => m.name === name).id}/verify`, 'POST', {})
      await api('/public/me/' + token, 'POST', { action: 'ask', item: kit.items[i].id, starts: kit.today, ends: kit.today, purpose: ['Short film', 'Music video', 'Interview'][i] })
    }
  },
  screens: [['Kit', '/?kit', 'Production kit from people nearby'], ['Hires', '/', 'Juno Park'], ['Members', 'Members', 'Elliot Shaw']],
}
