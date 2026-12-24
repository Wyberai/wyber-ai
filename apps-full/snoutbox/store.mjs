// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const p = await api('/public/plans')
    for (const [i, [pet, animal, size, avoid, owner]] of [['Biscuit', 'dog', 'small', 'chicken', 'Nina Holt'], ['Moose', 'dog', 'large', '', 'Omar Said'], ['Pickle', 'cat', 'small', 'fish', 'Petra Voss'], ['Juno', 'dog', 'medium', 'wheat, peanut', 'Quentin Roy']].entries()) await api('/public/join', 'POST', { plan: p.plans[i % 2].id, pet, animal, size, avoid, owner, email: `p${i}@example.test`, address: `${i + 2} Fern Close` })
    await api('/run', 'POST', {})
    const d = await api('/club')
    await api(`/boxes/${d.boxes[0].id}/paid`, 'POST', {})
  },
  screens: [['Sign up', '/?plans', 'Feast'], ['Packing', '/', 'Biscuit']],
}
