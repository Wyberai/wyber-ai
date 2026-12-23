// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const join = (name, role, t, capacity) => api('/public/join', 'POST', { name, role, topics: t, capacity, email: name.split(' ')[0].toLowerCase() + '@example.test', about: 'Happy to talk things through.' })
    await join('Helen Oduya', 'mentor', 'careers, management', 2); await join('Marc Feld', 'mentor', 'starting a business, finance', 1)
    await join('Sana Iqbal', 'mentee', 'careers', 1); await join('Theo Brandt', 'mentee', 'finance, starting a business', 1); await join('Uma Raj', 'mentee', 'management', 1)
    const d = await api('/programme')
    const by = (n) => d.members.find((m) => m.name.startsWith(n))
    await api('/pairs', 'POST', { mentee: by('Sana').id, mentor: by('Helen').id })
    await api('/pairs', 'POST', { mentee: by('Theo').id, mentor: by('Marc').id })
    const p = (await api(`/public/me/${by('Sana').token}`)).pairs[0]
    await api(`/public/me/${by('Sana').token}`, 'POST', { pair: p.id, action: 'meeting', date: d.today, minutes: 60, note: 'Planned next steps' })
  },
  screens: [['Pairs', '/', 'Helen Oduya'], ['People', 'People', 'Theo Brandt']],
}
