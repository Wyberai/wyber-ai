// Sample activity and screens for the store pictures. Clients and translators are made up.
export default {
  async demo(api) {
    await api('/linguists', 'POST', { name: 'Harriet Vale', tongue: 'English', from: ['French', 'German'] })
    await api('/linguists', 'POST', { name: 'Tom Ashby', tongue: 'English', from: ['Spanish'] })
    for (const [i, name, title, src, body] of [[0, 'Camille Roux', 'Birth certificate', 'French', 'Acte de naissance. Nom, prénom, date et lieu de naissance.'], [1, 'Jonas Weber', 'Machine manual', 'German', 'Vor dem Einschalten die Schutzabdeckung prüfen.']]) await api('/public/docs', 'POST', { name, title, src, dst: 'English', body, service: i ? 'Business' : 'Certified', email: `t${i}@example.test` })
  },
  screens: [['Site', '/', 'not just words'], ['Documents', '/?admin', 'Birth certificate'], ['Translators', 'Translators', 'Harriet Vale']],
}
