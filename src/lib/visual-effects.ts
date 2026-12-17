// 3D, scroll effects and photo showcases, built only when the person asks for them. The block is added to that request
// alone, so every other build is unchanged.

const ASKS = /\b(3[- ]?d)\b(?![- ]?(print|printer|printing|secure))|\bthree[- ]dimensional\b|\bparallax\b|\bscroll(?:ing)?[- ]?(?:based |driven |triggered )?(?:effects?|animations?|story(?:telling)?|transitions?)\b|\banimat(?:e|ed|ion|ions) (?:on|while|as (?:you|i|they)) scroll|\b(?:flip(?:ping)? through|360[- ]?(?:degree|°)? (?:view|showcase|spin)|lookbook|(?:photo|product|image) (?:showcase|carousel in 3d))/i

/** True when the request itself asks for 3D, scroll-driven motion or a showcase. "No 3D" does not count. */
export function asksForVisualEffects(request: string): boolean {
  const text = String(request ?? '')
  const match = ASKS.exec(text)
  if (!match) return false
  const before = text.slice(Math.max(0, match.index - 30), match.index)
  return !/\b(no|not|without|don'?t|do not|avoid|remove|never)\b[^.!?\n]{0,25}$/i.test(before)
}

export const VISUAL_EFFECTS_CONTRACT = `

=== VISUAL EFFECTS THE USER ASKED FOR (for these effects only, this overrides design-direction limits on motion) ===
Build what was asked, as the one standout moment of the page, and keep the rest calm.
V1 TOOLS: use CSS 3D transforms, framer-motion scroll hooks and the motion components already in the project. Add no new package. Real 3D models and WebGL scenes are not available: if the request needs one, build the closest effect with layered images and say so in one line.
V2 THE USER'S PHOTOS: when they supplied photos, the showcase is made from those photos, shown as they are. Never replace, redraw or restyle their products with generated images. With no photos, use clearly replaceable images and say which to replace.
V3 PHONES FIRST: it must work at 375 pixels wide with touch (swipe or tap, never hover only), with no horizontal page scroll and no trapped or hijacked scrolling.
V4 SPEED AND ACCESS: animate only transform and opacity, lazy-load images below the first screen, give every control a label and keyboard use, and under prefers-reduced-motion show the same content without movement.
V5 CONTENT FIRST: all text and actions are readable before any animation runs and if it never runs.
=== END OF VISUAL EFFECTS ===`
