// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [i, name] of ['Ola Nowak', 'Kenji Mori', 'Amara Diallo'].entries()) {
      const { token } = await api('/public/join', 'POST', { name, email: `l${i}@example.test`, speaks: ['Polish', 'Japanese', 'French'][i], learning: 'Spanish' })
      const d = await api('/public/me/' + token)
      await api('/public/me/' + token, 'POST', { action: 'sit', table: d.tables[i === 2 ? 1 : 0].id, date: d.tables[i === 2 ? 1 : 0].meetings[0].date })
    }
  },
  screens: [['Tables', '/?tables', 'Practise over coffee'], ['Organise', '/', 'Ola Nowak'], ['Members', 'Members', 'Kenji Mori']],
}
