import { describe, it, expect } from 'vitest'
import { WYBER_UI_MORE_SOURCE } from './index'
import { WYBER_SECTIONS_SOURCE } from '../wyber-sections'

// The one design language of the component library. These are the rules every piece follows, so the set looks like one product.
//   Radius  : rounded-md (chips, tiny bars)  rounded-lg (buttons, inputs)  rounded-xl / rounded-2xl (cards, panels)  rounded-full (pills, avatars).
//             Nothing bigger than rounded-2xl, and no bare "rounded".
//   Type    : text-xs / sm / base for interface text; lg to 7xl only for headings. No pixel sizes (text-[13px]).
//   Colour  : semantic tokens only (bg-primary, text-muted-foreground, border-border ...). No palette names, no hex.
//   Shadow  : none, shadow-sm, shadow-md or shadow-lg. No arbitrary shadows (the one hard offset shadow of BtnHardShadow is its whole point).
//   Motion  : transitions are 150 to 500 ms; anything longer is an ambient loop, not feedback.
const sources: [string, string][] = [['ui-more', WYBER_UI_MORE_SOURCE], ['sections', WYBER_SECTIONS_SOURCE]]

describe('the design language', () => {
  for (const [name, src] of sources) {
    it(`${name}: keeps to the radius scale (nothing past rounded-2xl)`, () => {
      expect(src.match(/rounded-3xl|rounded-\[/g) ?? []).toEqual([])
    })
    it(`${name}: uses no pixel font sizes and no arbitrary shadows`, () => {
      expect(src.match(/text-\[\d+px\]|shadow-\[(?!4px_4px_0_0_hsl)/g) ?? []).toEqual([])
    })
    it(`${name}: uses no palette colours (tokens only)`, () => {
      expect(src.match(/className="[^"]*\b(?:bg|text|border)-(?:zinc|slate|gray|neutral|stone|red|blue|green|indigo|violet|purple|pink|amber|yellow|orange|emerald|sky|cyan|teal)-\d{2,3}\b/g) ?? []).toEqual([])
    })
  }
})
