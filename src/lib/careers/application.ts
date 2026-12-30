// Server side of the careers form: check what was sent, including that the CV really is a PDF or Word file.
import { LANGUAGES, MAX_CV_BYTES } from './options'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Extension, the content type we send it as, and the bytes such a file starts with.
const CV_TYPES = [
  { ext: 'pdf', type: 'application/pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  { ext: 'docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: [0x50, 0x4b, 0x03, 0x04] },
  { ext: 'doc', type: 'application/msword', magic: [0xd0, 0xcf, 0x11, 0xe0] },
] as const

export type Application = {
  name: string; email: string; phone: string; city: string; languages: string[]
  cv: { filename: string; content: string; content_type: string }
}

const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

export async function readApplication(form: FormData): Promise<{ ok: true; application: Application } | { ok: false; error: string }> {
  const fail = (error: string) => ({ ok: false as const, error })
  const name = line(form.get('name'), 80), email = line(form.get('email'), 120), phone = line(form.get('phone'), 20)
  const city = line(form.get('city'), 80)
  if (!name) return fail('Please add your name.')
  if (!EMAIL_RE.test(email)) return fail('Please enter a valid email address.')
  if (phone.replace(/\D/g, '').length < 10) return fail('Please enter a valid phone number.')
  if (!city) return fail('Please add your city.')
  const sent = form.getAll('languages')
  const languages = LANGUAGES.filter(l => sent.includes(l))
  if (!languages.length) return fail('Please tick the languages you speak.')
  if (form.get('consent') !== 'yes') return fail('Please agree to us using these details for your application.')

  const file = form.get('cv')
  if (!(file instanceof File) || !file.size) return fail('Please attach your CV.')
  if (file.size > MAX_CV_BYTES) return fail('Your CV is larger than 3 MB. Please attach a smaller file.')
  const bytes = Buffer.from(await file.arrayBuffer())
  const kind = CV_TYPES.find(t => file.name.toLowerCase().endsWith(`.${t.ext}`) && t.magic.every((b, i) => bytes[i] === b))
  if (!kind) return fail('Please attach your CV as a PDF or Word file.')

  // The applicant's own file name is not reused: the attachment is named after them.
  const safeName = name.replace(/[^\p{L}\p{N} ]/gu, '').trim() || 'applicant'
  return { ok: true, application: {
    name, email, phone, city, languages,
    cv: { filename: `CV ${safeName}.${kind.ext}`, content: bytes.toString('base64'), content_type: kind.type },
  } }
}
