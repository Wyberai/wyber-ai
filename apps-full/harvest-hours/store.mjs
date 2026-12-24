// Sample activity and screens for the store pictures.
const screens = [['Field', '/', 'Ana'], ['Scale', 'Scale⚖', 'waiting for the scale'], ['Picker', '/', 'Start picking']]
export default {
  async demo(api) {
    for (const name of ['Ana', 'Bram', 'Cara']) await api('/pickers', 'POST', { name })
    const d = await api('/farm')
    for (const [i, p] of d.pickers.entries()) { await api(`/pickers/${p.id}/on`, 'POST', {}); await api(`/pickers/${p.id}/row`, 'POST', { block: 'North', row: i + 4 }) }
    const now = await api('/farm')
    await api(`/rows_/${now.pickers[0].picking.id}/tip`, 'POST', {})
    screens[2][1] = `/?picker=${d.pickers[0].token}`
  },
  screens,
}
