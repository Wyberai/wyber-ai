// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const later = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    for (const [itemId, from, to, borrower] of [['i1', 0, 3, 'Priya N'], ['i3', 0, 2, 'Theo R'], ['i4', 4, 8, 'Dana K'], ['i2', 6, 9, 'Sol M']]) await api('/loans', 'POST', { itemId, from: later(from), to: later(to), borrower, purpose: 'Student film' })
    await api('/scan', 'POST', { tag: 'CAM-01' })
    await api('/items/i5/fault', 'POST', { fault: 'Pan lock slipping' })
  },
  screens: [['Shelf', '/', 'CAM-01'], ['Calendar', 'Calendar', 'Next two weeks'], ['Repairs', 'Repairs', 'Pan lock']],
}
