// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    const ids = []
    for (const [name, skills] of [['Amara Obi', 'first aid'], ['Ben Novak', ''], ['Carmen Diaz', 'driving'], ['Dev Patel', 'food hygiene']]) ids.push((await api('/volunteers', 'POST', { name, email: name.split(' ')[0].toLowerCase() + '@example.test', skills })).id)
    for (const [event, role, d, start, end, needed, skill] of [['Saturday food bank', 'Front desk', 2, '10:00', '13:00', 3, ''], ['Saturday food bank', 'Kitchen', 2, '09:00', '12:00', 2, 'food hygiene'], ['Riverside clean-up', 'First aider', 5, '10:00', '14:00', 1, 'first aid'], ['Riverside clean-up', 'Litter team', 5, '10:00', '14:00', 6, '']]) await api('/slots', 'POST', { event, role, date: day(d), start, end, needed, skill })
    const slots = await api('/slots')
    const by = (role) => slots.find((s) => s.role === role).id
    for (const [role, i] of [['Front desk', 0], ['Front desk', 1], ['Kitchen', 3], ['First aider', 0], ['Litter team', 1], ['Litter team', 2]]) await api(`/slots/${by(role)}/book`, 'POST', { volunteerId: ids[i] })
  },
  screens: [['Rota', '/', 'Front desk'], ['Volunteers', 'Volunteers', 'Amara Obi'], ['Sign-up', '/?join', 'Lend a hand']],
}
