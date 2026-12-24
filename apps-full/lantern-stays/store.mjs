// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/rooms')
    const at = (n) => new Date(Date.parse(d.today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    const stays = []
    for (const [i, [room, from, to, name, message]] of [['Loft', 2, 4, 'Ines Vale', 'Is there parking?'], ['Barn', 5, 8, 'Owen Pratt', 'We bring a dog.'], ['Garden room', 3, 6, 'Mara Quill', ''], ['Snug', 1, 2, 'Theo Ash', 'Late arrival, about 10pm.']].entries()) stays.push(await api('/public/enquire', 'POST', { room: d.rooms.find((r) => r.name === room).id, arrive: at(from), leave: at(to), guests: 1, name, email: `l${i}@example.test`, message }))
    const desk = await api('/desk')
    for (const n of ['Owen Pratt', 'Mara Quill']) await api('/stays/' + desk.stays.find((s) => s.name === n).id, 'POST', { message: 'Happy to have you.' })
    await api('/public/stay/' + stays[1].token, 'POST', { action: 'confirm' })
    await api('/block', 'POST', { room: d.rooms.find((r) => r.name === 'Loft').id, arrive: at(8), leave: at(11), why: 'Roof repair' })
  },
  screens: [['Rooms', '/?rooms', 'Garden room'], ['Desk', '/', 'Is there parking']],
}
