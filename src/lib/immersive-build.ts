// When someone asks for video, motion or "wow", the build itself gets the motion first screen, not just a note to add one later.
// A plain request is built as before: calm pages stay the default, so sites do not all move the same way.

import { sectionsOnPage, swapSection } from './design-blocks'
import { addNativeBlock } from './native-blocks'
import { heroOnPage, readElement } from './hero-replace'

export const wantsImmersive = (prompt: string): boolean =>
  /\b(immersive|cinematic|video|animated|animations?|motion|parallax|scroll(ing)?[ -]effects?|wow|3[ -]?d(?!\s*print))\b/i.test(prompt)
  && !/\b(no|without|avoid|less)\s+(any\s+)?(heavy\s+)?(video|animations?|motion|parallax)\b/i.test(prompt)

export function makeImmersive(files: Record<string, string>, prompt: string, kind: 'website' | 'saas' | 'mobile', name = ''): Record<string, string> {
  if (!wantsImmersive(prompt)) return files
  if (kind === 'mobile') {
    const added = addNativeBlock(files, 'MotionHero', name)
    return added.ok ? { ...files, ...added.written } : files
  }
  for (const placed of sectionsOnPage(files)) {
    const source = files[placed.file]
    if (placed.option.category !== 'Hero' || heroOnPage(source) !== placed.option.id) continue
    const photo = Boolean(readElement(source, placed.option.id)?.attrs.media)
    // Asked for 3D: the screen that tilts into place as the page is scrolled.
    const target = /\b3[ -]?d\b/i.test(prompt) ? 'ProductStageHero' : /\bvideo\b/i.test(prompt) ? 'VideoHero' : photo ? 'CinematicHero' : 'AmbientHero'
    const swapped = swapSection(files, placed.file, placed.option.id, target)
    return swapped.ok ? { ...files, ...swapped.written } : files
  }
  return files
}
