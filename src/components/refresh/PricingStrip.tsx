import Link from 'next/link'
import { PLAN_FACTS, type PlanFacts } from '@/lib/plans'
import { formatPrice, type Currency } from '@/lib/currency'
import { ArrowChip } from './Arrow'

/** Prices on the homepage, in the visitor's own currency (rupees for India, dollars elsewhere). Four plans either way. */
export function PricingStrip({ currency }: { currency: Currency }) {
  const inr = currency === 'INR'
  const ids: PlanFacts['id'][] = inr ? ['spark', 'starter', 'builder', 'pro'] : ['free', 'starter', 'builder', 'pro']
  return (
    <section className="rf-pricing rf-wrap" aria-labelledby="rf-pricing-h">
      <p className="rf-eyebrow">Pricing</p>
      <h2 id="rf-pricing-h" className="rf-sec-h">Pay for what you build.</h2>
      <p className="rf-pricing-lede">Credits, not seats. The cost of every build is shown before it runs.{inr ? ' Plans are billed in rupees, with UPI.' : ''}</p>
      <div className="rf-plans">
        {ids.map(id => {
          const p = PLAN_FACTS[id]
          const price = inr ? p.annualPriceINR : p.annualPrice
          return (
            <article key={id} className="rf-plan">
              <h3>{p.name}</h3>
              <p className="rf-plan-price">{price == null ? (inr ? '₹0' : '$0') : formatPrice(price, currency)}<span>{price == null ? ' to start' : '/mo, billed yearly'}</span></p>
              <p className="rf-plan-cr">{p.credits.toLocaleString('en-US')} credits{price == null ? ', one time' : ' each month'}</p>
            </article>
          )
        })}
      </div>
      <Link className="rf-btn rf-plan-link" href="/pricing">See every plan and top-up <ArrowChip /></Link>
    </section>
  )
}
