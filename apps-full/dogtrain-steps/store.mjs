// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    await api('/dogs', 'POST', { name: 'Biscuit', treats: 'cheese' })
    const [dog] = (await api('/kennel')).dogs
    for (const name of ['Sit', 'Recall']) await api(`/dogs/${dog.id}/skills`, 'POST', { name })
    const d = await api('/kennel')
    for (const wins of [9, 8]) await api(`/skills/${d.dogs[0].skills[0].id}/session`, 'POST', { wins })
  },
  screens: [['Train', '/', 'Ten tries'], ['Dogs', 'Dogs🦴', 'Add a dog'], ['Me', 'Me⚙', 'home screen']],
}
