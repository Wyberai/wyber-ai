// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/sessions')
    for (const [i, [name, category, item, fault]] of [['Joan Ferris', 'Electrical', 'Toaster', 'Will not stay down'], ['Kamal Idris', 'Clothes', 'Winter coat', 'Zip broken'], ['Petra Holm', 'Bicycle', 'Town bike', 'Gears slipping']].entries()) await api('/public/book', 'POST', { session: d.sessions[0].id, category, item, fault, name, email: `r${i}@example.test` })
  },
  screens: [['Book', '/?book', 'Bring it broken, leave it working'], ['Hall', '/', 'Joan Ferris'], ['Repairers', 'Sessions and repairers', 'Marta']],
}
