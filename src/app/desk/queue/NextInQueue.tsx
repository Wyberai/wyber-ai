'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'

export const QUEUE_KEY = 'desk-queue'

/** On a lead opened from the call queue: where you are, and the way to the next one. */
export default function NextInQueue({ id }: { id: string }) {
  const [ids, setIds] = useState<string[]>([])
  useEffect(() => {
    try { setIds(JSON.parse(sessionStorage.getItem(QUEUE_KEY) ?? '[]')) } catch { setIds([]) }
  }, [])
  const at = ids.indexOf(id)
  if (at < 0) return null
  const next = ids[at + 1]
  return (
    <div className="desk-note desk-row" style={{ justifyContent: 'space-between' }}>
      <span>Call queue: {at + 1} of {ids.length}</span>
      {next
        ? <Link className="desk-btn" data-main="true" href={`/desk/leads/${next}`}>Next lead</Link>
        : <Link className="desk-btn" href="/desk/queue">That was the last one</Link>}
    </div>
  )
}
