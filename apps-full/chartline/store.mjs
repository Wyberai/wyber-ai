// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const date = new Date().toLocaleDateString('en-CA')
    const { user } = await api('/me')
    const ids = []
    for (const [patient, typeId, time, reason] of [['Grace Kim', 't1', '09:00', 'Cough'], ['Oscar Lindqvist', 't3', '09:20', 'Fasting bloods'], ['Fatima Noor', 't2', '09:40', 'Review'], ['Daniel Reyes', 't1', '17:00', 'Knee pain'], ['Mina Sato', 't1', '17:20', 'Repeat prescription']]) ids.push((await api('/appts', 'POST', { patient, dob: '1985-04-12', providerId: user.id, typeId, date, time, reason })).id)
    for (const id of ids.slice(0, 3)) await api(`/appts/${id}/move`, 'POST', { action: 'arrive' })
    await api(`/appts/${ids[0]}/move`, 'POST', { action: 'room', roomId: 'r1' })
  },
  screens: [['The day', '/', 'Grace Kim'], ['Numbers', 'Numbers', 'Average wait'], ['Waiting-room screen', '/?display', 'Room 1']],
}
