// Which of the two the Social panel shows. The chat panel's buttons choose before the panel exists, so it is kept here.

export type SocialView = 'social' | 'competitors'
export const VIEW_EVENT = 'wyber-social-view'
let wanted: SocialView | null = null

export function firstView(): SocialView {
  if (wanted) return wanted
  // A notice in the bell says which to open.
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') === 'competitors' ? 'competitors' : 'social'
}

export function openSocial(view: SocialView): void {
  wanted = view
  window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'social' }))
  window.dispatchEvent(new CustomEvent(VIEW_EVENT, { detail: view }))
}
