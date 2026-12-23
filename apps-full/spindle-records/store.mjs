// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [artist, title, year, genre, vinyl, cost, price] of [['The Harbour Lights', 'Low Water', 1972, 'folk', 'VG+', 600, 2400], ['Ngozi Bell', 'Night Market', 1981, 'soul', 'NM', 900, 2800], ['Kessler Quartet', 'Four Rooms', 1964, 'jazz', 'NM', 1500, 4500], ['Paper Kites Union', 'Signals', 1994, 'indie', 'VG', 300, 1200], ['Marta Volt', 'Circuits', 2003, 'electronic', 'M', 700, 1900], ['Old Tin Roof', 'Porch Songs', 1977, 'country', 'VG', 200, 900]]) await api('/copies', 'POST', { artist, title, year, genre, vinyl, sleeve: 'VG+', note: '', cost, price, seller: 'walk-in' })
    const r = await api('/racks')
    await api('/public/hold', 'POST', { copy: r.copies[1].id, name: 'Sol', email: 's@example.test' })
    await api(`/copies/${r.copies[0].id}/sell`, 'POST', {})
    await api('/public/want', 'POST', { artist: 'Kessler Quartet', title: '', email: 'k@example.test' })
  },
  screens: [['Crates', '/?crates', 'Night Market'], ['Racks', '/', 'Wanted']],
}
