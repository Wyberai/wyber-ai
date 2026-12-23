// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [name, kind, colour] of [['White shirt', 'top', '#f3f1ea'], ['Navy trousers', 'bottom', '#22304f'], ['Green jumper', 'layer', '#3c8d5a'], ['Mustard dress', 'dress', '#d99a1f'], ['Brown boots', 'shoes', '#6b4423']]) await api('/items', 'POST', { name, kind, colour })
    const d = await api('/wardrobe')
    const by = (n) => d.items.find((i) => i.name === n).id
    for (const [name, pieces] of [['Office day', ['White shirt', 'Navy trousers', 'Brown boots']], ['Sunday walk', ['Green jumper', 'Navy trousers', 'Brown boots']], ['Lunch out', ['Mustard dress', 'Brown boots']]]) await api('/outfits', 'POST', { name, items: pieces.map(by) })
    await api('/fill', 'POST', {})
  },
  screens: [['Week', '/', 'Office day'], ['Clothes', 'Clothes👕', 'Add a piece'], ['Outfits', 'Outfits✨', 'Make an outfit']],
}
