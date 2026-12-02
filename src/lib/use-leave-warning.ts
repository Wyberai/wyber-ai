'use client'

import { useEffect } from 'react'

// A build is driven from the open page: the page asks the server for each stage in turn. Closing, reloading or leaving the tab
// stops it part-way, after the build has already been charged (a website build was lost this way after 100 credits). While a build
// runs, the browser asks first, so the person can stay.

/** The handler the browser calls before it leaves the page. Kept apart so a test can call it. */
export function leaveWarning(e: { preventDefault: () => void; returnValue?: unknown }): void {
  e.preventDefault()
  e.returnValue = ''
}

export function useLeaveWarning(active: boolean): void {
  useEffect(() => {
    if (!active) return
    window.addEventListener('beforeunload', leaveWarning)
    return () => window.removeEventListener('beforeunload', leaveWarning)
  }, [active])
}
