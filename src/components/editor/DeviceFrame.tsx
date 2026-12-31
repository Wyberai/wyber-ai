'use client'
import { useMemo, useRef, useState, useEffect, useLayoutEffect } from 'react'
import type { Device } from '@/lib/devices'
import { buildPreviewHtml, type PreviewPlatform } from '@/lib/rnw-preview/shell'
import { WYBER_PAGES_SRC } from '@/lib/wyber-preview/pages'
import { EDITOR_PREVIEW_SANDBOX, sandboxPreviewHtml, usePreviewStorageBridge, isFromFrame } from '@/lib/preview-sandbox'
import { useEditorStore } from '@/store/editor'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CORE_UI_STRINGS } from '@/lib/i18n/dict/editor-core-ui'

interface Props {
  device: Device
  js: string | null            // compiled RN-web bundle; null = nothing to show yet
  platform: PreviewPlatform
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

// Renders a generated RN-web app inside a to-scale phone/tablet bezel.
// The bundle (`js`) is platform-agnostic; we wrap it with per-device globals
// (platform + insets) so switching device/platform is a pure client re-render —
// no server round-trip. A sandboxed blob iframe keeps a crashing app isolated.
//
// SIZING (why this is defensive): the panel's flex container can momentarily
// report ~0 height in the editor layout, which previously drove `scale` to 0/
// negative and collapsed the whole frame to a black void. We derive the
// available box from BOTH the measured container AND a window-based floor, and
// clamp scale to a positive range, so the bezel is ALWAYS visible.
export function DeviceFrame({ device, js, platform }: Props) {
  const t = useT(EDITOR_CORE_UI_STRINGS)
  const wrapRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const projectId = useEditorStore(s => s.project?.id)
  usePreviewStorageBridge(() => frameRef.current, projectId)
  const [box, setBox] = useState<{ h: number; w: number }>(() => ({
    h: typeof window !== 'undefined' ? window.innerHeight - 120 : 720,
    w: typeof window !== 'undefined' ? Math.min(520, window.innerWidth) : 420,
  }))

  // Measure the real container, but never trust a near-zero value — floor it to
  // a window-derived size (mirrors the proven Expo bezel, which never blanked).
  useLayoutEffect(() => {
    const measure = () => {
      const el = wrapRef.current
      const winH = typeof window !== 'undefined' ? window.innerHeight : 720
      const winW = typeof window !== 'undefined' ? window.innerWidth : 420
      const cH = el?.clientHeight ?? 0
      const cW = el?.clientWidth ?? 0
      setBox({
        h: Math.max(cH, winH - 120, 360),
        w: Math.max(cW, Math.min(winW, 480) - 20, 280),
      })
    }
    measure()
    let ro: ResizeObserver | undefined
    if (typeof ResizeObserver !== 'undefined' && wrapRef.current) {
      ro = new ResizeObserver(measure)
      ro.observe(wrapRef.current)
    }
    window.addEventListener('resize', measure)
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure) }
  }, [])

  const BEZEL = 10
  const frameW = device.width + BEZEL * 2
  const frameH = device.height + BEZEL * 2
  const scale = clamp(Math.min((box.h - 20) / frameH, (box.w - 20) / frameW), 0.2, 1)

  const html = useMemo(
    // The screen picker's listener is added here, for the editor only: published and shared apps do not carry it.
    () => (js ? buildPreviewHtml(js, { platform, insets: device.insets }).replace('</body>', () => `<script>${WYBER_PAGES_SRC}</script></body>`) : null),
    [js, platform, device.insets],
  )

  // Opaque-origin frame (no allow-same-origin — see lib/preview-sandbox.ts).
  // react-native-web / react-dom throw on storage access in an opaque origin
  // and the preview blanks, so the HTML carries the storage shim, which gives
  // them working localStorage/sessionStorage/cookie before anything boots.
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const prevBlob = useRef<string | null>(null)
  useEffect(() => {
    if (!html) { setBlobUrl(null); return }
    const url = URL.createObjectURL(new Blob([sandboxPreviewHtml(html, projectId, { relayErrors: false })], { type: 'text/html' }))
    if (prevBlob.current) URL.revokeObjectURL(prevBlob.current)
    prevBlob.current = url
    setBlobUrl(url)
    return () => { URL.revokeObjectURL(url); if (prevBlob.current === url) prevBlob.current = null }
  }, [html, projectId])

  // Surface a runtime failure INSIDE the bezel instead of a black void. The
  // shell postMessages { type:'wyber-preview-error' } on any boot/async error.
  const [runtimeError, setRuntimeError] = useState<{ message: string; detail: string } | null>(null)
  useEffect(() => {
    setRuntimeError(null) // reset when the app rebuilds / device changes
    const onMsg = (e: MessageEvent) => {
      if (!isFromFrame(e, frameRef.current)) return
      if (e.data && e.data.type === 'wyber-preview-error') {
        setRuntimeError({ message: String(e.data.message || 'error'), detail: String(e.data.detail || '') })
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [blobUrl])

  const statusColor = device.statusBar === 'light' ? '#fff' : '#0A0A0B'

  return (
    <div ref={wrapRef} style={{ width: '100%', height: '100%', minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <div style={{ width: frameW * scale, height: frameH * scale, position: 'relative', flexShrink: 0 }}>
        <div
          style={{
            width: frameW, height: frameH,
            transform: `scale(${scale})`, transformOrigin: 'top left',
            borderRadius: device.radius + BEZEL,
            background: 'var(--app-surface)',
            boxShadow: '0 0 0 2px #2a2a2e, 0 30px 80px color-mix(in srgb, var(--app-bg) 60%, transparent)',
            padding: BEZEL,
            position: 'absolute', top: 0, left: 0,
          }}
        >
          <div style={{ position: 'relative', width: device.width, height: device.height, borderRadius: device.radius, overflow: 'hidden', background: 'var(--app-surface)' }}>
            {/* App surface — always renders SOMETHING (app, spinner, or error) */}
            {runtimeError ? (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 20, textAlign: 'center', gap: 8, overflow: 'auto' }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--app-text)' }}>{t('deviceFramePreviewUnavailableTitle')}</div>
                <div style={{ fontSize: 12, color: 'var(--app-text-2)', lineHeight: 1.5, maxWidth: 240 }}>{t('deviceFramePreviewUnavailableHint')}</div>
                {runtimeError.message && (
                  <div style={{ marginTop: 8, padding: '8px 10px', background: 'color-mix(in srgb, var(--app-bg) 35%, transparent)', borderRadius: 8, maxWidth: 260, textAlign: 'left' }}>
                    <div style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--app-bad)', wordBreak: 'break-word', lineHeight: 1.5 }}>{runtimeError.message}</div>
                    {runtimeError.detail && <div style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--app-text-3)', marginTop: 4, wordBreak: 'break-word', maxHeight: 80, overflow: 'hidden' }}>{runtimeError.detail}</div>}
                  </div>
                )}
              </div>
            ) : blobUrl ? (
              <iframe
                key={blobUrl}
                src={blobUrl}
                ref={frameRef}
                sandbox={EDITOR_PREVIEW_SANDBOX}
                style={{ width: '100%', height: '100%', border: 'none', display: 'block', background: 'var(--app-surface)' }}
                title={`${device.name} ${t('deviceFramePreviewTitleSuffix')}`}
              />
            ) : (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
                <div style={{ width: 24, height: 24, border: '2px solid rgba(14,165,233,0.2)', borderTopColor: 'var(--app-accent)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                <div style={{ fontSize: 12, color: 'var(--app-text-3)' }}>{t('deviceFrameLoadingPreview')}</div>
              </div>
            )}

            {/* Faux status bar (time + signal/battery) sitting in the top inset */}
            <div style={{
              position: 'absolute', top: 0, left: 0, right: 0, height: Math.max(20, device.insets.top - 6),
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '0 22px', paddingTop: 4, pointerEvents: 'none',
              fontSize: 13, fontWeight: 600, color: statusColor,
              fontFamily: '-apple-system, system-ui, sans-serif',
            }}>
              <span>{device.os === 'ios' ? '9:41' : '12:30'}</span>
              <span style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 12 }}>
                <span>●●●</span>
                <span>{device.os === 'ios' ? 'ᯤ' : 'Wi-Fi'}</span>
                <span style={{ display: 'inline-block', width: 22, height: 11, border: `1px solid ${statusColor}`, borderRadius: 3, position: 'relative' }}>
                  <span style={{ position: 'absolute', inset: 1.5, right: '35%', background: statusColor, borderRadius: 1 }} />
                </span>
              </span>
            </div>

            {/* Cutout */}
            {device.notch === 'notch' && (
              <div style={{ position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)', width: 160, height: 30, background: '#000', borderBottomLeftRadius: 18, borderBottomRightRadius: 18 }} />
            )}
            {device.notch === 'island' && (
              <div style={{ position: 'absolute', top: 11, left: '50%', transform: 'translateX(-50%)', width: 118, height: 34, background: '#000', borderRadius: 20 }} />
            )}
            {device.notch === 'punch-hole' && (
              <div style={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', width: 12, height: 12, background: '#000', borderRadius: '50%' }} />
            )}

            {/* Android nav pill / iOS home indicator */}
            {device.insets.bottom > 0 && (
              <div style={{
                position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)',
                width: device.os === 'ios' ? 134 : 108, height: device.os === 'ios' ? 5 : 4,
                borderRadius: 3, background: 'rgba(180,180,190,0.55)', pointerEvents: 'none',
              }} />
            )}
          </div>
        </div>
      </div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}
