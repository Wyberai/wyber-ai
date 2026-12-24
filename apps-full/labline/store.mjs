// Sample activity and screens for the store pictures. Results need two people,
// so the pictures show work waiting for its check.
export default {
  async demo(api) {
    let i = 0
    for (const [client, description, methods, values] of [['Hillcrest Farm', 'Borehole water', ['PH', 'NO3', 'ECOLI'], [7.2, 61, 0]], ['Marlow Brewery', 'Process water', ['PH', 'TURB'], [7.8, 0.6]], ['Oakfield School', 'Kitchen tap', ['ECOLI', 'TURB'], [0]], ['J. Adeyemi', 'Well water', ['PH', 'NO3'], []]]) {
      const { number } = await api('/samples', 'POST', { client, description, methods, email: 'client@example.test', location: 'Fridge ' + (++i % 2 + 1) })
      const { items } = await api('/samples/' + number)
      for (const [n, v] of values.entries()) await api(`/tests/${items[n].id}/result`, 'POST', { result: v })
    }
  },
  screens: [['Bench', '/', 'Hillcrest Farm'], ['Tests', 'Tests', 'Turbidity']],
}
