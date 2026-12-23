// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)
    for (const [name, room, every, last] of [['Monstera', 'Living room', 7, 14], ['Peace lily', 'Bedroom', 5, 6], ['Basil', 'Kitchen', 2, 1], ['Snake plant', 'Hall', 21, 3]]) await api('/plants', 'POST', { name, room, every, last: ago(last) })
    await api('/minders', 'POST', { name: 'Next door', from: ago(0), to: ago(-10) })
  },
  screens: [['Water', '/', 'Monstera'], ['Add', 'Add＋', 'Add a plant'], ['Away', 'Away🧳', 'Going away']],
}
