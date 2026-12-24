// Sample activity and screens for the store pictures. Families are made up.
export default {
  async demo(api) {
    const { today } = await api('/club')
    const born = `${Number(today.slice(0, 4)) - 7}-05-01`
    for (const [i, child, parent] of [[0, 'Milo Grant', 'Sara Grant'], [1, 'Asha Patel', 'Dev Patel']]) {
      const r = await api('/public/interest', 'POST', { child, parent, born, school: 'Elm Park Primary', days: ['Mon', 'Wed', 'Fri'], phone: '07000 000000', email: `p${i}@example.test` })
      await api(`/public/family/${r.token}`, 'POST', { what: 'form', medical: i ? 'none' : 'Inhaler in bag', collectors: parent, password: 'conker' })
    }
    for (const c of (await api('/club')).children) await api(`/children/${c.id}`, 'POST', { what: 'place' })
  },
  screens: [['Site', '/', 'then mud'], ['Register', '/?admin', 'Register'], ['Children', 'Children', 'Milo Grant']],
}
