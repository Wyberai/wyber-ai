// The picture of each design, taken in a real browser and shipped with the site (public/gallery-previews).
// Made by: scripts/make-gallery-previews.mjs. A test fails when a design has none.
export const thumbUrl = (id: string) => `/gallery-previews/${id}.webp`
