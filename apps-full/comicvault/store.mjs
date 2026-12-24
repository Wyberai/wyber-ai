// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/stock')
    await api('/public/hold', 'POST', { copy: d.copies[0].id, name: 'Nico Brandt', email: 'c1@example.test' })
    await api('/public/want', 'POST', { email: 'c2@example.test', series: 'The Night Ferry', issue: 3, lowest: 'Fine' })
    await api('/public/sellus', 'POST', { name: 'Gwen Holloway', email: 'c3@example.test', what: 'Two long boxes from the loft, mostly 1980s', count: 400 })
  },
  screens: [['Stock', '/?stock', 'Back issues, graded honestly'], ['Boxes', '/', 'Nico Brandt'], ['Offers', 'Offered to us', 'Gwen Holloway']],
}
