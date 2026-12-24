import assert from 'node:assert/strict'
import { harness } from '../_kit/testing.mjs'
import { build } from './app.mjs'

let time = new Date('2027-03-01T08:30:00') // a Monday
const h = await harness(build, { now: () => new Date(time) })
const { test, ok, refused } = h
await h.owner()
const out = { cookie: '' }
let link, dishes, office
const kitchen = (date = '2027-03-01') => ok('/api/kitchen?date=' + date)
const view = (date = '2027-03-01') => ok(`/api/public/office/${link}?date=${date}`, 'GET', null, out)
const act = (body, status) => (status ? refused(status, '/api/public/office/' + link, 'POST', body, out) : ok('/api/public/office/' + link, 'POST', body, out))
const add = (person, dish = 0, date = '2027-03-01', status) => act({ action: 'add', person, dish: dishes[dish].id, date }, status)

await test('one lunch each, changeable until the cut-off', async () => {
  await ok('/api/offices', 'POST', { name: 'Co', address: 'a', email: 'c@example.test', allowance: 800 })
  ;({ link, id: office } = (await kitchen()).offices[0])
  dishes = (await kitchen()).dishes
  await add('Ana', 0); await add('Ana', 4)
  const v = await add('Bo', 4)
  assert.equal(v.picks.length, 2)
  assert.equal(v.picks[0].price, 950)
})
await test('the company pays up to the allowance', async () => {
  const b = (await view()).bill
  assert.deepEqual([b.company, b.own, b.delivery], [800 + 800 + 600, 300, 600])
})
await test('the basket closes, then goes', async () => {
  await refused(409, `/api/baskets/${office}/send`, 'POST', { date: '2027-03-01' })
  time = new Date('2027-03-01T10:05:00')
  await add('Cy', 0, '2027-03-01', 409)
  await act({ action: 'remove', pick: (await view()).picks[0].id, date: '2027-03-01' }, 409)
  assert.equal((await ok('/api/public/office/' + link, 'GET', null, out)).date, '2027-03-02')
  await ok(`/api/baskets/${office}/send`, 'POST', { date: '2027-03-01' })
  await refused(409, `/api/baskets/${office}/send`, 'POST', { date: '2027-03-01' })
  assert.deepEqual((await ok('/api/statement'))[0], { office: 'Co', days: 1, meals: 2, total: 2200 })
})
await test('pre-order dishes need a day, off dishes are gone', async () => {
  await ok('/api/dishes', 'POST', { name: dishes[1].name, about: 'x', price: 900, state: 'pre-order' })
  time = new Date('2027-03-02T08:00:00')
  await add('Di', 1, '2027-03-02', 409)
  await add('Di', 1, '2027-03-03')
  await ok('/api/dishes', 'POST', { name: dishes[2].name, about: 'x', price: 900, state: 'off' })
  await add('Ed', 2, '2027-03-03', 409)
  assert.ok(!JSON.stringify(await ok('/api/public/menu', 'GET', null, out)).includes('example.test'))
})
await test('MCP', async () => { const mcp = await h.mcp(); assert.ok(!(await mcp('kitchen_order', { date: '2027-03-01' })).content[0].text.includes(link)) })
await h.screens([['Offices', 'This month'], ['Settings', 'Webhooks'], ['Kitchen', 'Print labels']], { publicPages: ['/?menu', '/?office=' + link] })
await h.done()
