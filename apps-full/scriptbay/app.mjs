// Scriptbay: a video channel's pipeline. Ideas scored, scripts with running time,
// shot list, publish checklist, cadence, and views and earnings after release.
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createApp, id, must, str, text, int, day } from '../_kit/server.mjs'
import { common, COMMON_SCHEMA, defaults, isoDay, addDays } from '../_kit/common.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schema = COMMON_SCHEMA + `
CREATE TABLE IF NOT EXISTS videos(id TEXT PRIMARY KEY, title TEXT NOT NULL, hook TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'idea', interest INTEGER NOT NULL DEFAULT 3, effort INTEGER NOT NULL DEFAULT 3, script TEXT NOT NULL DEFAULT '', publish TEXT, url TEXT NOT NULL DEFAULT '', sponsor TEXT NOT NULL DEFAULT '', fee INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0, watch INTEGER NOT NULL DEFAULT 0, earned INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shots(id TEXT PRIMARY KEY, video_id TEXT NOT NULL REFERENCES videos(id), what TEXT NOT NULL, kind TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS checks(video_id TEXT NOT NULL REFERENCES videos(id), item TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(video_id, item));
`
export const STAGES = ['idea', 'scripted', 'filmed', 'edited', 'published']
// Lines in [brackets] are directions, not spoken.
export const spoken = (s) => s.replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter(Boolean).length
export function build(options = {}) {
  const tools = []
  const app = createApp({ name: 'scriptbay', dir: here, dataDir: options.dataDir ?? join(here, 'data'), schema, port: options.port ?? Number(process.env.PORT || 3051), host: options.host ?? process.env.HOST ?? '127.0.0.1', now: options.now, tools,
    seed: ({ run }) => { defaults(run, { channel: 'My Channel', currency: 'USD', wpm: '150', perWeek: '1', checklist: 'Thumbnail made,Title tested,Description and links,Captions checked,End screen set' }) } })
  const { route, all, get, run, tx, audit, emit, now } = app
  const { setting } = common(app, { editable: ['channel', 'currency', 'wpm', 'perWeek', 'checklist'] })
  const today = () => isoDay(now())
  const items = () => setting('checklist').split(',').map((x) => x.trim()).filter(Boolean)

  const video = (vid) => { const v = get('SELECT * FROM videos WHERE id=?', String(vid)); must(v, 'Video not found', 404); return v }
  const checks = (vid) => items().map((item) => ({ item, done: !!get('SELECT done FROM checks WHERE video_id=? AND item=?', vid, item)?.done }))
  const shape = ({ script, ...v }) => { const words = spoken(script); const shots = get('SELECT COUNT(*) n, COALESCE(SUM(done),0) d FROM shots WHERE video_id=?', v.id); return { ...v, words, seconds: Math.round(words / Number(setting('wpm')) * 60), score: Math.round(v.interest / v.effort * 10) / 10, shots: shots.n, shotsDone: shots.d, checksLeft: checks(v.id).filter((c) => !c.done).length } }
  const videos = () => all('SELECT * FROM videos ORDER BY publish IS NULL, publish, created').map(shape)
  const full = (vid) => { const v = video(vid); return { ...shape(v), script: v.script, shotList: all('SELECT id, what, kind, done FROM shots WHERE video_id=? ORDER BY rowid', v.id), checklist: checks(v.id) } }
  const add = (b) => { const vid = id(); run('INSERT INTO videos(id,title,hook,interest,effort,created) VALUES(?,?,?,?,?,?)', vid, str(b.title, 'Working title', 140), text(b.hook, 500), int(b.interest ?? 3, 'Interest', 1, 5), int(b.effort ?? 3, 'Effort', 1, 5), now().getTime()); return vid }
  const update = (vid, b) => tx(() => {
    const v = video(vid)
    run('UPDATE videos SET title=?, hook=?, script=?, publish=?, sponsor=?, fee=? WHERE id=?', b.title != null ? str(b.title, 'Title', 140) : v.title, b.hook != null ? text(b.hook, 500) : v.hook, b.script != null ? text(b.script, 100_000) : v.script, b.publish !== undefined ? (b.publish ? day(b.publish) : null) : v.publish, b.sponsor != null ? text(b.sponsor, 120) : v.sponsor, b.fee != null ? int(b.fee, 'Fee', 0, 1e10) : v.fee, v.id)
  })
  // Each step forward needs the work of the step before it.
  const move = (vid, b, user) => tx(() => {
    const v = video(vid), from = STAGES.indexOf(v.stage), to = STAGES.indexOf(b.stage)
    must(to >= 0, 'Unknown stage')
    must(Math.abs(to - from) === 1, 'One stage at a time', 409)
    must(v.stage !== 'published', 'It is already out', 409)
    if (b.stage === 'scripted') must(spoken(v.script) >= 20, 'Write the script first', 409)
    if (b.stage === 'filmed') must(!get('SELECT 1 FROM shots WHERE video_id=? AND done=0', v.id), 'Some shots are not filmed', 409)
    if (b.stage === 'published') {
      const left = checks(v.id).filter((c) => !c.done).map((c) => c.item)
      must(!left.length, 'Still to do: ' + left.join(', '), 409)
      must(/^https?:\/\//.test(b.url ?? ''), 'Add the video link')
      run('UPDATE videos SET url=?, publish=? WHERE id=?', str(b.url, 'Link', 500), today(), v.id)
      emit('video.published', { title: v.title, url: b.url })
    }
    run('UPDATE videos SET stage=? WHERE id=?', b.stage, v.id)
    audit(user.name, `${v.title}: ${b.stage}`)
  })
  const stats = (vid, b) => { const v = video(vid); must(v.stage === 'published', 'Not published yet', 409); run('UPDATE videos SET views=?, watch=?, earned=? WHERE id=?', int(b.views, 'Views', 0, 1e12), int(b.watch, 'Average percent watched', 0, 100), int(b.earned, 'Earnings', 0, 1e11), v.id) }
  // Upcoming weeks against how often the channel means to publish.
  const cadence = () => {
    const d = now(); const monday = addDays(today(), -((d.getDay() + 6) % 7))
    return Array.from({ length: 6 }, (_, w) => { const from = addDays(monday, w * 7), to = addDays(from, 6); const list = all('SELECT title, stage, publish FROM videos WHERE publish BETWEEN ? AND ? ORDER BY publish', from, to); return { week: from, videos: list, short: Math.max(0, Number(setting('perWeek')) - list.length) } })
  }

  route('GET', '/api/videos', 'staff', videos)
  route('GET', '/api/videos/:id', 'staff', ({ params }) => full(params.id))
  route('POST', '/api/videos', 'staff', ({ body }) => ({ id: add(body) }))
  route('PATCH', '/api/videos/:id', 'staff', ({ params, body }) => update(params.id, body))
  route('POST', '/api/videos/:id/stage', 'staff', ({ params, body, user }) => move(params.id, body, user))
  route('POST', '/api/videos/:id/shots', 'staff', ({ params, body }) => { const v = video(params.id); must(['A-roll', 'B-roll', 'Screen', 'Graphic'].includes(body.kind), 'Unknown kind'); run('INSERT INTO shots(id,video_id,what,kind) VALUES(?,?,?,?)', id(), v.id, str(body.what, 'Shot', 200), body.kind) })
  route('POST', '/api/shots/:id', 'staff', ({ params, body }) => { const r = run('UPDATE shots SET done=? WHERE id=?', body.done ? 1 : 0, params.id); must(r.changes, 'Shot not found', 404) })
  route('POST', '/api/videos/:id/check', 'staff', ({ params, body }) => { const v = video(params.id); must(items().includes(body.item), 'Unknown item'); run('INSERT INTO checks VALUES(?,?,?) ON CONFLICT(video_id,item) DO UPDATE SET done=excluded.done', v.id, body.item, body.done ? 1 : 0) })
  route('POST', '/api/videos/:id/stats', 'staff', ({ params, body }) => stats(params.id, body))
  route('GET', '/api/cadence', 'staff', cadence)

  const object = (properties, required = []) => ({ type: 'object', properties, required })
  const s = { type: 'string' }, i = { type: 'integer' }
  tools.push(
    { name: 'videos', description: 'Videos with stage, running time, publish date and results', inputSchema: object({}), run: () => videos() },
    { name: 'video', description: 'One video with its script, shot list and checklist', inputSchema: object({ videoId: s }, ['videoId']), run: (a) => full(a.videoId) },
    { name: 'add_idea', description: 'Add a video idea (interest and effort 1 to 5)', inputSchema: object({ title: s, hook: s, interest: i, effort: i }, ['title']), run: (a) => ({ id: add(a) }) },
    { name: 'save_script', description: 'Replace a video script', inputSchema: object({ videoId: s, script: s }, ['videoId', 'script']), run: (a) => { update(a.videoId, { script: a.script }); return { ok: true } } },
  )
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Scriptbay is running: http://localhost:${await build().listen()}`)
