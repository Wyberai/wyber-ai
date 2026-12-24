// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    for (const [stop, name, address, diet, allergies, door] of [[1, 'Mrs Ada Penrose', '2 Fold Lane', 'any', 'none', 'Key safe by the porch'], [2, 'Mr Sam Idowu', '17 Fold Lane', 'soft', 'fish', 'Knock loudly'], [3, 'Mrs June Hart', '4 Beck Row', 'vegetarian', 'gluten', 'Back door']]) await api('/clients', 'POST', { name, address, stop, phone: '555 04' + stop, days: [1, 2, 3, 4, 5], diet, allergies, door, contact: 'Family', contact_email: `f${stop}@example.test`, price: 700 })
  },
  screens: [['Menu', '/?menu', 'Fish pie'], ['Round', '/', 'Fold Lane']],
}
