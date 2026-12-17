// The words for General view's security screen. Plain on purpose, and careful on one point: a check that finds nothing
// never says the app is safe, only what was looked for and not found.

export interface ScanFinding { table: string; severity: 'critical' | 'high' | 'medium' }
export interface ScanReport { reachable: boolean; findings: ScanFinding[]; publicRead: string[]; note?: string }

export type DataVerdict =
  | { kind: 'problem'; names: string[] }
  | { kind: 'unreachable' }
  | { kind: 'nothing-found'; open: string[] }

/** "customer_orders" → "customer orders". */
export const plainName = (table: string) => table.replace(/[_-]+/g, ' ').trim()

export function dataVerdict(report: ScanReport): DataVerdict {
  if (report.findings.length) return { kind: 'problem', names: [...new Set(report.findings.map(f => f.table))] }
  if (!report.reachable) return { kind: 'unreachable' }
  return { kind: 'nothing-found', open: report.publicRead }
}

/** What went wrong, without the service's own error text. */
export function plainScanError(status: number, message: string): { notConnected: boolean; text: string } {
  if (/not connected/i.test(message)) return { notConnected: true, text: 'WyberAi has no online customer data connected for this app, so there is nothing here for it to check.' }
  if (status === 429) return { notConnected: false, text: 'You have checked several times in a short while. Wait a few minutes and try again.' }
  if (status === 401) return { notConnected: false, text: 'Please sign in again, then try the check.' }
  return { notConnected: false, text: 'The check did not finish. Please try again.' }
}

export const plainFixError = (message: string) => /OAuth|Management|Reconnect/i.test(message)
  ? 'WyberAi was not given permission to change your saved data. Disconnect it, then connect it again using the one-click button.'
  : 'WyberAi could not make the change. Please try again, or ask for help.'

/** Put in the chat box for the person to send. It names the files and never repeats the key itself. */
export const removeKeyRequest = (files: string[]) =>
  `Remove the private key written into ${files.join(', ')}. Do not put any private key in the app’s code. If a feature needs one, keep it out of the app and tell me in plain words what I need to do.`
