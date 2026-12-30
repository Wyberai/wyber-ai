// Reading a reply: what the person actually wrote, and whether a person wrote it at all. Pure.

const QUOTE_STARTS = /^[ \t]*(>|On\b[^\n]{0,200}(\n[^\n]{0,100})?wrote:|-{2,}\s*Original Message|From:\s.+\n\s*(Sent|Date):|_{8,}|Unsubscribe:\s)/im

/** Without the email they were answering: ours ends in an "Unsubscribe:" line, which is not them asking. */
export function ownWords(text: string): string {
  const t = (text ?? '').replace(/\r\n/g, '\n').replace(/<blockquote[\s\S]*$/i, '').replace(/<\/?[a-z][^<>\n]*>/gi, ' ')
  const cut = t.search(QUOTE_STARTS)
  let head = cut >= 0 ? t.slice(0, cut) : t
  // They wrote underneath the quote instead: keep the lines that are not quoted.
  if (!head.trim()) head = t.split('\n').filter(l => !/^\s*>/.test(l) && !/wrote:\s*$/.test(l)).join('\n')
  return head.replace(/If you would rather not hear from us,[^\n]*/gi, '').replace(/Unsubscribe:\s*\S+/gi, '').trim()
}

/** Out-of-office and delivery notices: nobody is waiting on us. */
export function isAutoReply(subject: string, words: string): boolean {
  return /automatic reply|auto(matic)?[- ]?(reply|response)|autoreply|out of (the )?office|undeliverable|delivery (status|has failed)|mail delivery/i.test(subject)
    || /^\W*(thank you for your (e-?mail|message)[.,!]?\s*)?(i am|i'm|i will be) (currently )?(out of (the )?office|on (annual |medical |maternity |paternity )?leave|away from (the |my )?(office|desk|email))/i.test(words)
}

const FREE_MAIL = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'rediffmail.com', 'zoho.com', 'yandex.com', 'gmx.com'])
/** A company's own domain, so a colleague writing from it means the same company. */
export const companyDomain = (email: string): string | null => {
  const d = email.split('@')[1]
  return d && !FREE_MAIL.has(d) ? d : null
}
