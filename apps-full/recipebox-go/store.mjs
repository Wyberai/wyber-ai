// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const dal = await api('/recipes', 'POST', { name: 'Red lentil dal', serves: 4, minutes: 35, ingredients: ['250 g red lentils', '1 tin tomatoes', '2 onions', '2 tsp cumin'], steps: ['Fry the onions and cumin.', 'Add lentils, tomatoes and water.', 'Simmer until soft.'] })
    await api('/recipes', 'POST', { name: 'Herb omelette', serves: 1, minutes: 10, ingredients: ['3 eggs', '1 tbsp butter', 'chives'], steps: ['Beat.', 'Cook gently.'] })
    await api(`/recipes/${dal.id}/pick`, 'POST', { serves: 2 })
  },
  screens: [['Box', '/', 'Red lentil dal'], ['Shop', 'Shop🛒', 'red lentils'], ['Me', 'Me⚙', 'home screen']],
}
