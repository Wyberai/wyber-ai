// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [wall, name, colour, grade] of [['The Slab', 'Tiptoe', 'Green', 1], ['The Slab', 'Long Reach', 'Blue', 3], ['The Cave', 'Bat Hang', 'Red', 4], ['The Cave', 'Crimpy', 'Yellow', 2]]) await api('/routes', 'POST', { wall, name, colour, grade })
    const d = await api('/climb')
    const by = (n) => d.routes.find((r) => r.name === n).id
    await api(`/routes/${by('Tiptoe')}/go`, 'POST', { tries: 1, sent: true })
    await api(`/routes/${by('Crimpy')}/go`, 'POST', { tries: 3, sent: true })
    await api(`/routes/${by('Bat Hang')}/go`, 'POST', { tries: 4, note: 'Heel hook at the lip' })
  },
  screens: [['Wall', '/', 'Bat Hang'], ['Progress', 'Progress📈', 'Grade pyramid'], ['Setting', 'Setting🔩', 'Wall reset']],
}
