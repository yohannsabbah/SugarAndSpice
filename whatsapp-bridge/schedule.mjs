// When to flush. Slot keys are "YYYY-MM-DD HH:MM" in the shop's timezone and
// are recorded once run, so each slot fires once a day. A machine that was off
// over a slot still catches up when it comes back, because that slot has not
// been recorded yet.
import { config } from './config.mjs'

const PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

export function localNow(at = new Date()) {
  const p = Object.fromEntries(PARTS.formatToParts(at).map((x) => [x.type, x.value]))
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    minutes: Number(p.hour) * 60 + Number(p.minute),
  }
}

export const hhmm = (t) => `${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}`

export function dueSlots(state, at = new Date()) {
  const now = localNow(at)
  const ran = new Set(state.ranSlots || [])
  return config.flushTimes
    .filter((t) => now.minutes >= t.h * 60 + t.m)
    .map((t) => `${now.date} ${hhmm(t)}`)
    .filter((key) => !ran.has(key))
}

export function describeNextFlush(at = new Date()) {
  const now = localNow(at)
  const next = config.flushTimes.find((t) => t.h * 60 + t.m > now.minutes)
  return next ? `today ${hhmm(next)}` : `tomorrow ${hhmm(config.flushTimes[0])}`
}
