// Sample activity and screens for the store pictures. The acts are made up.
const screens = [['Line-up', '/', 'Paper Kites'], ['Group', 'Group🧑‍🤝‍🧑', 'friends'], ['Plan', '/', 'Line-up']]
export default {
  async demo(api) {
    const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
    for (const [name, stage, from, to] of [['Paper Kites Club', 'Meadow', '18:00', '19:00'], ['The Low Tides', 'Barn', '18:45', '19:45'], ['Marigold Static', 'Meadow', '20:00', '21:15'], ['DJ Lantern', 'Barn', '23:30', '01:00']]) await api('/acts', 'POST', { name, stage, date, from, to })
    const a = (await api('/public/join', 'POST', { name: 'Kai' })).token
    const b = (await api('/public/join', 'POST', { name: 'Ines' })).token
    const d = await api('/lineup')
    for (const [t, i, what] of [[a, 0, 'must'], [a, 1, 'want'], [b, 0, 'want'], [b, 2, 'must']]) await api(`/public/friend/${t}`, 'POST', { act: d.acts[i].id, what })
    screens[2][1] = `/?f=${a}`
  },
  screens,
}
