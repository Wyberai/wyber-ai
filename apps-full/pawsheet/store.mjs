// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const date = new Date().toLocaleDateString('en-CA')
    const pets = []
    for (const [name, species, breed, owner, alert] of [['Biscuit', 'Dog', 'Beagle', 'Hana Mori', ''], ['Miso', 'Cat', 'Tabby', 'Owen Price', 'Bites when scared'], ['Pepper', 'Rabbit', 'Lop', 'Lina Haddad', ''], ['Atlas', 'Dog', 'Lurcher', 'Ravi Shah', ''], ['Juno', 'Cat', 'Black', 'Hana Mori', '']]) {
      const { id } = await api('/patients', 'POST', { name, species, breed, alert, owner, phone: '0100 123456', email: owner.split(' ')[0].toLowerCase() + '@example.test' })
      pets.push(id)
    }
    await api(`/patients/${pets[0]}/visits`, 'POST', { weight: 12.4, notes: 'Healthy. Booster given.', items: [{ treatmentId: 't1' }, { treatmentId: 't2' }, { treatmentId: 't4' }] })
    for (const [i, time, reason] of [[1, '09:00', 'Check-up'], [2, '10:20', 'Nail trim'], [3, '14:40', 'Limping']]) await api('/slots', 'POST', { petId: pets[i], date, time, reason })
  },
  screens: [['Today', '/', 'Nail trim'], ['Patients', 'Patients', 'Biscuit'], ['Recalls', 'Recalls', 'Flea treatment']],
}
