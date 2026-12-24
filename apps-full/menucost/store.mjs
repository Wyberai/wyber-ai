// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const dish = async (name, portions, lines, price, stage) => {
      const { id } = await api('/recipes', 'POST', { name, portions })
      for (const [ingredientId, qty] of lines) await api(`/recipes/${id}/parts`, 'POST', { ingredientId, qty })
      await api('/recipes/' + id, 'PATCH', { price })
      await api(`/recipes/${id}/stage`, 'POST', { stage })
    }
    await dish('Leek and cheddar tart', 8, [['flour', 500], ['butter', 250], ['leek', 1200], ['cheese', 300], ['cream', 400], ['egg', 6]], 950, 'on menu')
    await dish('Butter shortbread', 16, [['flour', 450], ['butter', 300]], 250, 'on menu')
    await dish('Cheese soufflé', 6, [['cheese', 500], ['egg', 12], ['cream', 600]], 300, 'on menu')
    await dish('Leek gratin', 4, [['leek', 900], ['cream', 300], ['cheese', 120]], 700, 'trialling')
  },
  screens: [['Dishes', '/', 'shortbread'], ['Store cupboard', 'Store cupboard', 'Double cream'], ['Allergen sheet', '/?allergens', 'gluten']],
}
