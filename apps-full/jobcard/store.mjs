// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const date = new Date().toLocaleDateString('en-CA')
    const { user } = await api('/me')
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    for (const [customer, address, task, time, act] of [['Mrs Adeyemi', '14 Larch Road', 'Boiler losing pressure', '08:30', 'done'], ['The Corner Cafe', '2 Market Street', 'No hot water', '10:30', 'on'], ['J. Novak', '77 Mill Lane', 'Annual service', '13:00', ''], ['Hill School', 'Upper Way', 'Radiator leaking', '15:00', '']]) {
      const { number } = await api('/jobs', 'POST', { customer, address, task, date, time, minutes: 90, techId: user.id, phone: '0100 000000' })
      if (!act) continue
      await api(`/jobs/${number}/step`, 'POST', { action: 'arrive' })
      await api(`/jobs/${number}/step`, 'POST', { action: 'part', partId: 'p3', qty: 2 })
      if (act === 'done') { await api(`/jobs/${number}/step`, 'POST', { action: 'finish', findings: 'Replaced seals', signature: png, signedBy: customer }); await api(`/jobs/${number}/invoice`, 'POST', {}) }
    }
  },
  screens: [['The day', '/', 'Larch Road'], ['All jobs', 'All jobs', 'INV-'], ['Parts', 'Parts', 'Thermostat']],
}
