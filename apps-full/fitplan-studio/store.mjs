// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const name of ['Dana Reyes', 'Kwame Mensah', 'Lotte Brandt']) await api('/clients', 'POST', { name, email: name.split(' ')[0].toLowerCase() + '@example.test', goal: 'Stronger' })
    const { clients } = await api('/studio')
    const day = { name: 'Lower', exercises: [{ name: 'Back squat', sets: 3, reps: 5 }] }
    for (const [i, c] of clients.slice(0, 2).entries()) {
      await api(`/public/me/${c.token}`, 'POST', { answers: [false, false, false, false, false, false] })
      const { id } = await api('/programmes', 'POST', { client: c.id, name: 'Base strength', weeks: 6, days: i ? [day, { ...day, name: 'Upper' }] : [day] })
      await api(`/programmes/${id}/start`, 'POST', {})
      await api(`/public/me/${c.token}`, 'POST', { programme: id, day: 0, effort: 7, sets: [{ exercise: 'Back squat', kg: 60, reps: 5 }] })
    }
  },
  screens: [['Clients', '/', 'Dana Reyes']],
}
