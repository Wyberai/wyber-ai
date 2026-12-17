// The way from "I have an idea" to "this keeps running with real customers": the few things a business app needs, in the order
// to do them, worked out from what the project already has. Pure. Only steps that apply to this project are listed, and each one
// maps to something that works today. Nothing here claims to know more than the project's files and two facts about it.

import { codeText, dataModeOf, looksLikeItNeedsSharedData } from '../data-mode'
import { hasSignIn } from '../has-sign-in'
import { CLIENT_PATH } from '../app-functions/client-file'

type FileVal = { content?: string } | string | undefined
export type Files = Record<string, FileVal>

export type StepAction =
  | { kind: 'supabase' }
  | { kind: 'tab'; tab: string }
  | { kind: 'publish' }
  | { kind: 'prompt'; text: string }

export interface Step { id: 'data' | 'login' | 'roles' | 'payments' | 'publish' | 'copy'; title: string; why: string; done: boolean; action: StepAction }
export interface Path { steps: Step[]; done: number; total: number; next: Step | null }
export interface PathInput { projectType?: string; files: Files; published: boolean; copyTaken: boolean }

const text = (v: FileVal) => (typeof v === 'string' ? v : v?.content ?? '')
const ROLES = /\b(is_?admin|isAdmin|is_?owner|isOwner|user_roles?|app_roles?|roles?\s*[:=]|role\s*(===|==|!==)|\.role\b)/
const SELLS = /\b(checkout|add\s?to\s?cart|cart|buy\s?now|subscribe|subscription|pricing\s?plan|order\s?(now|total)|total\s*price)\b/i

export function day100Path({ projectType, files, published, copyTaken }: PathInput): Path {
  const code = codeText(files)
  const website = projectType === 'website'
  const mobile = projectType === 'mobile'
  const mode = dataModeOf(code)
  const hasDatabase = mode === 'database-with-login' || mode === 'database-no-login'
  const hasLogin = hasSignIn(files)
  const wantsData = hasDatabase || !website || looksLikeItNeedsSharedData(code)
  const wantsLogin = !website && wantsData
  const wantsRoles = !website && !mobile && wantsLogin
  const takesMoney = !website && !mobile && (SELLS.test(code) || !!text(files[CLIENT_PATH]))

  const steps: Step[] = []
  if (wantsData) steps.push({ id: 'data', title: 'Keep your records in a database', why: 'Until then, what people enter disappears when the page reloads, and nobody else can see it.', done: hasDatabase, action: { kind: 'supabase' } })
  if (wantsLogin) steps.push({ id: 'login', title: 'Add sign-in', why: 'So each person sees only their own records, and you can tell who did what.', done: hasLogin, action: { kind: 'supabase' } })
  if (wantsRoles) steps.push({ id: 'roles', title: 'Add owner, staff and customer roles', why: 'So staff can do their work without seeing everything, and customers see only their own.', done: ROLES.test(code), action: { kind: 'prompt', text: 'Add roles: an owner who can see and change everything, staff who work on their own tasks, and customers who see only their own records. Keep the rules in the database, not only on the screen, and give the owner a page the others cannot open.' } })
  if (takesMoney) steps.push({ id: 'payments', title: 'Take real payments', why: 'With your own Razorpay, Stripe or Dodo account. Prices are set on the server, so nobody can change them.', done: !!text(files[CLIENT_PATH]), action: { kind: 'tab', tab: 'connectors' } })
  steps.push({ id: 'publish', title: 'Publish it', why: 'Until you publish, only you can open it.', done: published, action: { kind: 'publish' } })
  if (hasDatabase) steps.push({ id: 'copy', title: 'Take a copy with you', why: 'Your app and records in one file. You can leave with it and come back with no hassle.', done: copyTaken, action: { kind: 'supabase' } })

  const done = steps.filter(s => s.done).length
  return { steps, done, total: steps.length, next: steps.find(s => !s.done) ?? null }
}

const COPY_KEY = (projectId: string) => `wyber_exit_copy_${projectId}`
export function copyWasTaken(projectId: string | undefined): boolean {
  try { return !!projectId && typeof localStorage !== 'undefined' && localStorage.getItem(COPY_KEY(projectId)) === '1' } catch { return false }
}
export function rememberCopyTaken(projectId: string): void {
  try { localStorage.setItem(COPY_KEY(projectId), '1') } catch { /* storage blocked: the step just stays open */ }
}
