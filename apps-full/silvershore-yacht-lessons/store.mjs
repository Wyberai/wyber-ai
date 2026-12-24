// Sample activity and screens for the store pictures. Students are made up.
export default {
  async demo(api) {
    const { courses } = await api('/public/school')
    for (const [i, name] of ['Imogen Pratt', 'Kwame Boateng'].entries()) await api('/public/students', 'POST', { course: courses[0].id, name, phone: '07000 000000', kin: 'A friend 07000 111111', swim: true, medical: '', email: `s${i}@example.test` })
  },
  screens: [['Site', '/', 'then the tides'], ['Courses', '/?admin', 'Taster sail'], ['Students', 'Students', 'Imogen Pratt']],
}
