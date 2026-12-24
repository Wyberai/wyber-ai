// Sample activity and screens for the store pictures. Pupils are made up.
export default {
  async demo(api) {
    for (const [i, name, gear] of [[0, 'Ola Petrov', 'Manual'], [1, 'Ben Carver', 'Automatic']]) {
      const { token } = await api('/public/pupils', 'POST', { name, gear, email: `d${i}@example.test`, phone: '07000 000000', licence: 'SAMPLE123' })
      const me = await api('/public/pupil/' + token)
      await api('/public/pupil/' + token, 'POST', { what: 'book', date: me.free[i].date, hour: me.free[i].hour })
    }
  },
  screens: [['Site', '/', 'dreading the next lesson'], ['Diary', '/?admin', 'Ola Petrov'], ['Pupils', 'Pupils', 'Ben Carver']],
}
