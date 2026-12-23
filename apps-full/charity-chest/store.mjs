// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [title, section, price, name] of [['Blue enamel teapot', 'Home', 900, 'Pam Lister'], ['Wool winter coat, M', 'Clothes', 2200, 'Pam Lister'], ['Box of jigsaws', 'Toys', 500, 'Omar Aziz'], ['Brass table lamp', 'Home', 1500, ''], ['Gardening books', 'Books', 700, 'Omar Aziz'], ['Acoustic guitar', 'Music', 4500, '']]) await api('/finds', 'POST', { title, section, price, name, email: name ? name.split(' ')[0].toLowerCase() + '@example.test' : '', declaration: name === 'Pam Lister' })
    const f = await api('/shopfloor')
    await api(`/finds/${f.finds[1].id}/sell`, 'POST', {})
    await api(`/finds/${f.finds[4].id}/sell`, 'POST', {})
  },
  screens: [['Window', '/?finds', 'Blue enamel teapot'], ['Floor', '/', 'Acoustic guitar']],
}
