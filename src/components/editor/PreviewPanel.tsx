'use client'
import { errorHeadline } from '@/lib/error-headline';
import { AnimatedMark } from '@/components/shared/WyberLoader'
import { useViewMode } from '@/lib/view-mode'
import { PREVIEW_BAR, isShown } from '@/lib/view-features'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react'
import { PagePicker } from './PagePicker'
import { useEditorStore } from '@/store/editor'
import { Confetti } from '@/components/shared/Confetti'
import { sanitizeFiles } from '@/lib/sanitize-files'
import { repairStringSeams } from '@/lib/string-seam'
import { isPlaceholderApp } from '@/lib/starter-templates'
import { extractImageDirectives, replaceTokenInFiles } from '@/lib/image-directives'
import { missingPictures, pictureNote, MAKING_PICTURES_LABEL, type PictureReason } from '@/lib/picture-status'
import { applyTextEdit, applyClassEdit, stepClass, setColorClass, textEditBlock, stepPreview, type StepFamily, type ApplyFailure, type TextRefusal } from '@/lib/visual-edit-apply'
import { buildColorChips, type ColorSample } from '@/lib/visual-edit-colors'
import { placePopover, anchorVisible, clampFrameWidth, frameKind, widthReadout, siteHasDarkMode, needsEditModeResend, TABLET_WIDTH } from '@/lib/preview-frame'
import { creditCost } from '@/lib/credits'
import { persistProjectFiles } from '@/lib/persist-project'
import { entryFromFiles, describeTextEdit, describeClassEdit, undoEntry, type EditEntry, type EditKind } from '@/lib/visual-edit-log'
import { useVisualEditLog } from '@/store/visual-edit-log'
import { checkHealth, chipContrast, type HealthInput } from '@/lib/page-health'
import { VisualEditStack } from './VisualEditStack'
import { HealthNotes } from './HealthNotes'
import { MicroLabel } from './ui'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_PREVIEW_STRINGS } from '@/lib/i18n/dict/editor-preview'
import { COMMON_STRINGS } from '@/lib/i18n/dict/common'
import { DEVICES, DEFAULT_DEVICE_ID, getDevice } from '@/lib/devices'
import { bundleFiles, generateHTML } from '@/lib/wyber-preview/engine'
import { WYBER_GAME_SRC } from '@/lib/build-game'
import { EDITOR_PREVIEW_SANDBOX, sandboxPreviewHtml, usePreviewStorageBridge } from '@/lib/preview-sandbox'
import { evaluateSnapshot, buildProbeFixPrompt, getProbeSpec } from '@/lib/verification/probe'
import { requestProbe, BUILD_PROBE_ENABLED } from '@/lib/verification/run-probe'

// Keys only — hooks (useT) can't run at module scope, so the actual translated
// text is resolved inside the component (see `messages` below), the same
// pattern ProjectTypeChooser uses for its CARDS titleKey/descKey.
const MESSAGE_KEYS = [
  'buildMsg1', 'buildMsg2', 'buildMsg3', 'buildMsg4', 'buildMsg5', 'buildMsg6', 'buildMsg7',
] as const

interface SelectedEl {
  selector: string
  tag: string
  text: string
  classes: string
  /** data-wyber-loc of the element (or nearest tagged ancestor): "path:line" */
  loc: string | null
  /** the tagged ancestor's own text (display only: never used to edit) */
  locText: string | null
  /** the picked node is the element data-wyber-loc points to, not a descendant of it */
  locIsSelf: boolean
  /** how many nodes on the page carry this loc */
  locCount: number
  /** the element's rectangle in the preview's own viewport */
  rect: PickRect | null
  /** real computed values, for the stepper read-outs */
  metrics: { fontSize: number | null; padding: number | null; radius: number | null } | null
  /** what the page really shows for this element (colours, size, name), for the live health notes */
  health: HealthInput | null
}

interface PickRect { x: number; y: number; w: number; h: number; vw?: number; vh?: number }

// The preview frame is sandboxed without allow-same-origin. Loaded from a blob: URL, a click on an in-app hash link (#/page) counts as a
// cross-document navigation and is blocked, so a generated app's sidebar did nothing in the editor (found 15 Nov on a Typeform replacement).
// Published apps use srcdoc, where hash navigation works; the editor now loads the same HTML through srcdoc.
let previewLoadSeq = 0
function loadPreviewFrame(frame: HTMLIFrameElement, url: string) {
  const tok = String(++previewLoadSeq)
  frame.dataset.loadTok = tok
  fetch(url)
    .then(r => r.text())
    .then(text => { if (frame.dataset.loadTok === tok) frame.srcdoc = text })
    .catch(() => { if (frame.dataset.loadTok === tok) frame.src = url })
}

// Cheap, stable content hash (djb2). Used to detect when a file actually changed
// — keying the rebuild on content LENGTH alone misses same-length edits (e.g.
// swapping one word for another of equal length), leaving a stale preview.
function hashStr(s: string): number {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return h
}

export function PreviewPanel() {
  const { files, isGenerating, generationTurnSeq, project, hydrated, connectors, setPreviewError, setPreviewHealFailed, selectionConsumer, setSelectionConsumer } = useEditorStore()
  const t = useT(EDITOR_PREVIEW_STRINGS)
  const { view } = useViewMode()
  const tc = useT(COMMON_STRINGS)
  const messages = MESSAGE_KEYS.map(k => t(k))
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const previewWindow = useCallback(() => iframeRef.current?.contentWindow, [])
  usePreviewStorageBridge(() => iframeRef.current, project?.id)
  const [html, setHtml] = useState<string | null>(null)
  const [building, setBuilding] = useState(false)
  // While the image service makes the app's pictures, and what to say if some could not be made (placeholders then show).
  const [makingPictures, setMakingPictures] = useState(false)
  const [pictureNoteText, setPictureNoteText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // While auto self-heal is still attempting, we hide the raw error behind a
  // calm "finishing touches" state. Only flip true once all heal attempts fail.
  const [healFailed, setHealFailed] = useState(false)
  const [elapsed, setElapsed] = useState<number | null>(null)
  const [msgIdx, setMsgIdx] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [fixing, setFixing] = useState(false)
  const [confettiTrigger, setConfettiTrigger] = useState(0)
  const [viewMode, setViewMode] = useState<'desktop' | 'mobile'>('desktop')
  // null = the full pane. Tablet is 768; dragging a handle sets any width.
  const [frameWidth, setFrameWidth] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  // null = leave the page's own light/dark behaviour alone
  const [scheme, setScheme] = useState<'light' | 'dark' | null>(null)
  const [selRect, setSelRect] = useState<PickRect | null>(null)
  const [colorSample, setColorSample] = useState<ColorSample | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [previewDeviceId, setPreviewDeviceId] = useState(DEFAULT_DEVICE_ID)
  const contentAreaRef = useRef<HTMLDivElement>(null)
  const [contentDims, setContentDims] = useState({ w: 800, h: 600 })
  const isFirstBuild = useRef(true)
  const [editMode, setEditMode] = useState(false)
  // The message handler below is registered once per build; it reads the live value through this ref.
  const editModeRef = useRef(false)
  editModeRef.current = editMode
  const [selectedEl, setSelectedEl] = useState<SelectedEl | null>(null)
  const [editInstruction, setEditInstruction] = useState('')
  const [betaBundler, setBetaBundler] = useState(true)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const prevGenerating = useRef(false)
  const lastBuiltKey = useRef('')
  const buildRef = useRef<() => void>(() => {})
  const autoBuildTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Hang watchdog (D5): a genuine infinite render loop / runaway synchronous
  // work freezes the iframe's single JS thread solid — no error ever fires,
  // it just silently stops responding forever. The bridge script's own
  // heartbeat (every 2s) can't fire either while that thread is busy-looping,
  // so a missed heartbeat IS the detection signal, not a separate crash check.
  const lastHeartbeat = useRef(0)
  const [hung, setHung] = useState(false)
  // D6: surfaces a specific, actionable message for a CORS-blocked external
  // API call instead of the app just silently failing and users blaming the
  // builder. Non-fatal (unlike a startup crash) — doesn't touch `error`/the
  // preview at all, just an informational strip the user can dismiss.
  const [corsNotice, setCorsNotice] = useState<{ message: string; url?: string } | null>(null)

  // Mirror local error/heal state into the store so UI outside this component
  // (e.g. Wyberman) can know the preview is stuck, without touching any of the
  // local state machine above.
  useEffect(() => { setPreviewError(error) }, [error, setPreviewError])
  useEffect(() => { setPreviewHealFailed(healFailed) }, [healFailed, setPreviewHealFailed])

  const appFile = (files['src/App.tsx'] || files['src/App.jsx'] || files['src/App.js'] || files['src/main.jsx']) as any
  // "A real App exists" — not the starter placeholder. The old `length > 200`
  // check passed for the ~460-char starter placeholder, so a build that never
  // wrote App.tsx still "previewed": it built the placeholder page with every
  // generated component unmounted, which users read as a blank/broken preview.
  // Our starter is always App.tsx, so a JavaScript start file is the person's own, however short it is.
  const ownScript = !files['src/App.tsx'] && Boolean(appFile?.content?.trim())
  const hasApp = Object.keys(files).length >= 2 && (ownScript || !isPlaceholderApp(appFile?.content))

  // Set when a build request arrives while another build is in flight. Without
  // this, that request was silently DROPPED (build() early-returns on
  // `building`) — the classic "generation finished but the preview never
  // updated" case. The effect below re-runs build once the in-flight one ends;
  // the content-hash check makes the re-run a no-op if nothing changed.
  const pendingBuild = useRef(false)

  // URL of the previous successful build. When a fresh bundle crashes at
  // startup (blank white screen — common mid-Supabase-integration), the iframe
  // reverts to this while self-heal repairs the new one, so the user keeps
  // seeing a working app instead of a white void.
  const lastGoodUrl = useRef<string | null>(null)

  const build = useCallback(async (force = false) => {
    if (!hasApp) return
    if (building) { pendingBuild.current = true; return }
    const key = Object.keys(files).sort().map(p => `${p}:${hashStr((files[p] as any)?.content ?? '')}`).join('|')
    // Auto-builds skip when nothing changed; the manual Rebuild button passes
    // force=true so it always re-fetches (e.g. to pick up a new preview shell).
    if (!force && key === lastBuiltKey.current && html) return
    lastBuiltKey.current = key

    setBuilding(true)
    setError(null)
    setSeconds(0)
    setMsgIdx(0)
    const start = Date.now()

    timerRef.current = setInterval(() => {
      setSeconds(s => s + 1)
      setMsgIdx(i => (i + 1) % MESSAGE_KEYS.length)
    }, 1800)

    try {
      // Real images in the PREVIEW: resolve {{wyber-image}} directives into
      // permanent generated-image URLs before building. Server-side generation
      // is idempotent (one ~$0.06 generation per unique image, cached in
      // storage; publish reuses the same cache), so rebuilds resolve in <1s.
      // Substitution happens on the BUILD REQUEST only — the saved source
      // keeps its tokens. Any failure falls back to sanitize's gradient
      // placeholders; the build itself is never blocked by imagery.
      let buildFiles = files as Record<string, { content?: string; language?: string }>
      const directives = extractImageDirectives(buildFiles)
      if (directives.length > 0 && project?.id) {
        setMakingPictures(true)
        let urls: Record<string, unknown> | null = null
        let reason: PictureReason | null = null
        try {
          // The server answers before its time limit with what is ready; ask again for the rest, as long as more keeps arriving.
          let wanted = directives
          for (let round = 0; round < 4 && wanted.length; round++) {
            const imgRes = await fetch('/api/images/resolve-directives', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ projectId: project.id, directives: wanted }),
            })
            const data = await imgRes.json()
            const got: Record<string, unknown> = data?.urls && typeof data.urls === 'object' ? data.urls : {}
            urls = { ...(urls ?? {}), ...got }
            reason = data?.reason === 'not-configured' || data?.reason === 'busy' ? data.reason : (imgRes.ok && data?.reason !== 'unfinished' ? null : 'failed')
            const left = wanted.filter(d => !got[d.token])
            if (data?.reason !== 'unfinished' || left.length === wanted.length) break
            wanted = left
          }
          // Everything arrived in the end.
          if (reason === 'failed' && urls && !missingPictures(directives.map(d => d.token), urls)) reason = null
          if (urls) {
            for (const [token, url] of Object.entries(urls)) {
              if (typeof url === 'string' && url) buildFiles = replaceTokenInFiles(buildFiles, token, url)
            }
          }
        } catch { reason = 'failed' /* gradients remain — never block the build on imagery */ }
        setPictureNoteText(pictureNote(directives.length, missingPictures(directives.map(d => d.token), urls), reason))
        setMakingPictures(false)
      } else {
        setPictureNoteText(null)
      }

      let builtHtml: string | null = null
      let buildError: string | null = null

      if (betaBundler) {
        // Beta: server-side Node.js esbuild via /api/web-bundle
        const sanitized = sanitizeFiles(buildFiles, { appId: project?.id })
        const res = await fetch('/api/web-bundle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ files: sanitized, projectId: project?.id }),
        })
        const data = await res.json() as { html?: string; error?: string }
        builtHtml = data.html || null
        buildError = data.error || null
      } else {
        // Primary: client-side esbuild-wasm bundler
        const fileMap: Record<string, string> = {}
        for (const [path, file] of Object.entries(buildFiles)) {
          const content = (file as { content?: string })?.content
          // Rejoin a string split by a newline at a token-limit seam (string-seam.ts); heals projects saved with one.
          if (content) fileMap[path] = repairStringSeams(path, content).content
        }
        const { js, css, error: bundleErr } = await bundleFiles(fileMap)
        if (js) builtHtml = generateHTML(js, css, project?.id || '')
        buildError = bundleErr || null
      }

      if (timerRef.current) clearInterval(timerRef.current)
      setElapsed(Math.round((Date.now() - start) / 100) / 10)

      if (builtHtml) {
        const blobUrl = URL.createObjectURL(new Blob([sandboxPreviewHtml(builtHtml, project?.id)], { type: 'text/html' }))
        if (html) lastGoodUrl.current = html
        setHtml(blobUrl)
        if (!buildError) {
          setError(null)
          if (isFirstBuild.current && Object.keys(files).length > 3 && !useEditorStore.getState().isGenerating) {
            isFirstBuild.current = false
            const isTemplate = !project?.first_prompt
            if (!isTemplate) setConfettiTrigger(c => c + 1)
          }
        } else {
          setError(buildError)
        }
      } else {
        setError(buildError || t('buildFailedFallback'))
      }
    } catch (e: any) {
      if (timerRef.current) clearInterval(timerRef.current)
      setError('Build error: ' + (e.message || String(e)))
    } finally {
      setBuilding(false)
      setMakingPictures(false)
    }
  }, [files, hasApp, building, project, html, t, betaBundler])

  useEffect(() => { buildRef.current = build }, [build])

  // Drain the queued build request once the in-flight build finishes.
  useEffect(() => {
    if (!building && pendingBuild.current) {
      pendingBuild.current = false
      buildRef.current()
    }
  }, [building])

  useEffect(() => {
    if (prevGenerating.current && !isGenerating && hasApp) {
      buildRef.current()
    }
    prevGenerating.current = isGenerating
  }, [isGenerating, hasApp])

  useEffect(() => {
    if (!hydrated || !hasApp || isGenerating) return
    const key = Object.keys(files).sort().map(p => `${p}:${hashStr((files[p] as any)?.content ?? '')}`).join('|')
    if (key === lastBuiltKey.current) return
    if (autoBuildTimer.current) clearTimeout(autoBuildTimer.current)
    autoBuildTimer.current = setTimeout(() => {
      buildRef.current()
    }, 600)
    return () => { if (autoBuildTimer.current) clearTimeout(autoBuildTimer.current) }
  }, [files, hydrated, hasApp, isGenerating])

  // Supabase FREE projects auto-pause after ~1 week of inactivity — the app
  // then looks broken (nothing loads or saves) with no visible cause, and
  // users blame the builder. Poll health when a Supabase connector exists and
  // offer a one-click restore. Fully isolated: any failure here only hides
  // the banner, never touches the preview state machine.
  const [dbHealth, setDbHealth] = useState<'paused' | 'restoring' | null>(null)
  const dbPollGen = useRef(0)
  // Derived render guard (instead of resetting state inside the effect):
  // stale health from a disconnected project simply stops rendering.
  const hasSupabaseConn = connectors.some(c => c.service === 'supabase')
  useEffect(() => {
    if (!project?.id || !hasSupabaseConn) return
    const gen = ++dbPollGen.current
    const check = async () => {
      try {
        const r = await fetch(`/api/connectors/supabase/health?projectId=${project.id}`)
        const d = await r.json() as { status?: string }
        if (dbPollGen.current !== gen) return
        if (d.status === 'paused') setDbHealth('paused')
        else if (d.status === 'restoring') setDbHealth('restoring')
        else setDbHealth(null)
      } catch { /* banner stays as-is; never disturb the preview */ }
    }
    check()
    const t = setInterval(check, 5 * 60_000)
    return () => { dbPollGen.current++; clearInterval(t) }
  }, [project?.id, hasSupabaseConn])

  // Plain function (not useCallback): only used as an onClick handler, and
  // the ref mutation inside trips the react-compiler memoization check.
  const restoreDb = async () => {
    if (!project?.id) return
    setDbHealth('restoring')
    try {
      const r = await fetch('/api/connectors/supabase/health', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: project.id, action: 'restore' }),
      })
      const d = await r.json() as { restored?: boolean }
      if (!d.restored) {
        // Can't restore from here (no OAuth) — reopen the connect modal so the
        // user can fix the connection; banner returns to paused.
        setDbHealth('paused')
        window.dispatchEvent(new CustomEvent('wyber-open-supabase'))
        return
      }
      // Poll until the project comes back (usually <1 min, cap ~4 min).
      const gen = ++dbPollGen.current
      for (let i = 0; i < 24; i++) {
        await new Promise(res => setTimeout(res, 10_000))
        if (dbPollGen.current !== gen) return
        try {
          const h = await fetch(`/api/connectors/supabase/health?projectId=${project.id}`)
          const hd = await h.json() as { status?: string }
          if (hd.status === 'ok') { setDbHealth(null); return }
        } catch { /* keep polling */ }
      }
    } catch { setDbHealth('paused') }
  }

  // When the current preview finished loading — runtime errors are only
  // treated as build-breaking within a grace window after this (see handler).
  const loadedAt = useRef(0)

  // First-build verification probe (flag-gated, off by default). ChatPanel
  // fires 'wyber-probe-request' once a first build finishes; we wait for the
  // rebuilt preview to settle, ask the bridge to walk the nav, and hand any
  // findings to the existing wyber-autofix lane — whose own repair caps
  // (MAX_AUTOFIX / MAX_TOTAL_REPAIR_PASSES) bound the cost. Runs at most once
  // per request and never throws into the editor.
  const probeBusy = useRef(false)
  useEffect(() => {
    if (!BUILD_PROBE_ENABLED) return
    const onProbe = async (e: Event) => {
      const spec = getProbeSpec((e as CustomEvent).detail?.projectType)
      if (!spec || probeBusy.current) return
      probeBusy.current = true
      try {
        for (let waited = 0; waited < 12000 && Date.now() - loadedAt.current < 2500; waited += 500) {
          await new Promise(r => setTimeout(r, 500))
        }
        const snapshot = await requestProbe(iframeRef.current)
        const issues = evaluateSnapshot(snapshot, spec)
        console.log('[probe] views=%d issues=%d', snapshot?.views.length ?? 0, issues.length, issues)
        if (issues.length > 0) {
          window.dispatchEvent(new CustomEvent('wyber-autofix', {
            detail: { continuation: true, prompt: buildProbeFixPrompt(issues) },
          }))
        }
      } catch (err) {
        console.warn('[probe] skipped:', err)
      } finally {
        probeBusy.current = false
      }
    }
    window.addEventListener('wyber-probe-request', onProbe)
    return () => window.removeEventListener('wyber-probe-request', onProbe)
  }, [])

  useEffect(() => {
    if (iframeRef.current && html) {
      // The frame is opaque-origin (lib/preview-sandbox.ts), so runtime errors
      // arrive via the relay baked into its HTML, not window.onerror injected
      // from here. Start the startup grace window now — errors can be relayed
      // before 'load' fires — and restart it on load.
      loadedAt.current = Date.now()
      loadPreviewFrame(iframeRef.current, html)
      const iframe = iframeRef.current
      const markLoaded = () => { loadedAt.current = Date.now() }
      iframe.addEventListener('load', markLoaded, { once: true })
      return () => iframe.removeEventListener('load', markLoaded)
    }
  }, [html])

  // Listen for messages from the preview iframe (element selection + runtime errors)
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== 'object') return
      if (e.data.type === 'wyber-element-selected') {
        const picked = {
          selector: e.data.selector || '',
          tag: e.data.tag || '',
          text: e.data.text || '',
          classes: e.data.classes || '',
          loc: e.data.loc || null,
          locText: e.data.locText || null,
          locIsSelf: e.data.locIsSelf === true,
          locCount: typeof e.data.locCount === 'number' ? e.data.locCount : 0,
          rect: e.data.rect || null,
          metrics: e.data.metrics || null,
          health: e.data.health ? { ...e.data.health, text: e.data.text || '' } : null,
        }
        // Route the pick to whichever feature currently owns selection mode —
        // Wyberman's "point and ask" reuses this same channel but explains the
        // element instead of opening the visual-edit instruction popup.
        if (selectionConsumer === 'wyberman') {
          window.dispatchEvent(new CustomEvent('wyberman-element-selected', { detail: picked }))
        } else {
          setSelectedEl(picked)
          setSelRect(picked.rect)
        }
      }
      if (e.data.type === 'wyber-selected-rect') setSelRect(e.data.rect || null)
      if (e.data.type === 'wyber-escape') setSelectedEl(null)
      if (e.data.type === 'wyber-colors') setColorSample(e.data.sample || null)
      // In-preview inline text edit committed (bridge's contentEditable path).
      // Fresh state via getState() — this handler's closure would otherwise
      // hold stale files.
      if (e.data.type === 'wyber-text-committed' && typeof e.data.newText === 'string' && e.data.oldText) {
        const st = useEditorStore.getState()
        // Same guard as Set text: only an element that is the one the loc points to, and not repeated.
        const guarded = e.data.locIsSelf === false || (typeof e.data.locCount === 'number' && e.data.locCount > 1)
        const r = guarded ? { ok: false as const, files: st.files, reason: 'ambiguous' as const } : applyTextEdit(st.files, e.data.loc, e.data.oldText, e.data.newText)
        if (r.ok) {
          st.setFiles(r.files as typeof st.files)
          if (st.project?.id) {
            void persistProjectFiles(st.project.id, r.files, (st.project as { userId?: string }).userId)
            const entry = entryFromFiles(st.files as Record<string, never>, r.files as Record<string, never>, { kind: 'text', label: describeTextEdit(String(e.data.tag || ''), String(e.data.oldText), e.data.newText), live: e.data.selector ? { selector: String(e.data.selector), text: String(e.data.oldText) } : undefined })
            if (entry) useVisualEditLog.getState().add(st.project.id, entry)
          }
        }
      }
      // Capture runtime errors from inside the iframe. Only errors within a
      // grace window after load count as build-breaking (startup crashes /
      // white screens). Errors thrown later — e.g. the user clicks a button
      // with a bug in its handler — used to blank a perfectly visible preview
      // and kick off the heal loop, which is the "preview keeps fluctuating"
      // behavior. Those are now logged but don't tear down the preview.
      if (e.data.type === 'wyber-runtime-error') {
        const runtimeErr = `Runtime error: ${e.data.message || 'Unknown error'}${e.data.source ? ` in ${e.data.source}` : ''}${e.data.lineno ? `:${e.data.lineno}` : ''}`
        console.warn('[Preview] Runtime error caught:', runtimeErr)
        const withinStartupWindow = Date.now() - loadedAt.current < 15_000
        if (!error && !fixing && !isGenerating && withinStartupWindow) {
          setError(runtimeErr)
          // Show the previous working build while self-heal repairs this one —
          // a startup crash otherwise leaves a blank white iframe on screen.
          if (lastGoodUrl.current && lastGoodUrl.current !== html) {
            setHtml(lastGoodUrl.current)
          }
        }
      }
      if (e.data.type === 'wyber-heartbeat') {
        lastHeartbeat.current = Date.now()
        if (hung) setHung(false)
        // A rebuild loads a fresh page with Select off. Tell it again if it should be on.
        if (needsEditModeResend(editModeRef.current, e.data)) iframeRef.current?.contentWindow?.postMessage({ type: 'wyber-edit-mode', on: true }, '*')
      }
      if (e.data.type === 'wyber-cors-error') {
        setCorsNotice({ message: String(e.data.message || ''), url: e.data.url })
      }
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [error, fixing, isGenerating, selectionConsumer, html, hung])

  // Reset the baseline whenever a new build/iframe load happens — otherwise
  // the OLD iframe's last heartbeat lingers and the watchdog below could fire
  // on the brand-new iframe before it's even had a chance to send its first
  // beat (postMessage + iframe navigation both take a moment).
  useEffect(() => { lastHeartbeat.current = Date.now(); setHung(false); setCorsNotice(null) }, [html])

  // Chrome (and other browsers) throttle setInterval in a backgrounded tab —
  // confirmed live with two builds open in two tabs: switching away from one
  // for more than ~10s stretched its heartbeat interval out and the watchdog
  // below fired "frozen" on a preview that was never actually stuck, just
  // sitting in a tab that wasn't focused. Reset the baseline the moment the
  // tab becomes visible again so a long background stint never counts against
  // it, and skip the check entirely while backgrounded.
  useEffect(() => {
    const onVisible = () => { if (!document.hidden) lastHeartbeat.current = Date.now() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  // Restore viewMode preference
  useEffect(() => {
    try {
      const saved = localStorage.getItem('wyber:preview-viewmode')
      if (saved === 'desktop' || saved === 'mobile') setViewMode(saved)
      const fw = parseInt(localStorage.getItem('wyber:preview-framewidth') || '', 10)
      if (Number.isFinite(fw) && fw >= 320) setFrameWidth(fw)
    } catch {}
  }, [])

  // Restore bundler preference (default is server-side; only override if user explicitly chose WASM)
  useEffect(() => {
    try {
      if (localStorage.getItem('wyber:beta-bundler') === 'false') setBetaBundler(false)
    } catch {}
  }, [])

  // Force rebuild when bundler mode is toggled so the difference is visible immediately
  const betaMountedRef = useRef(false)
  useEffect(() => {
    if (!betaMountedRef.current) { betaMountedRef.current = true; return }
    if (hasApp) { lastBuiltKey.current = ''; buildRef.current() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [betaBundler])

  // Measure content area for phone frame scaling
  useEffect(() => {
    const el = contentAreaRef.current
    if (!el) return
    const measure = () => setContentDims({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Re-assign iframe src when view mode switches (new iframe element mounts)
  useEffect(() => {
    if (iframeRef.current && html) loadPreviewFrame(iframeRef.current, html)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode])

  // Poll for a missed heartbeat. A generous 10s threshold (5x the 2s beat
  // interval) avoids false positives from normal GC pauses or heavy renders;
  // skipped entirely while building/erroring (those already have their own
  // handling) or while the tab is backgrounded (see above).
  useEffect(() => {
    if (!html || building || error) return
    const t = setInterval(() => {
      if (document.hidden) return
      if (Date.now() - lastHeartbeat.current > 10_000) setHung(true)
    }, 3000)
    return () => clearInterval(t)
  }, [html, building, error])

  // Tell the iframe when edit mode toggles
  const toggleEditMode = () => {
    const next = !editMode
    setEditMode(next)
    setSelectedEl(null)
    setSelectionConsumer(next ? 'visual-edit' : null)
    iframeRef.current?.contentWindow?.postMessage({ type: 'wyber-edit-mode', on: next }, '*')
  }

  // External features (e.g. Wyberman's "point and ask") can request the same
  // click-to-select mode without reaching into this component's iframe ref.
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { on: boolean; consumer: 'wyberman' } | undefined
      if (!detail) return
      setEditMode(detail.on)
      setSelectedEl(null)
      setSelectionConsumer(detail.on ? detail.consumer : null)
      iframeRef.current?.contentWindow?.postMessage({ type: 'wyber-edit-mode', on: detail.on }, '*')
    }
    window.addEventListener('wyber-request-edit-mode', handler)
    return () => window.removeEventListener('wyber-request-edit-mode', handler)
  }, [setSelectionConsumer])

  // Re-send edit mode state whenever the iframe reloads
  useEffect(() => {
    if (html && editMode) {
      const t = setTimeout(() => {
        iframeRef.current?.contentWindow?.postMessage({ type: 'wyber-edit-mode', on: true }, '*')
      }, 800)
      return () => clearTimeout(t)
    }
  }, [html, editMode])

  // ThemePanel's instant retheme: forward the override CSS into the iframe
  // (the bridge upserts <style id="wyber-theme-override"> — no rebuild).
  // Purely additive; touches nothing in the build/heal state machine.
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { css?: string } | undefined
      if (typeof detail?.css !== 'string') return
      iframeRef.current?.contentWindow?.postMessage({ type: 'wyber-apply-theme', css: detail.css }, '*')
    }
    window.addEventListener('wyber-apply-theme', handler)
    return () => window.removeEventListener('wyber-apply-theme', handler)
  }, [])

  // Total auto-heal attempts spent on the CURRENT user generation. Bounded so the
  // loop always converges — see the auto-heal effect below.
  const healTotal = useRef(0)
  const { setFiles } = useEditorStore()

  const setViewModeAndPersist = (m: 'desktop' | 'tablet' | 'mobile') => {
    const next = m === 'mobile' ? 'mobile' : 'desktop'
    setViewMode(next)
    if (m !== 'mobile') {
      const w = m === 'tablet' ? TABLET_WIDTH : null
      setFrameWidth(w)
      try { localStorage.setItem('wyber:preview-framewidth', w === null ? '' : String(w)) } catch {}
    }
    try { localStorage.setItem('wyber:preview-viewmode', next) } catch {}
  }

  const toggleBeta = () => {
    const next = !betaBundler
    setBetaBundler(next)
    try { localStorage.setItem('wyber:beta-bundler', String(next)) } catch {}
  }

  const tryToFix = useCallback(async () => {
    if (!error || fixing) return
    setFixing(true)
    lastBuiltKey.current = ''

    // Try auto-fix API first (instant, 0 credits)
    try {
      const fileMap: Record<string, string> = {}
      for (const [path, file] of Object.entries(files)) {
        if ((file as { content?: string })?.content) fileMap[path] = (file as { content: string }).content
      }

      const res = await fetch('/api/auto-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error: error.slice(0, 1000),
          files: fileMap,
          fileName: error.match(/in (src\/\S+)/)?.[1] || error.match(/(\S+\.tsx?)/)?.[1],
        }),
      })
      const data = await res.json() as { fixed: boolean; files?: Record<string, string>; filesChanged?: string[] }

      if (data.fixed && data.files) {
        const updatedFiles = { ...files }
        for (const [path, content] of Object.entries(data.files)) {
          const existing = updatedFiles[path] as { content: string; path: string; language: string } | undefined
          updatedFiles[path] = {
            path,
            content,
            language: existing?.language ?? 'typescript',
          }
        }
        setFiles(updatedFiles as typeof files)
        // Silent: do NOT announce the fix. The rebuild that follows looks like a
        // normal build, so the user never sees that anything was auto-fixed.
        setError(null)
        setFixing(false)
        // Persist the fix — this used to only call setFiles (client state),
        // never saving to the DB. Confirmed live: the preview rendered fine
        // (client state was correct) but the project row's `files`/`updated_at`
        // never changed, so a page reload (or anyone else opening the project)
        // reverted straight back to the broken file, silently undoing an
        // otherwise-successful fix. Same PATCH call PreviewPanel already uses
        // for the in-preview text-edit path a few lines up.
        // enforceConflict:false — self-heal runs as part of the same build
        // turn as ChatPanel's own save (see persist-project.ts) and can race
        // it the same way; confirmed live it produced a false "changed in
        // another tab" conflict against this tab's own, more recent save.
        if (project?.id) {
          void persistProjectFiles(project.id, updatedFiles, (project as { userId?: string }).userId, { enforceConflict: false })
        }
        return
      }
    } catch { /* fall through to chat-based fix */ }

    // Fallback: send to chat for AI fix
    const prompt = `The app failed to build with this error. Fix the exact file and syntax causing it, and return the corrected file(s):\n\n${error.slice(0, 600)}`
    window.dispatchEvent(new CustomEvent('wyber-autofix', { detail: { prompt } }))
    setTimeout(() => setFixing(false), 3000)
  }, [error, fixing, files, setFiles, project])

  // Auto-trigger self-heal on errors — BOUNDED so it always converges.
  // The budget is a TOTAL number of attempts per user-initiated generation, and
  // it is NOT reset when auto-fix rewrites files. The previous logic capped
  // "attempts per unique error" but reset that counter on every files change —
  // and tryToFix changes files — so the cap never bit and a build that failed
  // for any reason auto-fix couldn't resolve looped "Build failed → finishing
  // touches →…" forever. Once the budget is spent we stop and surface the error.
  // EMERGENCY STOPGAP (2026-09-11): cut from 3 — this budget is independent
  // of ChatPanel's MAX_TOTAL_REPAIR_PASSES, so the two together compounded
  // into repeated paid retries against failures that can't be fixed by
  // patching files (e.g. an incompatible dependency added by the model).
  // Revert once the two budgets are unified into one shared counter.
  const MAX_HEAL = 1
  // When heal gives up but an earlier build worked, fall back to that build in
  // the iframe (with an error strip on top) instead of a full-screen error —
  // a broken update (e.g. mid-connector integration) must never blank out a
  // previously working app.
  const [revertedToGood, setRevertedToGood] = useState(false)
  // Code the person typed themselves is never rewritten by self-heal: it would change their edit, or send it to a paid chat fix,
  // without being asked. The error is shown straight away instead, with the last working preview kept on screen.
  const handEdited = useRef(false)
  if (Object.values(files).some(f => (f as { isDirty?: boolean })?.isDirty)) handEdited.current = true
  useEffect(() => { handEdited.current = false }, [generationTurnSeq])
  useEffect(() => {
    if (error && !building && !isGenerating && !fixing) {
      if (healTotal.current >= MAX_HEAL || handEdited.current) {
        setHealFailed(true)
        if (lastGoodUrl.current) {
          setRevertedToGood(true)
          if (lastGoodUrl.current !== html) setHtml(lastGoodUrl.current)
        }
        return
      }
      setHealFailed(false)
      const delay = healTotal.current === 0 ? 1500 : 3000
      healTotal.current += 1
      const t = setTimeout(() => tryToFix(), delay)
      return () => clearTimeout(t)
    }
  }, [error, building, isGenerating, fixing, tryToFix, html])

  useEffect(() => { if (!error) { setHealFailed(false); setRevertedToGood(false) } }, [error])
  // Fresh heal budget only on a genuinely fresh user turn — never on the file
  // changes auto-fix itself makes (that was the original infinite loop), and
  // NOT on every isGenerating toggle: a staged agent-team build flips
  // isGenerating true/false once per stage (scaffold + up to 7 fill batches),
  // so keying off isGenerating let a single turn reset the 3-attempt heal
  // budget up to 8x — effectively ~24 free self-heal attempts per turn.
  // generationTurnSeq only bumps once per real turn (see ChatPanel), so this
  // now fires exactly once per turn regardless of how many stages it has.
  useEffect(() => { healTotal.current = 0; setHealFailed(false) }, [generationTurnSeq])

  // ── Visual Edits: LLM-free primary path ─────────────────────────────────
  // Text/color/size/spacing/radius edits write the SOURCE directly via
  // lib/visual-edit-apply (loc-based, unique-string fallback) — 0 credits.
  // The bridge live-patches the DOM for instant feedback while the normal
  // debounced rebuild catches up. Structural asks fall back to the normal
  // paid chat lane (real billing — never the free self-heal channel).
  const [textDraft, setTextDraft] = useState('')
  const [workingClasses, setWorkingClasses] = useState('')
  const [editStatus, setEditStatus] = useState<'idle' | 'applied' | 'notfound'>('idle')
  useEffect(() => {
    setTextDraft(selectedEl?.text ?? '')
    setWorkingClasses(selectedEl?.classes ?? '')
    setEditStatus('idle')
    setEditInstruction('')
    setRefusal(null)
    if (!selectedEl) setSelRect(null)
  }, [selectedEl])

  const persistFiles = (updated: typeof files) => {
    setFiles(updated)
    if (project?.id) {
      void persistProjectFiles(project.id, updated, (project as { userId?: string }).userId)
    }
  }

  // Every visual edit is written down in plain words, so it can be reviewed and taken back one by one.
  const logEdit = (before: typeof files, after: typeof files, meta: { kind: EditKind; label: string; live?: EditEntry['live'] }) => {
    if (!project?.id) return
    const entry = entryFromFiles(before as Record<string, never>, after as Record<string, never>, meta)
    if (entry) useVisualEditLog.getState().add(project.id, entry)
  }

  const refusalText = (code: TextRefusal | ApplyFailure): string => {
    switch (code) {
      case 'no-text': return t('refuseNoText')
      case 'no-loc': return t('refuseNoLoc')
      case 'not-the-element': return t('refuseNotElement')
      case 'repeated': return t('refuseRepeated')
      case 'ambiguous': return t('refuseAmbiguous')
      case 'unsafe-text': return t('refuseUnsafe')
      default: return t('refuseNotFound')
    }
  }

  const applyText = () => {
    if (!selectedEl) return
    const next = textDraft
    // Only the element's OWN text is ever matched in source, and only when the picked
    // node is the element the loc points to. Never the tagged ancestor's text.
    const block = textEditBlock({ text: selectedEl.text, loc: selectedEl.loc, locIsSelf: selectedEl.locIsSelf, locCount: selectedEl.locCount })
    if (block) { setRefusal(refusalText(block)); return }
    const r = applyTextEdit(files, selectedEl.loc, selectedEl.text, next)
    if (!r.ok) {
      if (r.reason !== 'unchanged') setRefusal(refusalText(r.reason ?? 'not-found'))
      return
    }
    setRefusal(null)
    persistFiles(r.files as typeof files)
    logEdit(files, r.files as typeof files, { kind: 'text', label: describeTextEdit(selectedEl.tag, selectedEl.text, next), live: { selector: selectedEl.selector, text: selectedEl.text } })
    iframeRef.current?.contentWindow?.postMessage({ type: 'wyber-set-text', selector: selectedEl.selector, text: next }, '*')
    setSelectedEl({ ...selectedEl, text: next.trim() })
    setEditStatus('applied')
  }

  const applyClasses = (nextClasses: string, paint?: { prop: 'color' | 'backgroundColor'; value: string }) => {
    if (!selectedEl || nextClasses === workingClasses) return
    const r = applyClassEdit(files, selectedEl.loc, workingClasses, nextClasses)
    if (!r.ok) { setEditStatus('notfound'); return }
    persistFiles(r.files as typeof files)
    const d = describeClassEdit(selectedEl.tag, workingClasses, nextClasses)
    logEdit(files, r.files as typeof files, { kind: d.kind, label: d.label, live: { selector: selectedEl.selector, className: workingClasses } })
    iframeRef.current?.contentWindow?.postMessage({ type: 'wyber-set-class', selector: selectedEl.selector, className: nextClasses, paint }, '*')
    setWorkingClasses(nextClasses)
    setEditStatus('applied')
  }

  const applyStep = (family: StepFamily, dir: 1 | -1) => applyClasses(stepClass(workingClasses, family, dir, family === 'text-size' ? selectedEl?.metrics?.fontSize : family === 'p' ? selectedEl?.metrics?.padding : selectedEl?.metrics?.radius))
  // token is a semantic name ('primary') or an arbitrary value ('[#c2410c]'); css is the colour the chip shows,
  // painted straight onto the element for instant feedback while the rebuild catches up.
  const applyColor = (prop: 'text' | 'bg', token: string, css?: string) =>
    applyClasses(setColorClass(workingClasses, prop, token), css ? { prop: prop === 'text' ? 'color' : 'backgroundColor', value: css } : undefined)

  // Take one logged edit back: only when that spot is still exactly as the edit left it (see undoEntry).
  const undoEdit = (entry: EditEntry): 'ok' | 'changed-since' | 'missing-file' => {
    const r = undoEntry(files as Record<string, never>, entry)
    if (!r.ok) return r.reason
    persistFiles(r.files as typeof files)
    if (project?.id) useVisualEditLog.getState().remove(project.id, entry.id)
    if (entry.live) {
      iframeRef.current?.contentWindow?.postMessage(entry.live.className !== undefined
        ? { type: 'wyber-set-class', selector: entry.live.selector, className: entry.live.className }
        : { type: 'wyber-set-text', selector: entry.live.selector, text: entry.live.text ?? '' }, '*')
    }
    setSelectedEl(null)
    return 'ok'
  }

  // Structural fallback — routes through the NORMAL chat dispatch (classify →
  // edit lane, standard credit charge), never the free self-heal channel.
  const sendAiEdit = () => {
    if (!selectedEl || !editInstruction.trim()) return
    const desc = `Edit this exact element (the user clicked it in the preview):
- Element: <${selectedEl.tag}>${selectedEl.classes ? ' with classes "' + selectedEl.classes + '"' : ''}${selectedEl.loc ? `\n- Source location: ${selectedEl.loc}` : ''}
- Text content: "${selectedEl.text}"
- CSS path: ${selectedEl.selector}

Change requested: ${editInstruction.trim()}`
    window.dispatchEvent(new CustomEvent('wyber:chat-prompt', { detail: desc }))
    setEditInstruction('')
    setSelectedEl(null)
    setEditMode(false)
    setSelectionConsumer(null)
    iframeRef.current?.contentWindow?.postMessage({ type: 'wyber-edit-mode', on: false }, '*')
  }

  // ── Select popover, colour chips, frame width, light/dark ─────────────────
  const hasDarkMode = useMemo(() => siteHasDarkMode(files as Record<string, { content?: string }>), [files])
  useEffect(() => { if (!hasDarkMode && scheme) setScheme(null) }, [hasDarkMode, scheme])
  // Re-send the chosen look after every rebuild (the iframe reloads and forgets it).
  useEffect(() => {
    if (!html || !scheme || !hasDarkMode) return
    const tm = setTimeout(() => iframeRef.current?.contentWindow?.postMessage({ type: 'wyber-set-scheme', mode: scheme }, '*'), 900)
    return () => clearTimeout(tm)
  }, [html, scheme, hasDarkMode, viewMode])

  // Ask the page which colours it really uses whenever something is picked.
  useEffect(() => {
    if (!selectedEl) return
    iframeRef.current?.contentWindow?.postMessage({ type: 'wyber-sample-colors', id: selectedEl.selector }, '*')
  }, [selectedEl?.selector]) // eslint-disable-line react-hooks/exhaustive-deps
  const textChips = useMemo(() => buildColorChips(colorSample, 'text'), [colorSample])
  const bgChips = useMemo(() => buildColorChips(colorSample, 'bg'), [colorSample])
  // Live page health for the picked element, from what the page really shows.
  const findings = useMemo(() => (selectedEl?.health ? checkHealth(selectedEl.health) : []), [selectedEl])
  // A chip that would leave the text hard to read is dimmed, and says so.
  const chipNote = (prop: 'text' | 'bg', css: string) => {
    const cc = selectedEl?.health ? chipContrast(prop, css, selectedEl.health) : null
    return { dim: !!cc && !cc.passes, tip: cc && !cc.passes ? ` · ${t('healthChipFail').replace('{ratio}', String(cc.ratio))}` : '' }
  }

  // Esc deselects (the bridge forwards Esc pressed inside the preview).
  useEffect(() => {
    if (!selectedEl) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelectedEl(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedEl])

  const popRef = useRef<HTMLDivElement>(null)
  const [popSize, setPopSize] = useState({ w: 340, h: 200 })
  useLayoutEffect(() => {
    const el = popRef.current
    if (el && (el.offsetWidth !== popSize.w || el.offsetHeight !== popSize.h)) setPopSize({ w: el.offsetWidth, h: el.offsetHeight })
  })
  const popWidth = Math.max(260, Math.min(360, contentDims.w - 16))
  const frameW = Math.min(frameWidth ?? contentDims.w, contentDims.w)
  const frameLeft = Math.max(0, (contentDims.w - frameW) / 2)
  const anchor = (() => {
    if (!selRect || viewMode === 'mobile') return null
    const f = iframeRef.current, c = contentAreaRef.current
    if (!f || !c) return null
    const fr = f.getBoundingClientRect(), cr = c.getBoundingClientRect()
    return { x: fr.left - cr.left + selRect.x, y: fr.top - cr.top + selRect.y, w: selRect.w, h: selRect.h }
  })()
  const popPlace = anchor ? placePopover(anchor, { w: popWidth, h: popSize.h }, { w: contentDims.w, h: contentDims.h }) : null
  const popDocked = viewMode === 'mobile' || !anchor || !popPlace || !anchorVisible(anchor, { w: contentDims.w, h: contentDims.h })

  const persistFrame = (w: number | null) => { try { localStorage.setItem('wyber:preview-framewidth', w === null ? '' : String(w)) } catch {} }
  const startFrameDrag = (side: 'l' | 'r') => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const target = e.currentTarget
    try { target.setPointerCapture(e.pointerId) } catch {}
    const startX = e.clientX
    const startW = frameWidth ?? contentDims.w
    let last: number | null = frameWidth
    setDragging(true)
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) * (side === 'r' ? 1 : -1)
      last = clampFrameWidth(startW + dx * 2, contentDims.w)
      setFrameWidth(last)
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
      setDragging(false)
      persistFrame(last)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }
  const activeKind = viewMode === 'mobile' ? 'mobile' : frameKind(frameWidth)

  const PHONE_BEZEL = 11
  const previewDevice = getDevice(previewDeviceId)
  const phoneFrameW = previewDevice.width + PHONE_BEZEL * 2
  const phoneFrameH = previewDevice.height + PHONE_BEZEL * 2
  const phoneScale = contentDims.w > 0 ? Math.min(
    (contentDims.h - 32) / phoneFrameH,
    (contentDims.w - 32) / phoneFrameW,
    1,
  ) : 1

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--bg-base, var(--app-bg))', position: 'relative' }}>
      <Confetti trigger={confettiTrigger} />
      {/* Toolbar */}
      <div style={{ height: 36, display: 'flex', alignItems: 'center', padding: '0 12px', gap: 8, borderBottom: '1px solid var(--ide-border, color-mix(in srgb, var(--app-text) 6%, transparent))', background: 'var(--bg-surface, var(--app-surface))', flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: '50%', flexShrink: 0, background: (building || fixing || (error && !healFailed)) ? 'var(--app-warn)' : healFailed ? 'var(--app-bad)' : html ? 'var(--app-ok)' : 'var(--app-text-3)', boxShadow: html && !error ? '0 0 6px rgba(34,197,94,0.4)' : (building || fixing || (error && !healFailed)) ? '0 0 6px rgba(245,158,11,0.4)' : 'none', transition: 'all 0.3s', animation: (fixing || (error && !healFailed)) ? 'pulse 1s ease infinite' : 'none' }} />
        <span style={{ flex: 1, fontSize: 12, color: 'var(--ide-text3, var(--app-text-3))', fontFamily: 'var(--brand-mono, monospace)' }}>
          {/* Auto-fix is presented as a normal build step — never surfaced as "self-healing"
              or a build error unless it genuinely can't recover (healFailed). */}
          {isGenerating ? t('writingLabel') : building && makingPictures ? `${MAKING_PICTURES_LABEL} (${seconds}s)` : building ? `${messages[msgIdx]} (${seconds}s)` : (fixing || (error && !healFailed)) ? messages[msgIdx] : healFailed ? t('buildFailedFallback') : elapsed ? (isShown(PREVIEW_BAR.buildTime, view) ? `${t('builtInPrefix')}${elapsed}s` : t('previewReady')) : hasApp ? t('readyLabel') : t('describeToBuildLabel')}
        </span>
        {html && !building && !error && (
          <button onClick={toggleEditMode} title={t('selectElementTitle')}
            style={{ background: editMode ? 'rgba(14,165,233,0.15)' : 'none', border: `1px solid ${editMode ? 'rgba(14,165,233,0.4)' : 'color-mix(in srgb, var(--app-text) 8%, transparent)'}`, borderRadius: 5, color: editMode ? 'var(--app-accent)' : 'var(--app-text-3)', cursor: 'pointer', padding: '2px 10px', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/></svg>
            {editMode ? t('selectingLabel') : view === 'developer' ? t('selectLabel') : t('clickToChange')}
          </button>
        )}
        {project?.id && <VisualEditStack projectId={project.id} undo={undoEdit} t={t} />}
        {html && !building && (
          <button onClick={() => build(true)} title={t('rebuildTitle')}
            style={{ background: 'none', border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', borderRadius: 5, color: 'var(--app-text-3)', cursor: 'pointer', padding: '2px 8px', fontSize: 12 }}>&#8634;</button>
        )}
        {/* Bundler toggle — server-side is default; WASM is the fallback */}
        {isShown(PREVIEW_BAR.bundler, view) && (
          <button onClick={toggleBeta} title={betaBundler ? 'Using server bundler — click to switch to in-browser WASM' : 'Using WASM bundler — click to switch back to server'}
            style={{ background: !betaBundler ? 'var(--sg-line)' : 'none', border: `1px solid ${!betaBundler ? 'rgba(245,158,11,0.35)' : 'var(--app-text-3)'}`, borderRadius: 5, color: !betaBundler ? 'var(--app-warn)' : 'var(--app-text-3)', cursor: 'pointer', padding: '2px 8px', fontSize: 12, fontWeight: 700, letterSpacing: '0.03em' }}>
            {!betaBundler ? '⚠ WASM' : '⚡'}
          </button>
        )}
        {/* Real <a>, not window.open: mobile browsers' popup blockers silently
            swallow window.open, which is why "open in new tab" never worked. */}
        {html && !building && !error && (
          <a href={html} target="_blank" rel="noopener noreferrer" title={t('openNewTabTitle')}
            style={{ background: 'none', border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', borderRadius: 5, color: 'var(--app-text-3)', cursor: 'pointer', padding: '2px 8px', fontSize: 12, textDecoration: 'none', lineHeight: '15px' }}>&#8599;</a>
        )}
        {html && !building && !error && <PagePicker noun="Pages" getFrame={previewWindow} />}
        {/* Desktop / Mobile view toggle — only once a preview exists */}
        {html && !building && !error && (
          <>
            <div style={{ display: 'flex', gap: 1, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--app-text-3)', borderRadius: 5, padding: 1 }}>
              <button onClick={() => setViewModeAndPersist('desktop')} title="Desktop view" aria-pressed={activeKind === 'desktop'}
                style={{ background: activeKind === 'desktop' ? 'rgba(255,255,255,0.1)' : 'none', border: 'none', borderRadius: 4, color: activeKind === 'desktop' ? 'var(--app-text-2)' : 'var(--app-text-3)', cursor: 'pointer', padding: '3px 7px', display: 'flex', alignItems: 'center' }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>
              </button>
              <button onClick={() => setViewModeAndPersist('tablet')} title={t('viewTabletTitle')} aria-pressed={activeKind === 'tablet' || activeKind === 'custom'}
                style={{ background: activeKind === 'tablet' || activeKind === 'custom' ? 'rgba(255,255,255,0.1)' : 'none', border: 'none', borderRadius: 4, color: activeKind === 'tablet' || activeKind === 'custom' ? 'var(--app-text-2)' : 'var(--app-text-3)', cursor: 'pointer', padding: '3px 7px', display: 'flex', alignItems: 'center' }}>
                <svg width="10" height="12" viewBox="0 0 18 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="1.5" y="1.5" width="15" height="21" rx="2.5"/><path d="M8 19.5h2"/></svg>
              </button>
              <button onClick={() => setViewModeAndPersist('mobile')} title="Mobile / game view" aria-pressed={activeKind === 'mobile'}
                style={{ background: activeKind === 'mobile' ? 'rgba(255,255,255,0.1)' : 'none', border: 'none', borderRadius: 4, color: activeKind === 'mobile' ? 'var(--app-text-2)' : 'var(--app-text-3)', cursor: 'pointer', padding: '3px 7px', display: 'flex', alignItems: 'center' }}>
                <svg width="9" height="11" viewBox="0 0 16 22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="1" width="14" height="20" rx="3"/><circle cx="8" cy="18" r="0.5" fill="currentColor"/></svg>
              </button>
            </div>
            {hasDarkMode && (
              <div style={{ display: 'flex', gap: 1, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 5, padding: 1 }}>
                <button onClick={() => setScheme('light')} title={t('schemeLightTitle')} aria-pressed={(scheme ?? 'light') === 'light'}
                  style={{ background: (scheme ?? 'light') === 'light' ? 'rgba(255,255,255,0.1)' : 'none', border: 'none', borderRadius: 4, color: (scheme ?? 'light') === 'light' ? '#d4d4d8' : '#8797ab', cursor: 'pointer', padding: '3px 7px', display: 'flex', alignItems: 'center' }}>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
                </button>
                <button onClick={() => setScheme('dark')} title={t('schemeDarkTitle')} aria-pressed={scheme === 'dark'}
                  style={{ background: scheme === 'dark' ? 'rgba(255,255,255,0.1)' : 'none', border: 'none', borderRadius: 4, color: scheme === 'dark' ? '#d4d4d8' : '#8797ab', cursor: 'pointer', padding: '3px 7px', display: 'flex', alignItems: 'center' }}>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>
                </button>
              </div>
            )}
            {viewMode === 'mobile' && (
              <select value={previewDeviceId} onChange={e => setPreviewDeviceId(e.target.value)}
                style={{ background: 'var(--app-raised)', color: 'var(--app-text-2)', border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', borderRadius: 5, fontSize: 12, padding: '2px 4px', cursor: 'pointer', outline: 'none', maxWidth: 120 }}>
                {DEVICES.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            )}
          </>
        )}
        {hasApp && !building && !html && !error && (
          <button onClick={() => build(true)}
            style={{ background: 'rgba(14,165,233,0.1)', border: '1px solid rgba(14,165,233,0.3)', borderRadius: 5, color: 'var(--app-accent)', cursor: 'pointer', padding: '2px 10px', fontSize: 12, fontWeight: 600 }}>
            {t('buildPreviewBtn')}
          </button>
        )}
      </div>

      {/* Pictures that could not be made: placeholders are showing, and this says so instead of leaving it a mystery. */}
      {pictureNoteText && !building && (
        <div role="status" style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '6px 12px', background: 'rgba(120,53,15,0.55)', borderBottom: '1px solid rgba(251,191,36,0.2)', fontSize: 12, color: '#fde68a' }}>
          <span>{pictureNoteText}</span>
          <button onClick={() => setPictureNoteText(null)} aria-label="Dismiss" style={{ background: 'none', border: 'none', color: '#fde68a', cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: 0 }}>&times;</button>
        </div>
      )}

      {/* Paused-database banner — Supabase free projects pause after ~1 week
          of inactivity; without this the app just silently stops persisting. */}
      {hasSupabaseConn && dbHealth === 'paused' && (
        <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '6px 12px', background: 'rgba(127,29,29,0.92)', borderBottom: '1px solid rgba(248,113,113,0.25)', fontSize: 12, color: '#fecaca' }}>
          <span>{t('dbPausedPre')}<strong>{t('dbPausedWord')}</strong>{t('dbPausedPost')}</span>
          <button onClick={restoreDb} style={{ background: 'var(--app-bad)', border: 'none', borderRadius: 6, color: 'var(--app-on-solid)', cursor: 'pointer', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', padding: '4px 12px' }}>{t('restoreNowBtn')}</button>
        </div>
      )}
      {hasSupabaseConn && dbHealth === 'restoring' && (
        <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', background: 'rgba(120,53,15,0.9)', borderBottom: '1px solid rgba(251,191,36,0.2)', fontSize: 12, color: '#fef3c7' }}>
          <div style={{ width: 11, height: 11, border: '2px solid rgba(251,191,36,0.25)', borderTopColor: 'var(--app-warn)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          <span>{t('restoringDbMsg')}</span>
        </div>
      )}

      {/* Hang watchdog banner (D5) — an infinite render loop or runaway
          synchronous code freezes the preview solid with no error ever
          firing; the missed-heartbeat check above is the only way to notice.
          Reload just re-navigates the iframe to the same build (cheap); if
          the loop is in the code itself, Rebuild/self-heal is the next step. */}
      {hung && (
        <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '6px 12px', background: 'rgba(127,29,29,0.92)', borderBottom: '1px solid rgba(248,113,113,0.25)', fontSize: 12, color: '#fecaca' }}>
          <span>{t('hungPre')}<strong>{t('hungWord')}</strong>{t('hungPost')}</span>
          <button
            onClick={() => { setHung(false); lastHeartbeat.current = Date.now(); if (iframeRef.current && html) loadPreviewFrame(iframeRef.current, html) }}
            style={{ background: 'var(--app-bad)', border: 'none', borderRadius: 6, color: 'var(--app-on-solid)', cursor: 'pointer', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', padding: '4px 12px' }}
          >{t('reloadPreviewBtn')}</button>
        </div>
      )}

      {/* CORS-blocked external API notice (D6) — informational only, never
          touches `error`/the preview; the app itself keeps running exactly as
          it would have without this banner. */}
      {corsNotice && (
        <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '6px 12px', background: 'rgba(120,53,15,0.9)', borderBottom: '1px solid rgba(251,191,36,0.2)', fontSize: 12, color: '#fef3c7' }}>
          <span>{t('corsPre')}{corsNotice.url ? <code style={{ background: 'color-mix(in srgb, var(--app-bg) 20%, transparent)', padding: '1px 5px', borderRadius: 4 }}>{corsNotice.url}</code> : t('corsExternalApiFallback')}{t('corsPost')}</span>
          <button onClick={() => setCorsNotice(null)} style={{ background: 'none', border: 'none', color: '#fef3c7', cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: '0 4px', opacity: 0.7 }}>&times;</button>
        </div>
      )}

      {/* Platform-level storage banner — not baked into generated code */}
      {html && !building && !connectors.some(c => c.service === 'supabase' || c.service === 'cloud-database') && (() => {
        const allContent = Object.values(files).map(f => (f as { content?: string })?.content ?? '').join('\n')
        const hasData = /useState[<(][^)]*\[\]|initialData\s*[=:]\s*\[|useState\(\[/.test(allContent)
        // WyberCloud-generated code has no Supabase/Firebase client at all — it
        // calls the public insert endpoint directly (see getWyberCloudContext
        // in api/generate/route.ts) — so it needs its own marker here too.
        // wyber-store is the platform's local-first persistence: data survives
        // a refresh, so "resets on page refresh" would be false (live: a todo
        // build kept its tasks across reload while showing this banner).
        const hasBackend = allContent.includes('supabase') || allContent.includes('createClient') || allContent.includes('firebase') || allContent.includes('/api/public/cloud-insert') || allContent.includes('wyber-store') || /\blocalStorage\b|\bindexedDB\b|\bidb\b|persist\(/.test(allContent)
        if (!hasData || hasBackend) return null
        return (
          <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '6px 12px', background: 'rgba(120,53,15,0.9)', borderBottom: '1px solid rgba(251,191,36,0.2)', fontSize: 12, color: '#fef3c7' }}>
            <span>{t('storageWarning')}</span>
            <button onClick={() => window.dispatchEvent(new CustomEvent('wyber-open-supabase'))} style={{ background: 'none', border: 'none', color: 'var(--app-warn)', cursor: 'pointer', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', padding: 0 }}>{t('connectSupabaseBtn')}</button>
          </div>
        )
      })()}

      {/* Content */}
      <div ref={contentAreaRef} style={{ flex: 1, minHeight: 0, position: 'relative', background: 'var(--bg-base, var(--app-bg))',
        ...(viewMode === 'mobile' ? { display: 'flex', alignItems: 'center', justifyContent: 'center' } : {})
      }}>
        {/* Visual-edit popover: floats next to the picked element (flips above or beside
            when there is no room) and docks to the bottom edge in the phone frame, so the
            page never gets pushed down. Direct source edits, 0 credits. */}
        {editMode && selectedEl && (
          <div ref={popRef} data-wyber-select-popover
            style={{
              position: 'absolute', zIndex: 30, boxSizing: 'border-box',
              padding: '10px 12px', background: 'var(--bg-surface, #0d1520)', border: '1px solid var(--brand-border-accent, rgba(14,165,233,0.35))',
              boxShadow: '0 14px 40px rgba(0,0,0,0.55)', display: 'flex', flexDirection: 'column', gap: 9, overflowY: 'auto',
              ...(popDocked
                ? { left: 8, right: 8, bottom: 8, maxHeight: '58%', borderRadius: 12 }
                : { left: popPlace!.left, top: popPlace!.top, width: popWidth, maxHeight: Math.max(160, contentDims.h - 16), borderRadius: 12 }),
            }}>
            <div style={{ fontSize: 12, color: 'var(--brand-accent, var(--app-accent))', display: 'flex', alignItems: 'center', gap: 6 }}>
              <code style={{ background: 'rgba(14,165,233,0.12)', padding: '1px 6px', borderRadius: 4, fontSize: 12 }}>&lt;{selectedEl.tag}&gt;</code>
              <MicroLabel style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textTransform: 'none' }}>
                {selectedEl.loc ?? selectedEl.selector}
              </MicroLabel>
              {editStatus === 'applied' && <MicroLabel color="var(--ide-green, var(--app-ok))">{t('savedFreeLabel')}</MicroLabel>}
              {editStatus === 'notfound' && <MicroLabel color="var(--ide-amber, var(--app-warn))">{t('cantMatchSourceLabel')}</MicroLabel>}
              <button onClick={() => setSelectedEl(null)} title={t('deselectTitle')} style={{ background: 'none', border: 'none', color: 'var(--ide-text3, var(--app-text-3))', cursor: 'pointer', fontSize: 13, lineHeight: 1, padding: '0 2px' }}>×</button>
            </div>

            {/* Text: only the element's own words. Set text refuses, in plain words, when it cannot be sure which element in the source this is. */}
            {selectedEl.text && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={textDraft}
                    onChange={e => { setTextDraft(e.target.value); setRefusal(null) }}
                    onKeyDown={e => { if (e.key === 'Enter') applyText() }}
                    placeholder={t('editTextPlaceholder')}
                    style={{ flex: 1, minWidth: 0, background: 'var(--bg-elevated, #111b28)', border: '1px solid var(--ide-border, rgba(255,255,255,0.1))', borderRadius: 7, color: 'var(--ide-text, #fafafa)', fontSize: 12, padding: '6px 10px', outline: 'none' }}
                  />
                  <button onClick={applyText} disabled={textDraft === selectedEl.text}
                    style={{ background: textDraft !== selectedEl.text ? 'var(--brand-accent, #0EA5E9)' : 'var(--bg-overlay, #162231)', color: 'white', border: 'none', borderRadius: 7, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: textDraft !== selectedEl.text ? 'pointer' : 'not-allowed', whiteSpace: 'nowrap' }}>
                    {t('setTextBtn')}
                  </button>
                </div>
                {refusal && <div role="status" style={{ fontSize: 11.5, lineHeight: 1.4, color: 'var(--ide-amber, #f59e0b)' }}>{refusal}</div>}
              </div>
            )}

            {/* Colour chips (the page's real colours) + steppers (with their value) */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, rowGap: 7 }}>
              {textChips.length > 0 && (
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <MicroLabel>{t('textColorLabel')}</MicroLabel>
                  {textChips.map(c => (
                    <button key={'t' + c.token} onClick={() => applyColor('text', c.token, c.css)} title={`text-${c.token.replace(/^\[|\]$/g, '')}${chipNote('text', c.css).tip}`} aria-label={`text ${c.label}`}
                      style={{ width: 16, height: 16, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.25)', background: c.css, cursor: 'pointer', padding: 0, opacity: chipNote('text', c.css).dim ? 0.4 : 1 }} />
                  ))}
                </span>
              )}
              {bgChips.length > 0 && (
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <MicroLabel>{t('bgColorLabel')}</MicroLabel>
                  {bgChips.map(c => (
                    <button key={'b' + c.token} onClick={() => applyColor('bg', c.token, c.css)} title={`bg-${c.token.replace(/^\[|\]$/g, '')}${chipNote('bg', c.css).tip}`} aria-label={`background ${c.label}`}
                      style={{ width: 16, height: 16, borderRadius: 4, border: '1px solid rgba(255,255,255,0.25)', background: c.css, cursor: 'pointer', padding: 0, opacity: chipNote('bg', c.css).dim ? 0.4 : 1 }} />
                  ))}
                </span>
              )}
              {([['text-size', 'sizeLabel', 'textSizeName'], ['p', 'padLabel', 'padName'], ['rounded', 'radiusLabel', 'radiusName']] as const).map(([family, labelKey, nameKey]) => {
                const m = selectedEl.metrics
                const now = family === 'text-size' ? m?.fontSize : family === 'p' ? m?.padding : m?.radius
                const dn = stepPreview(workingClasses, family, -1, now)
                const up = stepPreview(workingClasses, family, 1, now)
                const tip = (sp: typeof dn, dir: 1 | -1) => sp.atEdge
                  ? `${t(nameKey)} ${sp.current}${sp.current === 'full' ? '' : ' px'}, ${t(dir === 1 ? 'stepLargest' : 'stepSmallest')}`
                  : `${t(nameKey)} ${sp.current || '-'} ${t('stepToWord')} ${sp.next}${sp.next === 'full' ? '' : ' px'}`
                const btn = { width: 18, height: 18, borderRadius: 4, border: '1px solid var(--ide-border, rgba(255,255,255,0.1))', background: 'transparent', color: 'var(--ide-text2, #9aa8bb)', cursor: 'pointer', fontSize: 12, lineHeight: 1, padding: 0 } as const
                return (
                  <span key={family} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                    <MicroLabel>{t(labelKey)}</MicroLabel>
                    <button onClick={() => applyStep(family, -1)} title={tip(dn, -1)} aria-label={tip(dn, -1)} style={{ ...btn, opacity: dn.atEdge ? 0.4 : 1 }}>−</button>
                    <span title={tip(up, 1)} style={{ minWidth: 26, textAlign: 'center', fontSize: 11, fontVariantNumeric: 'tabular-nums', color: 'var(--ide-text, #e8eef7)' }}>{up.current || '-'}</span>
                    <button onClick={() => applyStep(family, 1)} title={tip(up, 1)} aria-label={tip(up, 1)} style={{ ...btn, opacity: up.atEdge ? 0.4 : 1 }}>+</button>
                  </span>
                )
              })}
            </div>

            <HealthNotes findings={findings} t={t} />

            {/* Structural fallback → normal paid edit lane, honestly labeled */}
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={editInstruction}
                onChange={e => setEditInstruction(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') sendAiEdit() }}
                placeholder={t('biggerChangePlaceholder')}
                style={{ flex: 1, minWidth: 0, background: 'var(--bg-elevated, var(--app-raised))', border: '1px solid var(--ide-border, rgba(255,255,255,0.1))', borderRadius: 7, color: 'var(--ide-text, var(--app-text))', fontSize: 12, padding: '6px 10px', outline: 'none' }}
              />
              <button onClick={sendAiEdit} disabled={!editInstruction.trim()}
                title={t('aiEditRateTitle')}
                style={{ background: editInstruction.trim() ? 'var(--brand-accent, var(--app-accent))' : 'var(--bg-overlay, #162231)', color: 'white', border: 'none', borderRadius: 7, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: editInstruction.trim() ? 'pointer' : 'not-allowed', whiteSpace: 'nowrap' }}>
                {t('aiEditPrefix')}{creditCost('small-edit', 'fast')}cr
              </button>
            </div>
          </div>
        )}
        {editMode && !selectedEl && selectionConsumer !== 'wyberman' && (
          <div style={{ position: 'absolute', bottom: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 29, pointerEvents: 'none', padding: '6px 12px', background: 'rgba(8,16,26,0.92)', border: '1px solid rgba(14,165,233,0.35)', borderRadius: 999, fontSize: 12, color: '#0EA5E9', whiteSpace: 'nowrap' }}>
            {t('clickToEditHint')}
          </div>
        )}

        {/* Width read-out while a width is set or being dragged */}
        {viewMode !== 'mobile' && (dragging || frameWidth !== null) && html && (
          <div aria-live="polite" style={{ position: 'absolute', top: 8, right: 10, zIndex: 28, pointerEvents: 'none', padding: '3px 9px', background: 'rgba(8,16,26,0.92)', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 999, fontSize: 11.5, fontVariantNumeric: 'tabular-nums', color: 'var(--app-text-2)' }}>
            {widthReadout(frameWidth, contentDims.w)}
          </div>
        )}

        {/* Drag handles: any width between 320 px and the full pane */}
        {viewMode !== 'mobile' && html && !building && !error && ([['l', frameLeft - 5], ['r', frameLeft + frameW - 5]] as const).map(([side, x]) => (
          <div key={side} role="separator" aria-orientation="vertical" aria-label={t('dragWidthTitle')} title={t('dragWidthTitle')}
            onPointerDown={startFrameDrag(side)}
            style={{ position: 'absolute', top: '50%', left: Math.max(0, Math.min(contentDims.w - 10, x)), width: 10, height: 56, marginTop: -28, zIndex: 27, cursor: 'ew-resize', touchAction: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ width: 4, height: 36, borderRadius: 2, background: dragging ? 'var(--app-accent)' : 'rgba(255,255,255,0.28)', boxShadow: '0 0 0 1px rgba(0,0,0,0.4)' }} />
          </div>
        ))}


        {/* A saved app takes a few seconds to arrive and build. Say that, not "nothing here yet". */}
        {!isGenerating && !html && !building && !fixing && !error && (!hydrated || hasApp) && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
            <AnimatedMark size={44} />
            <div role="status" style={{ fontSize: 14, color: 'var(--app-text)', fontWeight: 600 }}>{t('openingAppLabel')}</div>
          </div>
        )}

        {hydrated && !hasApp && !isGenerating && (
          <div className="ed-empty" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
            <i className="ed-ring" aria-hidden="true" /><i className="ed-ring ed-ring-2" aria-hidden="true" />
            <AnimatedMark size={52} state="idle" />
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(22px, 2.6vw, 34px)', fontWeight: 640, letterSpacing: '-0.035em', color: 'var(--app-text)', textAlign: 'center' }}>{t('emptyPreviewTitle')}</div>
            <div style={{ fontSize: 15, color: 'var(--app-text-2)', maxWidth: 340, textAlign: 'center', lineHeight: 1.55 }}>{t('emptyPreviewDesc')}</div>
          </div>
        )}

        {/* Full-screen "writing" state ONLY when there is no previous preview
            to show. Once a build exists it STAYS VISIBLE while the AI works —
            hiding a working app behind a spinner for a whole generation read
            as "the preview disappeared while it worked on Supabase". No
            floating pill over an existing preview: build state already shows
            in the chat bubble and the status strip above — a real user saw
            FOUR simultaneous "building" indicators and rightly called it out. */}
        {isGenerating && isFirstBuild.current && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 5, background: 'var(--app-bg)' }}>
            <iframe
              title="Build game"
              srcDoc={WYBER_GAME_SRC}
              sandbox="allow-scripts"
              style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
              onLoad={e => (e.currentTarget as HTMLIFrameElement).focus()}
            />
          </div>
        )}

        {/* One neutral "building" overlay covers the real build AND the silent
            auto-fix retries — the user can't tell a fix happened. The error
            screen below only shows if it genuinely can't recover (healFailed).
            Full-screen ONLY when there's no previous preview to show — once a
            preview exists, rebuilds keep it on screen (no blank-out flicker)
            with just a small pill announcing the update. */}
        {(building || fixing || (error && !healFailed)) && !isGenerating && !html && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, background: 'var(--app-bg)', zIndex: 5 }}>
            <AnimatedMark size={44} />
            <div role="status" style={{ fontSize: 14, color: 'var(--app-text)', fontWeight: 600 }}>{messages[msgIdx]}</div>
            <div style={{ fontSize: 12, color: 'var(--app-text-3)' }}>Building your app…</div>
          </div>
        )}
        {(building || fixing || (error && !healFailed)) && !isGenerating && html && (
          <div style={{ position: 'absolute', bottom: 14, left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 8, background: 'color-mix(in srgb, var(--app-surface) 92%, transparent)', border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', borderRadius: 20, padding: '6px 14px', zIndex: 6, animation: 'healIn 0.25s ease' }}>
            <div style={{ width: 12, height: 12, border: '2px solid rgba(14,165,233,0.2)', borderTopColor: 'var(--app-accent)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
            <span style={{ fontSize: 12, color: 'var(--app-text)', fontWeight: 600 }}>Updating preview…</span>
          </div>
        )}

        {/* Heal gave up but a previous build works — keep that on screen and
            surface the failure as a strip instead of nuking the preview. */}
        {error && !building && healFailed && revertedToGood && (
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '6px 12px', background: 'rgba(127,29,29,0.94)', borderBottom: '1px solid rgba(248,113,113,0.3)', fontSize: 12, color: '#fecaca', zIndex: 7 }}>
            <span style={{ minWidth: 0 }}>⚠ {handEdited.current ? 'Your edit doesn\u2019t build' : 'The latest update didn\u2019t build'}, showing your last working preview.<span style={{ display: 'block', marginTop: 2, fontFamily: 'monospace', fontSize: 11, color: '#fca5a5', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={error ?? ''}>{errorHeadline(error)}</span></span>
            <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              <button onClick={tryToFix} disabled={fixing} style={{ background: 'var(--app-bad)', border: 'none', borderRadius: 6, color: 'var(--app-on-solid)', cursor: fixing ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700, padding: '3px 10px' }}>{fixing ? 'Fixing…' : 'Try to fix'}</button>
              <button onClick={() => build(true)} style={{ background: 'none', border: '1px solid rgba(254,202,202,0.35)', borderRadius: 6, color: '#fecaca', cursor: 'pointer', fontSize: 12, fontWeight: 600, padding: '3px 10px' }}>Retry</button>
            </div>
          </div>
        )}

        {error && !building && healFailed && !revertedToGood && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, background: 'var(--app-bg)', zIndex: 5 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(239,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--app-bad)" strokeWidth="2" strokeLinecap="round"><path d="M12 9v4M12 17h.01"/><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/></svg>
            </div>
            <div style={{ fontSize: 13, color: 'var(--app-text-2)', textAlign: 'center', fontWeight: 600 }}>This build hit an error</div>
            <div style={{ fontSize: 12, color: 'var(--app-text-3)', textAlign: 'center', maxWidth: 420, fontFamily: 'monospace', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 120, overflow: 'auto', background: 'color-mix(in srgb, var(--app-text) 2%, transparent)', padding: '8px 12px', borderRadius: 6 }}>{error.slice(0, 400)}</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={tryToFix} disabled={fixing}
                style={{ padding: '8px 20px', borderRadius: 8, border: 'none', background: fixing ? 'var(--bg-elevated)' : 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 12, fontWeight: 700, cursor: fixing ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
                {fixing ? 'Sending to AI...' : '✦ Try to fix'}
              </button>
              <button onClick={() => build(true)} style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', background: 'transparent', color: 'var(--app-text-2)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Retry build</button>
            </div>
          </div>
        )}

        {viewMode === 'mobile' ? (
          /* Phone frame wrapper — scales to fit the content area */
          <div style={{ position: 'relative', flexShrink: 0, width: phoneFrameW * phoneScale, height: phoneFrameH * phoneScale }}>
            <div style={{
              width: phoneFrameW, height: phoneFrameH, padding: PHONE_BEZEL,
              background: 'var(--app-surface)', overflow: 'hidden',
              borderRadius: previewDevice.radius + PHONE_BEZEL,
              boxShadow: '0 0 0 2px #2a2a2e, 0 30px 80px color-mix(in srgb, var(--app-bg) 60%, transparent)',
              transform: `scale(${phoneScale})`, transformOrigin: 'top left',
              position: 'absolute', top: 0, left: 0,
            }}>
              <iframe ref={iframeRef} title="Wyber Preview"
                sandbox={EDITOR_PREVIEW_SANDBOX}
                style={{ width: previewDevice.width, height: previewDevice.height, border: 'none', borderRadius: previewDevice.radius, background: 'var(--app-bg)', display: 'block' }} />
              {/* Dynamic Island */}
              {previewDevice.notch === 'island' && (
                <div style={{ position: 'absolute', top: PHONE_BEZEL + 11, left: '50%', transform: 'translateX(-50%)', width: 118, height: 34, background: '#000', borderRadius: 20, pointerEvents: 'none', zIndex: 10 }} />
              )}
              {/* Notch */}
              {previewDevice.notch === 'notch' && (
                <div style={{ position: 'absolute', top: PHONE_BEZEL, left: '50%', transform: 'translateX(-50%)', width: 150, height: 30, background: '#000', borderBottomLeftRadius: 16, borderBottomRightRadius: 16, pointerEvents: 'none', zIndex: 10 }} />
              )}
              {/* Status bar */}
              <div style={{ position: 'absolute', top: PHONE_BEZEL, left: PHONE_BEZEL, right: PHONE_BEZEL, height: previewDevice.insets.top, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 20px', paddingTop: 4, fontSize: 13, fontWeight: 600, color: previewDevice.statusBar === 'light' ? 'var(--app-text)' : '#0A0A0B', pointerEvents: 'none', zIndex: 9 }}>
                <span>{previewDevice.os === 'ios' ? '9:41' : '12:30'}</span>
                <span style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}>
                  <span>●●●</span>
                  <span>{previewDevice.os === 'ios' ? 'ᯤ' : 'WiFi'}</span>
                  <span style={{ display: 'inline-block', width: 22, height: 11, border: `1.5px solid ${previewDevice.statusBar === 'light' ? '#fff' : '#0A0A0B'}`, borderRadius: 3, position: 'relative' }}>
                    <span style={{ position: 'absolute', inset: 2, right: '35%', background: previewDevice.statusBar === 'light' ? '#fff' : '#0A0A0B', borderRadius: 1 }} />
                  </span>
                </span>
              </div>
              {/* Home indicator / Android nav pill */}
              {previewDevice.insets.bottom > 0 && (
                <div style={{ position: 'absolute', bottom: PHONE_BEZEL + 8, left: '50%', transform: 'translateX(-50%)', width: previewDevice.os === 'ios' ? 134 : 108, height: previewDevice.os === 'ios' ? 5 : 4, borderRadius: 3, background: 'rgba(180,180,190,0.55)', pointerEvents: 'none', zIndex: 9 }} />
              )}
            </div>
          </div>
        ) : (
          <iframe
            ref={iframeRef}
            title="Wyber Preview"
            sandbox={EDITOR_PREVIEW_SANDBOX}
            style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, margin: '0 auto', width: frameWidth === null ? '100%' : frameWidth, maxWidth: '100%', height: '100%', border: 'none', display: html && (!error || (healFailed && revertedToGood)) ? 'block' : 'none', background: 'var(--app-bg)', boxShadow: frameWidth === null ? 'none' : '0 0 0 1px rgba(255,255,255,0.1), 0 18px 60px rgba(0,0,0,0.5)', pointerEvents: dragging ? 'none' : 'auto' }}
          />
        )}
      </div>
      <style>{`
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}
        @keyframes healIn{from{opacity:0;transform:translateX(-50%) translateY(8px)}to{opacity:1;transform:translateX(-50%) translateY(0)}}
      `}</style>
    </div>
  )
}
