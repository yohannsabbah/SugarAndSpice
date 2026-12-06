import { NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { isAdmin } from '@/lib/admin'
import { buildIntegrateUrl, woltConfigured } from '@/lib/wolt-api/config'
import { STATE_COOKIE, STATE_COOKIE_PATH, STATE_COOKIE_MAX_AGE, appUrl } from '@/lib/wolt-api/callback'

// "Connect to Wolt": sends the owner to Wolt to approve the venue.
export async function GET(req) {
  if (!(await isAdmin())) return NextResponse.redirect(appUrl('/admin/login', req))
  if (!woltConfigured()) return NextResponse.redirect(appUrl('/admin/wolt?wolt_error=config', req))

  const state = randomBytes(16).toString('hex')
  const res = NextResponse.redirect(buildIntegrateUrl({ state, venueName: 'Sugar & Spice' }))
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: STATE_COOKIE_PATH,
    maxAge: STATE_COOKIE_MAX_AGE,
  })
  return res
}
