// A short screen recording of the preview, saved on the person's computer. The browser asks what to share every time.
export const MAX_DEMO_MS = 3 * 60_000

export const demoType = (supported: (type: string) => boolean) =>
  ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(supported) ?? ''

export const demoFileName = (project: string, type: string) =>
  `${project.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'app'}-demo.${type.startsWith('video/mp4') ? 'mp4' : 'webm'}`
