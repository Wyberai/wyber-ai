// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const name of ['Amara Obi', 'Felix Grant', 'Mina Park']) await api('/members', 'POST', { name, email: name.split(' ')[0].toLowerCase() + '@example.test' })
    const members = await api('/members')
    const { today } = await api('/shelf')
    for (const [i, item] of ['drill', 'tent', 'urn'].entries()) {
      const { id } = await api('/loans', 'POST', { item, member: members[i].id, start: today })
      if (i < 2) await api(`/loans/${id}/lend`, 'POST', {})
    }
  },
  screens: [['Shelf', '/', 'Cordless drill'], ['Members', 'Members', 'Amara Obi'], ['Public list', '/?shelf', 'Projector']],
}
