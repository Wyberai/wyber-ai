// Sample activity and screens for the store pictures. Families are made up.
export default {
  async demo(api) {
    const { today } = await api('/public/company')
    const plus = (n) => { const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
    await api('/performers', 'POST', { name: 'Jo Sparkle', acts: ['Magic show', 'Bubble party', 'Face painting'], check_until: plus(400), insured_until: plus(400) })
    await api('/public/parties', 'POST', { act: 'Magic show', ages: 'Juniors', date: plus(12), time: '14:00', mins: 90, children: 24, child: 'Ruby', venue: 'Scout hut, Mill Lane', parent: 'Kate Moss-Ali', adult: true, phone: '07000 000000', email: 'r@example.test' })
  },
  screens: [['Site', '/', 'calm adult in charge'], ['Parties', '/?admin', 'Ruby'], ['Team', 'Team', 'Jo Sparkle']],
}
