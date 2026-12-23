// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [i, name] of ['Kofi Mensah', 'Lena Vogel'].entries()) {
      const { token } = await api('/public/join', 'POST', { name, email: `r${i}@example.test`, area: 'Riverside' })
      const desk = await api('/desk')
      await api(`/runners/${desk.runners.find((r) => r.name === name).id}/approve`, 'POST', { on: true })
      const view = await api('/public/runner/' + token)
      if (i === 0) await api('/public/runner/' + token, 'POST', { action: 'claim', job: view.board[0].id })
    }
  },
  screens: [['Board', '/?board', 'Small jobs, done today'], ['Jobs', '/', 'Collect a prescription'], ['Runners', 'Runners', 'Kofi Mensah']],
}
