// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/walkers', 'POST', { name: 'Jess', about: 'Ex vet nurse. Patient with nervous dogs.', slots: '09:00, 12:30', days: '0,1,2,3,4,5,6', max_dogs: 4, price: 1500 })
    await api('/walkers', 'POST', { name: 'Kofi', about: 'Runs. For dogs with energy to lose.', slots: '07:30, 17:00', days: '1,2,3,4,5', max_dogs: 3, price: 1800 })
    const w = await api('/public/walkers')
    const r0 = await api('/round')
    for (const [i, [owner, dog, breed]] of [['Mara Quinn', 'Biscuit', 'Cockapoo'], ['Deniz Kaya', 'Juno', 'Whippet'], ['Sam Ferris', 'Moss', 'Border collie']].entries()) { const { token } = await api('/public/register', 'POST', { name: owner, email: `d${i}@example.test`, phone: '555 06' + i, address: `${i + 1} Park Rise` }); const v = await api('/public/me/' + token, 'POST', { action: 'dog', name: dog, breed, care: 'No treats with chicken', vet: 'Hill Vets 555 0199', vaccinated_until: '2030-01-01', off_lead: i === 1 }); await api(`/dogs/${v.dogs[0].id}/met`, 'POST', {}); const me = await api('/public/me/' + token); const jess = me.walkers.find((x) => x.name === 'Jess'); await api('/public/me/' + token, 'POST', { action: 'book', dog: v.dogs[0].id, walker: jess.id, date: jess.open[0].date, slot: jess.open[0].slot }) }
  },
  screens: [['Walkers', '/?walkers', 'Kofi'], ['Dogs', '/', 'Round']],
}
