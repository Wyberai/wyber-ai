// What kind of device, browser and system a visit came from, read from the browser's own description. Crawlers and monitors are
// recognised so they can be left out of the numbers: a visitor count that includes Google's crawler is not a visitor count.

export type Device = 'mobile' | 'tablet' | 'desktop'
export interface Agent { bot: boolean; device: Device; browser: string; os: string }

const BOT = /bot\b|crawl|spider|slurp|facebookexternalhit|embedly|preview|headless|lighthouse|pingdom|uptime|monitor|curl\/|wget|python-requests|axios|node-fetch|go-http|java\/|vercel|whatsapp\/|telegrambot|discord|slack/i

export function parseAgent(ua: string | null | undefined): Agent {
  const s = ua ?? ''
  if (!s || BOT.test(s)) return { bot: true, device: 'desktop', browser: 'Other', os: 'Other' }
  const tablet = /iPad|Tablet|Android(?!.*Mobile)/i.test(s)
  const mobile = /Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(s)
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\/|Opera/.test(s) ? 'Opera' : /SamsungBrowser/.test(s) ? 'Samsung Internet' : /Firefox\//.test(s) ? 'Firefox' : /(Chrome|CriOS)\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : 'Other'
  const os = /Android/.test(s) ? 'Android' : /iPhone|iPad|iPod/.test(s) ? 'iOS' : /Windows/.test(s) ? 'Windows' : /Mac OS X|Macintosh/.test(s) ? 'macOS' : /CrOS/.test(s) ? 'ChromeOS' : /Linux/.test(s) ? 'Linux' : 'Other'
  return { bot: false, device: tablet ? 'tablet' : mobile ? 'mobile' : 'desktop', browser, os }
}
