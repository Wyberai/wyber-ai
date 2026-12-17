/** The "messy week" in the homepage story. One list feeds both the DOM version (also the no-WebGL fallback) and the 3D scene. */
export type Note = {
  id: string
  title?: string
  lines: string[]
  quote?: boolean
  mono?: boolean
  bg: string
  /** world-space size and position for the 3D scene (units are roughly 1 = a fifth of the stage height) */
  w: number
  h: number
  pos: [number, number, number]
  rot: number
}

export const SENTENCE = 'A website for my made-to-order furniture studio: three collections, how a piece is made, and an estimator that shows a price range.'

export const NOTES: Note[] = [
  { id: 'book', title: 'Order book, November', lines: ['Walnut table, seats 6?', 'Oak desk, size to confirm', 'Deposit: ask Priya'], bg: '#fbf9f3', w: 2.3, h: 1.45, pos: [-2.3, 1.35, 0], rot: 0.05 },
  { id: 'q1', lines: ['“How much for a walnut', 'dining table that seats six?”'], quote: true, bg: '#fbf9f3', w: 2.5, h: 1.0, pos: [2.3, 1.5, 0.2], rot: -0.045 },
  { id: 'price', title: 'prices_OLD_v3.docx', lines: ['Dining table · from ?', 'Sideboard · depends', 'Desk · 1,200 – 2,000'], mono: true, bg: '#fbf9f3', w: 2.9, h: 1.5, pos: [0.1, -0.1, 0.4], rot: -0.02 },
  { id: 'sketch', title: 'Napkin sketch', lines: ['Dovetail drawers', 'white oak, oil finish'], bg: '#efe6b8', w: 2.0, h: 1.15, pos: [-2.4, -1.5, 0.3], rot: -0.05 },
  { id: 'q2', lines: ['“How long is the wait', 'for a made-to-order piece?”'], quote: true, bg: '#fbf9f3', w: 2.4, h: 0.95, pos: [2.4, -1.4, 0.1], rot: 0.035 },
]
