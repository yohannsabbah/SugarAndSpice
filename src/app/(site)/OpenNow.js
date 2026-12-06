'use client'

import { useEffect, useState } from 'react'
import { getOpeningForDay } from '@/lib/openingHours'
import styles from './site.module.css'

function pad(n) {
  return String(n).padStart(2, '0')
}

// Works out the shop's state from the visitor's clock. The server cannot do
// this, because it renders once and caches, so the answer would go stale.
function readState(now) {
  const minutes = now.getHours() * 60 + now.getMinutes()
  const today = getOpeningForDay(now.getDay())

  if (today) {
    const open = today.open[0] * 60 + today.open[1]
    const close = today.close[0] * 60 + today.close[1]
    if (minutes >= open && minutes < close) {
      return { open: true, text: `פתוח עכשיו · עד ${pad(today.close[0])}:${pad(today.close[1])}` }
    }
    if (minutes < open) {
      return { open: false, text: `נפתח היום ב־${pad(today.open[0])}:${pad(today.open[1])}` }
    }
  }

  for (let step = 1; step <= 7; step++) {
    const next = getOpeningForDay((now.getDay() + step) % 7)
    if (next) {
      const names = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
      const dayName = names[(now.getDay() + step) % 7]
      const when = step === 1 ? 'מחר' : `ביום ${dayName}`
      return { open: false, text: `סגור · נפתח ${when} ב־${pad(next.open[0])}:${pad(next.open[1])}` }
    }
  }

  return { open: false, text: 'סגור' }
}

export default function OpenNow() {
  const [state, setState] = useState(null)

  useEffect(() => {
    const tick = () => setState(readState(new Date()))
    tick()
    const id = setInterval(tick, 60_000)
    return () => clearInterval(id)
  }, [])

  // Renders nothing until the browser knows the time, so the server HTML and
  // the first client render always agree.
  if (!state) return null

  return (
    <span className={styles.openChip}>
      <span className={`${styles.dot} ${state.open ? '' : styles.dotClosed}`} />
      {state.text}
    </span>
  )
}
