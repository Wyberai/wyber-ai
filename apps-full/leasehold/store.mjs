// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const t = new Date(), iso = (d) => d.toLocaleDateString('en-CA')
    const first = iso(new Date(t.getFullYear(), t.getMonth() - 2, 1)), later = iso(new Date(t.getFullYear() + 1, t.getMonth(), 28)), soon = iso(new Date(t.getFullYear(), t.getMonth() + 1, 15))
    for (const [unitId, tenant, last, paid] of [['u1', 'Priya Shah', later, 3], ['u2', 'Tom Alder', later, 1], ['u4', 'Ines Moreau', soon, 3], ['u5', 'Kofi Mensah', later, 3]]) {
      const { id } = await api('/leases', 'POST', { unitId, tenant, email: tenant.split(' ')[0].toLowerCase() + '@example.test', first, last, rent: 130000, deposit: 130000 })
      for (let i = 1; i <= 2; i++) await api('/rent', 'POST', { month: iso(new Date(t.getFullYear(), t.getMonth() - 2 + i, 1)).slice(0, 7) })
      await api(`/leases/${id}/payments`, 'POST', { amount: 130000 * paid })
    }
    await api('/repairs', 'POST', { unitId: 'u2', title: 'Boiler not heating', urgency: 'urgent' })
    await api('/repairs', 'POST', { unitId: 'u4', title: 'Sticking window', urgency: 'routine' })
  },
  screens: [['Units', '/', 'Harbour Court'], ['Rent', 'Rent', 'Arrears'], ['Repairs', 'Repairs', 'Boiler']],
}
