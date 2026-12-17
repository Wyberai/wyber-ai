// A project as Vue 3. A website comes over as it looks. An app made from our record templates comes over as a working
// Vue app built from the same description of its records: add, change, delete, search, and bills where it has them.
import { siteScript, type Owner } from './clean'
import type { Snapshot } from './snapshot'
import type { AppModel } from '../app-spec/types'

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'app'

function shell(name: string, fonts: string[], lang: string): Record<string, string> {
  return {
    'package.json': JSON.stringify({ name: slug(name), private: true, version: '1.0.0', type: 'module', scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' }, dependencies: { vue: '^3.5.0' }, devDependencies: { '@vitejs/plugin-vue': '^5.2.0', vite: '^6.0.0' } }, null, 2) + '\n',
    'vite.config.js': `import { defineConfig } from 'vite'\nimport vue from '@vitejs/plugin-vue'\n\nexport default defineConfig({ plugins: [vue()], base: './' })\n`,
    'index.html': `<!DOCTYPE html>\n<html lang="${lang}">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${attr(name)}</title>\n${fonts.map(u => `    <link rel="stylesheet" href="${attr(u)}" />\n`).join('')}  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.js"></script>\n  </body>\n</html>\n`,
    'src/main.js': `import { createApp } from 'vue'\nimport App from './App.vue'\nimport './style.css'\n\ncreateApp(App).mount('#root')\n`,
    '.gitignore': 'node_modules/\ndist/\n.env\n',
    'README.md': `# ${name}\n\nA Vue 3 project.\n\n\`\`\`\nnpm install\nnpm run dev\n\`\`\`\n`,
  }
}

export function vueSite(name: string, snapshot: Snapshot, owner: Owner): Record<string, string> {
  return {
    ...shell(name, snapshot.fonts, snapshot.lang),
    // v-pre: the page is shown as written, so braces in your text are never read as Vue code.
    'src/App.vue': `<script setup>\nimport './site.js'\n</script>\n\n<template>\n  <div v-pre>\n${snapshot.body}\n  </div>\n</template>\n`,
    'src/style.css': `${snapshot.css}\n`,
    'src/site.js': siteScript(owner),
  }
}

const APP_VUE = `<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { APP } from './schema.js'

const KEY = 'app:' + APP.name
const data = reactive(Object.fromEntries(APP.entities.map(e => [e.id, []])))
try { Object.assign(data, JSON.parse(localStorage.getItem(KEY) || '{}')) } catch { /* start empty */ }
watch(data, () => { try { localStorage.setItem(KEY, JSON.stringify(data)) } catch { /* storage full or blocked */ } }, { deep: true })

const view = ref(APP.entities[0].id)
const query = ref('')
const draft = ref(null)
const problem = ref('')
const said = ref('')
const month = ref(today().slice(0, 7))
const entity = computed(() => APP.entities.find(e => e.id === view.value))
const rows = computed(() => (data[view.value] || []).filter(r => entity.value.fields.some(f => show(f, r).toLowerCase().includes(query.value.toLowerCase()))))

function today() {
  const d = new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}
const money = n => APP.currency + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const nameOf = (id, rowId) => {
  const e = APP.entities.find(x => x.id === id)
  const row = (data[id] || []).find(r => r.id === rowId)
  return e && row ? String(row[e.title] || '') : ''
}
function show(f, row) {
  const v = row[f.id]
  if (v === undefined || v === null || v === '') return ''
  if (f.type === 'ref') return nameOf(f.ref, v)
  if (f.type === 'money') return money(v)
  if (f.type === 'checkbox') return v ? 'Yes' : 'No'
  return String(v)
}
function add() {
  problem.value = ''
  const row = {}
  for (const f of entity.value.fields) row[f.id] = f.type === 'select' ? f.options[0] : f.type === 'checkbox' ? false : f.type === 'date' ? today() : ''
  draft.value = row
}
function edit(row) { problem.value = ''; draft.value = { ...row } }
function save() {
  const e = entity.value
  const missing = e.fields.find(f => (f.required || f.id === e.title) && (draft.value[f.id] === '' || draft.value[f.id] === undefined))
  if (missing) { problem.value = 'Enter ' + missing.label.toLowerCase() + ' to save this.'; return }
  const list = data[e.id]
  const at = list.findIndex(r => r.id === draft.value.id)
  if (at >= 0) list.splice(at, 1, draft.value)
  else list.unshift({ ...draft.value, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7) })
  draft.value = null
}
function remove(row) {
  if (!window.confirm('Delete this ' + entity.value.singular.toLowerCase() + '?')) return
  data[view.value] = data[view.value].filter(r => r.id !== row.id)
}
function makeBills() {
  const run = APP.billRun
  const party = APP.entities.find(e => e.id === run.party)
  const bills = APP.entities.find(e => e.id === run.bills)
  let made = 0
  const noPrice = []
  for (const person of data[run.party]) {
    const units = data[run.source]
      .filter(r => r[run.sourceParty] === person.id && String(r[run.sourceDate] || '').startsWith(month.value))
      .reduce((n, r) => n + (run.quantity && r[run.quantity] !== '' ? Number(r[run.quantity]) || 0 : 1), 0)
    if (!units || data[run.bills].some(r => r[run.billParty] === person.id && String(r[run.billDate] || '').startsWith(month.value))) continue
    if (!(Number(person[run.rate]) > 0)) { noPrice.push(person[party.title]); continue }
    const status = bills.fields.find(f => f.id === bills.status)
    data[run.bills].unshift({
      id: Date.now().toString(36) + made,
      [bills.title]: person[party.title] + ', ' + month.value,
      [run.billParty]: person.id,
      [run.billDate]: today().startsWith(month.value) ? today() : month.value + '-28',
      [run.billAmount]: Math.round(units * Number(person[run.rate]) * 100) / 100,
      ...(status ? { [status.id]: status.options[0] } : {}),
    })
    made += 1
  }
  said.value = (made ? made + ' made.' : 'No new bills for this month.') + (noPrice.length ? ' Add a price for: ' + noPrice.join(', ') + '.' : '')
}
</script>

<template>
  <header>
    <strong>{{ APP.name }}</strong>
    <nav>
      <button v-for="e in APP.entities" :key="e.id" :class="{ on: e.id === view }" @click="view = e.id; query = ''; said = ''">{{ e.label }}</button>
    </nav>
  </header>
  <main>
    <div class="bar">
      <h1>{{ entity.label }}</h1>
      <input v-model="query" type="search" :placeholder="'Search ' + entity.label.toLowerCase()" aria-label="Search" />
      <button class="primary" @click="add">Add {{ entity.singular.toLowerCase() }}</button>
    </div>
    <div v-if="APP.billRun && view === APP.billRun.bills" class="bar">
      <input v-model="month" type="month" aria-label="Month to bill" />
      <button class="primary" @click="makeBills">Make the bills</button>
      <span>{{ said }}</span>
    </div>
    <p v-if="!rows.length">Nothing here yet.</p>
    <table v-else>
      <thead><tr><th v-for="f in entity.fields" :key="f.id">{{ f.label }}</th><th></th></tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <td v-for="f in entity.fields" :key="f.id">{{ show(f, row) }}</td>
          <td><button @click="edit(row)">Edit</button> <button @click="remove(row)">Delete</button></td>
        </tr>
      </tbody>
    </table>
    <form v-if="draft" class="card" @submit.prevent="save">
      <label v-for="f in entity.fields" :key="f.id">
        {{ f.label }}
        <select v-if="f.type === 'select'" :name="f.id" v-model="draft[f.id]"><option v-for="o in f.options" :key="o">{{ o }}</option></select>
        <select v-else-if="f.type === 'ref'" :name="f.id" v-model="draft[f.id]"><option value="">None</option><option v-for="r in data[f.ref]" :key="r.id" :value="r.id">{{ nameOf(f.ref, r.id) }}</option></select>
        <textarea v-else-if="f.type === 'longtext'" :name="f.id" v-model="draft[f.id]"></textarea>
        <input v-else-if="f.type === 'checkbox'" :name="f.id" type="checkbox" v-model="draft[f.id]" />
        <input v-else :name="f.id" :type="f.type === 'number' || f.type === 'money' ? 'number' : f.type === 'date' ? 'date' : f.type === 'phone' ? 'tel' : 'text'" step="any" v-model="draft[f.id]" />
      </label>
      <p v-if="problem" role="alert">{{ problem }}</p>
      <div class="bar"><button class="primary" type="submit">Save</button><button type="button" @click="draft = null">Cancel</button></div>
    </form>
  </main>
</template>
`

const APP_CSS = `body { margin: 0; font-family: system-ui, sans-serif; background: #f7f7f5; color: #1c1f26; }
header { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; padding: 14px 20px; background: #fff; border-bottom: 1px solid #e3e3de; }
nav { display: flex; flex-wrap: wrap; gap: 6px; }
main { max-width: 64rem; margin: 0 auto; padding: 20px; }
.bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 14px; }
.bar h1 { margin: 0 auto 0 0; font-size: 1.4rem; }
button { padding: 8px 12px; border: 1px solid #cfd0ca; border-radius: 8px; background: #fff; cursor: pointer; }
button.on, button.primary { background: #1f4fb2; border-color: #1f4fb2; color: #fff; }
input, select, textarea { padding: 8px; border: 1px solid #cfd0ca; border-radius: 8px; font: inherit; }
table { width: 100%; border-collapse: collapse; background: #fff; display: block; overflow-x: auto; }
th, td { text-align: left; padding: 10px; border-bottom: 1px solid #e3e3de; white-space: nowrap; }
.card { display: grid; gap: 12px; margin-top: 18px; padding: 18px; background: #fff; border: 1px solid #e3e3de; border-radius: 12px; }
.card label { display: grid; gap: 4px; font-weight: 600; font-size: 0.9rem; }
`

export function vueApp(model: AppModel, currency: string): Record<string, string> {
  const app = { name: model.appName, currency, entities: model.entities.map(({ sample: _sample, ...e }) => e), ...(model.billRun ? { billRun: model.billRun } : {}) }
  return {
    ...shell(model.appName, [], 'en'),
    'src/schema.js': `// The records this app keeps.\nexport const APP = ${JSON.stringify(app, null, 2)}\n`,
    'src/App.vue': APP_VUE,
    'src/style.css': APP_CSS,
  }
}

/** The record description an app was built from, when it was built from our templates. */
export function modelOf(files: Record<string, { content?: string } | string>): { model: AppModel; currency: string } | null {
  const text = (path: string) => { const v = files[path]; return typeof v === 'string' ? v : v?.content ?? '' }
  try {
    const spec = JSON.parse(text('src/build-spec.json')) as { model?: AppModel }
    const model = spec.model
    if (!model?.entities?.length || !model.appName) return null
    return { model, currency: text('src/schema.ts').match(/"currency":\s*"([^"]{1,4})"/)?.[1] ?? '₹' }
  } catch { return null }
}
