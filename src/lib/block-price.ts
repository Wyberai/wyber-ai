// What applying a component costs. Paid once per component per project: switching back to one already bought there is free, as is undo.
// Prices set 7 Dec 2026 at the founder's request to charge for applying components; they are the founder's to change.

import type { GalleryCategory } from './component-gallery'

export const BLOCK_PRICES = { small: 5, section: 10, immersive: 20 } as const

const IMMERSIVE: readonly GalleryCategory[] = ['Video and motion heroes', 'Scroll stories']
const SMALL: readonly GalleryCategory[] = ['Building blocks', 'Text effects', 'Cards', 'Forms', 'App and data', 'AI features', 'Extras', 'Product showcase']

export const blockPrice = (category: GalleryCategory): number =>
  IMMERSIVE.includes(category) ? BLOCK_PRICES.immersive : SMALL.includes(category) ? BLOCK_PRICES.small : BLOCK_PRICES.section

export const blockReason = (projectId: string, id: string) => `component:${projectId}:${id}`
