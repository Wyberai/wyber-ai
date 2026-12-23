// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const d = await api('/public/classes')
    for (const [i, name] of ['Meera Iyer', 'Tom Ashford', 'Celeste Moreau'].entries()) await api('/public/book', 'POST', { class: d.classes[i === 2 ? 1 : 0].id, seats: 1 + i, name, email: `c${i}@example.test`, allergies: i === 1 ? 'no nuts' : '' })
  },
  screens: [['Classes', '/?classes', 'Cook beside someone who knows'], ['Kitchen', '/', 'Meera Iyer'], ['Vouchers', 'Vouchers', 'Sell voucher']],
}
