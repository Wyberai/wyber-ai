// What the careers form offers. Shared by the page and the server.
export const LANGUAGES = ['Gujarati', 'Rajasthani', 'Hindi', 'English'] as const

/** Vercel rejects request bodies over 4.5 MB, so the CV stays well under that. */
export const MAX_CV_BYTES = 3 * 1024 * 1024
export const CV_ACCEPT = '.pdf,.doc,.docx'
