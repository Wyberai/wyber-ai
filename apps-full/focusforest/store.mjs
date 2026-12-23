// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [title, minutes] of [['Write chapter two', 50], ['Inbox to zero', 25], ['Revise for Friday', 45]]) await api('/blocks', 'POST', { title, minutes })
    const d = await api('/focus')
    await api(`/blocks/${d.blocks[0].id}/start`, 'POST', {})
    await api(`/blocks/${d.blocks[0].id}/pull`, 'POST', { what: 'phone' })
  },
  screens: [['Grow', '/', 'Write chapter two'], ['Forest', 'Forest🌲', 'Minutes a day'], ['Me', 'Me⚙', 'home screen']],
}
