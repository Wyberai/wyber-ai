// Sample activity and screens for the store pictures.
export default {
  async demo(api) {
    const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    for (const [name, parent, subject, time, offset] of [['Maya Chen', 'Lin Chen', 'Maths', '16:00', 0], ['Tom Becker', 'Jo Becker', 'French', '17:30', 1], ['Zara Ali', 'Sana Ali', 'Physics', '16:00', 2], ['Leo Grant', 'Kim Grant', 'English', '18:00', 4]]) {
      const { id } = await api('/students', 'POST', { name, parent, subject, email: parent.split(' ')[0].toLowerCase() + '@example.test', rate: 4000 })
      await api('/lessons', 'POST', { studentId: id, date: day(offset), time, minutes: 60, weeks: 4 })
    }
  },
  screens: [['Week', '/', 'Maya Chen'], ['Students', 'Students', 'Zara Ali'], ['Settings', 'Settings', 'notice']],
}
