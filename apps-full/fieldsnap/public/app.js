import { $, h, api, field, input, select, form, swap, toast } from '/kit.js'
import { guard, badge } from '/ui.js'
import { phone, send, sheet } from '/phone.js'

const root = $('#root')
const tone = { open: '', captured: 'warn', filed: 'good' }
const flash = () => h('div', { class: 'finder' }, h('i'), h('i'), h('i'), h('i'), h('span', {}, '📷'))
const picture = (p, extra) => h('figure', {}, h('img', { src: p.data, alt: `${p.shot} ${p.caption}`, loading: 'lazy' }), h('figcaption', {}, h('b', {}, p.shot), ' ', p.caption, extra))

// Shrink on the phone before sending: longest side 1280.
const shrink = (file) => new Promise((done, fail) => { const img = new Image(), url = URL.createObjectURL(file); img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); done(c.toDataURL('image/jpeg', 0.72)) }; img.onerror = () => fail(new Error('Could not read that picture')); img.src = url })

async function gallery(token) {
  const d = await api('/public/gallery/' + token)
  swap(root, h('div', { class: 'device' }, h('header', {}, h('strong', {}, d.company)), h('main', { class: 'stack' }, h('h1', {}, d.name), h('p', { class: 'muted' }, `${d.address} · completed ${d.filed}`), h('div', { class: 'shots' }, d.photos.map((p) => picture(p))))))
}

const tabs = {
  jobs: { label: 'Jobs', icon: '🦺', async render(state) {
    const d = await api('/site')
    if (state.job) {
      const j = await api('/jobs/' + state.job)
      const back = h('button', { onclick: guard(async () => { state.job = null; await state.show() }) }, '‹ All jobs')
      const pick = h('input', { type: 'file', accept: 'image/*', capture: 'environment', name: 'photo', required: true, 'aria-label': 'Photo' })
      return [back, h('h2', {}, j.name), h('p', { class: 'muted' }, j.address), j.filed ? sheet('Client gallery', h('input', { value: `${location.origin}/?gallery=${j.token}`, readonly: true, onfocus: (e) => e.target.select(), 'aria-label': 'Gallery link' }), state.me.role === 'owner' && h('button', { onclick: guard(async () => { await api(`/jobs/${j.id}/reopen`, 'POST', {}); await state.show() }) }, 'Reopen')) : sheet('Take a shot', h('p', { class: j.missing.length ? 'error' : 'muted' }, j.missing.length ? `Still needed: ${j.missing.join(', ')}` : 'All required shots are in.'), form([field('Shot', select('shot', [...j.shots, 'Extra'].map((s) => [s, s]), j.missing[0] ?? 'Extra')), pick, field('Caption', input('caption')), h('label', { class: 'row' }, input('private', { type: 'checkbox' }), 'Internal only')], 'Add photo', async (v) => { if (!pick.files[0]) throw new Error('Take or choose a photo'); const r = await send(`/jobs/${j.id}/photos`, 'POST', { shot: v.shot, caption: v.caption, private: !!v.private, data: await shrink(pick.files[0]) }); if (r?.queued) toast('Saved. It sends when you have signal.'); await state.show() }), h('button', { class: 'primary', disabled: j.missing.length > 0, onclick: guard(async () => { await api(`/jobs/${j.id}/file`, 'POST', {}); await state.show() }) }, 'File the job')), h('div', { class: 'shots' }, j.photos.map((p) => picture(p, [p.private_ ? badge('internal') : null, !j.filed && h('button', { class: 'ghost', onclick: guard(async () => { await api(`/photos/${p.id}`, 'DELETE'); await state.show() }) }, 'Delete')])))]
    }
    return [flash(), ...d.jobs.map((j) => sheet('', h('div', { class: 'row between' }, h('h2', {}, j.name), badge(j.stage, tone[j.stage])), h('p', { class: 'muted' }, `${j.address} · ${j.count} photos${j.missing.length ? ' · needs ' + j.missing.join(', ') : ''}`), h('button', { onclick: guard(async () => { state.job = j.id; await state.show() }) }, 'Open'))), sheet('New job', form([field('Job', input('name', { required: true })), field('Address', input('address', { required: true })), field('Client', input('client')), field('Shots needed, commas', input('shots', { value: d.defaultShots }))], 'Create', async (v) => { const r = await api('/jobs', 'POST', v); state.job = r.id; await state.show() })), state.me.role === 'owner' && sheet('Company', form([field('Name', input('company', { value: d.company })), field('Usual shots', input('shots', { value: d.defaultShots }))], 'Save', async (v) => { await api('/settings', 'PATCH', v); await state.show() }))]
  } },
}

const token = new URLSearchParams(location.search).get('gallery')
if (token) guard(() => gallery(token))()
else phone({ root, appName: 'Fieldsnap', tabs }).show()
