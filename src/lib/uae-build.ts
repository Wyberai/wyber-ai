// Words for /uae-build, the landing page for the UAE product ads (the free call has /uae-consult). It is the /create page with a UAE
// opening. Every claim is on the live product or the pricing page: four project types, the credit cost shown before a build, the
// Starter price. It never promises a free build, because the 30 free credits do not cover one (see pricing-facts.ts).
import { PLAN_FACTS } from './plans'

export const UAE_BUILD_TITLE = 'Describe your app. See the price before it builds.'
export const UAE_BUILD_DESCRIPTION = `Describe a web app, mobile app, website or SaaS in plain English. WyberAi shows the credit cost before every build. Plans from $${PLAN_FACTS.starter.monthlyPrice} a month.`
export const UAE_BUILD_EYEBROW = 'For UAE businesses and founders'
export const UAE_BUILD_LEDE = `A web app, a mobile app, a website or a SaaS, from one plain-English description. WyberAi shows the credit cost before every build, so you decide first. Plans start at $${PLAN_FACTS.starter.monthlyPrice} a month.`
export const UAE_BUILD_PLACEHOLDER = 'Example: A booking app for my salon with reminders by WhatsApp.'
