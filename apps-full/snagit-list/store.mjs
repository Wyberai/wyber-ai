// Sample activity and screens for the store pictures.
const screens = [['Log', '/', 'Log a fault'], ['List', 'List📋', 'closed'], ['Trade', '/', 'Mark fixed']]
export default {
  async demo(api) {
    await api('/sites', 'POST', { name: 'Plot 4' })
    await api('/trades', 'POST', { name: 'Kerr Joinery' })
    const d = await api('/walk')
    for (const [room, what, urgent] of [['Kitchen', 'Worktop joint open', false], ['Bathroom', 'Leak under basin', true], ['Hall', 'Door catches on floor', false]]) await api('/snags', 'POST', { site: d.sites[0].id, room, what, urgent })
    await api(`/snags/${(await api('/walk')).snags[0].id}/assign`, 'POST', { trade: d.trades[0].id })
    screens[2][1] = `/?trade=${d.trades[0].token}`
  },
  screens,
}
