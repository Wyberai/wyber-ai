// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, subject, priority, topic, message] of [['Priya Shah', 'Cannot sign in on my phone', 'high', 'Accounts', 'The button does nothing when I tap it.'], ['Tom Alder', 'Invoice shows the old address', 'normal', 'Billing', 'We moved last month.'], ['Ines Moreau', 'Export is missing a column', 'low', 'Reports', 'The date column is not there.'], ['Kofi Mensah', 'Site is down for our team', 'urgent', 'Outage', 'Nobody can open it.']]) {
      const { number } = await api('/tickets', 'POST', { name, subject, priority, topic, message, email: name.toLowerCase().replace(' ', '.') + '@example.test' })
      if (priority === 'normal') await api(`/tickets/${number}/reply`, 'POST', { body: 'Thanks Tom. I have updated the address on your account.' })
    }
  },
  screens: [['Tickets', '/', 'Cannot sign in'], ['Reports', 'Reports', 'Hours to first reply'], ['Customer help page', '/?help', 'How can we help']],
}
