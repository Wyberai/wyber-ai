// One entry point for every action: the id picks the runner. An unknown id throws, so nothing runs and nothing is charged.
import { actionById } from './registry'
import { accessibilityCheck, authReview, costEstimate, envDoctor, linksAndForms, responsiveCheck, secretsSweep } from './static-checks'
import { attackMyApp, dependencyAudit, trafficReadiness, type AttackProbe, type Fetcher } from './network'
import { launchKit, releaseNotes, seedData, writeTests, type Generate } from './ai-actions'
import { dataReadiness } from './data-ready'
import { paymentsReadiness } from './payments-ready'
import { businessReadiness } from './business-ready'
import { browserRun, type Browse } from './browser-run'
import { teamCrm } from './team-crm'
import { privacyMap } from './privacy-map'
import { finish, type ActionContext, type ActionResult } from './types'

export interface RunDeps { generate?: Generate; probe?: AttackProbe; fetcher?: Fetcher; browse?: Browse }

export async function runAction(id: string, ctx: ActionContext, deps: RunDeps = {}): Promise<ActionResult> {
  const def = actionById(id)
  if (!def || def.opens) throw new Error(`Unknown action: ${id}`)
  if (def.needsPublished && !ctx.publishedUrl) throw new Error('Publish the project first, so there is a live address to check.')
  const need = (): Generate => { if (!deps.generate) throw new Error('The AI service is not available right now.'); return deps.generate }
  switch (id) {
    case 'attack': return attackMyApp(ctx, deps.probe)
    case 'secrets-sweep': return secretsSweep(ctx)
    case 'deps-audit': return dependencyAudit(ctx, deps.fetcher)
    case 'auth-review': return authReview(ctx)
    case 'traffic-ready': return trafficReadiness(ctx, deps.probe)
    case 'env-doctor': return envDoctor(ctx)
    case 'cost-estimate': return costEstimate(ctx)
    case 'a11y': return accessibilityCheck(ctx)
    case 'links-forms': return linksAndForms(ctx)
    case 'responsive': return responsiveCheck(ctx)
    case 'tests-gen': return writeTests(ctx, need())
    case 'launch-kit': return launchKit(ctx, need())
    case 'release-notes': return releaseNotes(ctx, need())
    case 'data-ready': return dataReadiness(ctx)
    case 'payments-ready': return paymentsReadiness(ctx)
    case 'seed-data': return seedData(ctx, need())
    case 'business-ready': return businessReadiness(ctx)
    case 'browser-run': return browserRun(ctx, deps.browse)
    case 'team-crm': return teamCrm(ctx)
    case 'privacy-map': return privacyMap(ctx)
    case 'restore-point': return { ...finish('restore-point', 'Named restore point', 'A restore point was saved. Find it in History.', [], [], [], { score: false }), clientAction: 'checkpoint' }
    default: throw new Error(`Unknown action: ${id}`)
  }
}
