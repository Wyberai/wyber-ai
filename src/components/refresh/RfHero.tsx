'use client'
import { useCallback, useState, type ReactNode } from 'react'
import { RfPrompt } from './RfPrompt'
import { BuildTheatre } from './BuildTheatre'

/** Holds the one piece of shared state in the hero: the idea being typed, which the Build Theatre builds as you type it. */
export function RfHero({ heading, lede, fine }: { heading: ReactNode; lede: ReactNode; fine: ReactNode }) {
  const [idea, setIdea] = useState('')
  const [auto, setAuto] = useState(true)
  const onIdea = useCallback((v: string) => { setIdea(v); setAuto(false) }, [])
  return (
    <>
      <div className="rf-hero-grid">
        {heading}
        <div>
          {lede}
          <RfPrompt onIdea={onIdea} />
          {fine}
        </div>
      </div>
      <div className="rf-theatre-wrap"><BuildTheatre idea={idea} auto={auto} /></div>
    </>
  )
}
