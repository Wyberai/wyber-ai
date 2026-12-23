// Sample activity and screens for the store pictures. Orders are made up.
export default {
  async demo(api) {
    const s = await api('/public/studio')
    let d = new Date(Date.now() + 4 * 86400000)
    if (d.getDay() === 0) d = new Date(d.getTime() + 86400000)
    const date = d.toISOString().slice(0, 10)
    for (const [i, name, to_name, postcode] of [[5, 'Ola', 'Meera', 'AB1 4TT'], [3, 'Finch and Sons', 'Front desk', 'AB1 2QP'], [4, 'R. Hale', 'St Anne’s chapel', 'AB2 7LL']]) await api('/public/orders', 'POST', { piece: s.pieces[i].id, date, name, to_name, address: '12 Hollow Road', postcode, email: `o${i}@example.test`, weekly: i === 3 })
    this.date = date
  },
  screens: [['Site', '/', 'never wrapped'], ['Bench', '/?admin', 'bench points'], ['Arrangements', 'Arrangements', 'Bridal bouquet']],
}
