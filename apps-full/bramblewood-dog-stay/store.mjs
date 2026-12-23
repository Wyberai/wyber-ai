// Sample activity and screens for the store pictures. Dogs are made up.
export default {
  async demo(api) {
    const on = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
    const tokens = []
    for (const [i, dog, owner, size] of [[0, 'Pickle', 'A. Moss', 'Small'], [1, 'Juno', 'R. Bell', 'Large'], [2, 'Otis', 'M. Tan', 'Medium']]) {
      const f = await api('/public/house')
      tokens.push((await api('/public/dogs', 'POST', { dog, owner, size, meet: f.meets[0], food: 'Two meals, short walk before bed.', vet: 'Hill Road Vets', phone: '07000 000000', email: `d${i}@example.test` })).token)
    }
    const d = await api('/home')
    for (const x of d.dogs.slice(1)) await api(`/dogs/${x.id}`, 'POST', { what: 'welcome', vaccinated: on(200) })
    for (const t of tokens.slice(0, 2)) await api('/public/dog/' + t, 'POST', { what: 'ask', kind: 'stay', arrive: on(5), leave: on(9) })
  },
  screens: [['Site', '/', 'big garden'], ['House', '/?admin', 'Pickle'], ['Dogs', 'Dogs', 'Otis']],
}
