// An assistant sends one of the site's actions. Goes through the same delivery as a visitor's form (app-connect/handler.deliverEntry),
// but is told the truth about what happened, in words it can pass on to the person: delivered, or why not.
import { createHash } from 'node:crypto'
import { cleanEntry } from '../app-connect/entry'
import { FORM_LIMITS, deliverEntry, type Ctx } from '../app-connect/handler'
import type { ActionManifest } from './manifest'
import { checkArguments } from './tools'

export type SubmitStatus = 'delivered' | 'partly_delivered' | 'not_connected' | 'invalid' | 'rate_limited' | 'duplicate' | 'failed' | 'unavailable'
export interface SubmitResult { status: SubmitStatus; message: string; errors?: string[] }

/** How long the same entry is refused a second time. */
export const DUPLICATE_WINDOW_MS = 10 * 60_000
/** The entry says it came through an assistant, so the owner is never left thinking a person typed it. */
export const VIA_KEY = 'Sent through'
export const VIA_VALUE = 'an AI assistant'

const say = (status: SubmitStatus, message: string, errors?: string[]): SubmitResult => ({ status, message, ...(errors ? { errors } : {}) })

export async function submitAction(ctx: Ctx, input: { projectId: string; action: ActionManifest['actions'][number] | undefined; args: unknown }): Promise<SubmitResult> {
  const { projectId, action } = input
  if (!action) return say('unavailable', 'This site has no such action.')
  if (!action.available) return say('unavailable', action.unavailableReason ?? 'This action is not available.')

  if (!(await ctx.allow(`agent:ip:${projectId}:${ctx.ip}`, FORM_LIMITS.perMinutePerVisitor, 60_000))) return say('rate_limited', 'Too many requests. Wait a minute before trying again.')

  const project = await ctx.store.project(projectId)
  if (!project || !project.is_public || !project.published_url) return say('unavailable', 'This site is not available.')

  const checked = checkArguments(action, input.args)
  if (!checked.ok) return say('invalid', 'Nothing was sent. Fix these and try again.', checked.errors)

  const fields = { ...checked.fields, [VIA_KEY]: VIA_VALUE }
  const entry = cleanEntry(fields)
  if (!entry) return say('invalid', 'Nothing was sent. The business needs a way to reply: give an email, a phone number or a message.', ['Add an email, a phone number or a message.'])

  const fingerprint = createHash('sha256').update(action.id + '\n' + JSON.stringify(Object.entries(checked.fields).sort(([a], [b]) => a.localeCompare(b)))).digest('hex').slice(0, 32)
  if (!(await ctx.allow(`agent:dup:${projectId}:${fingerprint}`, 1, DUPLICATE_WINDOW_MS))) return say('duplicate', 'This exact request was already accepted a moment ago, so it was not sent again. Do not repeat it.')

  const out = await deliverEntry(ctx, project, projectId, entry)
  switch (out.state) {
    case 'not-connected':
      return say('not_connected', 'The business owner has not set up where requests go, so nothing was sent. Tell the person to contact the business another way.')
    case 'day-limit':
      return say('rate_limited', 'This site has reached its limit for today. Nothing was sent. Try again tomorrow or contact the business another way.')
    case 'done':
      if (out.sent === out.wanted) return say('delivered', 'Delivered to the business owner. This is not a confirmation or a booking: the business will reply later using the contact details given. Do not send it again.')
      if (out.sent > 0) return say('partly_delivered', 'Delivered to the business owner in some places, but not all. It is likely to be seen. Do not send it again.')
      return say('failed', 'The request could not be delivered just now and the owner has been told. It will not be retried for about ten minutes. Tell the person to contact the business another way.')
  }
}
