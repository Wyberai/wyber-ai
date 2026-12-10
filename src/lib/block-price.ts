// What applying a component costs. Paid once per component per project: switching back to one already bought there is free, as is undo.
// Prices set 7 Dec 2026 at the founder's request to charge for applying components; they are the founder's to change.

import type { GalleryCategory } from './component-gallery'
import { MORE_CREDITS } from './ui-more'

export const BLOCK_PRICES = { small: 5, section: 10, immersive: 20 } as const

const IMMERSIVE: readonly GalleryCategory[] = ['Video and motion heroes', 'Scroll stories']
const SMALL: readonly GalleryCategory[] = ['Building blocks', 'Text effects', 'Cards', 'Forms', 'App and data', 'AI features', 'Extras', 'Product showcase']

const byCategory = (category: GalleryCategory): number =>
  IMMERSIVE.includes(category) ? BLOCK_PRICES.immersive : SMALL.includes(category) ? BLOCK_PRICES.small : BLOCK_PRICES.section

/** The price of one component. Pieces of the extra library carry their own (2 to 10); the rest are priced by category as before. */
export const blockPrice = (category: GalleryCategory, id?: string): number => (id && MORE_CREDITS[id]) || byCategory(category)

export const blockReason = (projectId: string, id: string) => `component:${projectId}:${id}`
