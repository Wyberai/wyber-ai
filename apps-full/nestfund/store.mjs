// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const name of ['Asha', 'Ben', 'Carmen']) await api('/members', 'POST', { name, share: 1 })
    const { members, today } = await api('/home')
    const plus = (n) => new Date(Date.parse(today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    for (const [name, amount, days] of [['Rent', 186000, 0], ['Electricity', 9400, 0], ['Broadband', 4500, 6], ['Water', 3800, 12]]) await api('/bills', 'POST', { name, amount, due: plus(days), every: 1 })
    const { bills } = await api('/home')
    await api(`/bills/${bills.find((b) => b.name === 'Rent').id}/pay`, 'POST', { member: members[0].id })
    await api(`/bills/${bills.find((b) => b.name === 'Electricity').id}/pay`, 'POST', { member: members[1].id })
    await api('/pots', 'POST', { name: 'Holiday', goal: 200000 })
    const { pots } = await api('/home')
    await api(`/pots/${pots[0].id}/move`, 'POST', { member: members[2].id, amount: 75000, note: 'bonus' })
  },
  screens: [['Bills', '/', 'Electricity'], ['Balances', 'Balances', 'To square up'], ['Pots', 'Pots', 'Holiday']],
}
