import { NextResponse } from 'next/server'
import { isAdmin } from '@/lib/admin'
import { exchangeCode } from '@/lib/wolt-api/tokens'
import { upsertConnection } from '@/lib/db/woltApi'
import { STATE_COOKIE, STATE_COOKIE_PATH, handleCallback, appUrl } from '@/lib/wolt-api/callback'

// Wolt sends the owner back here with ?code=…&state=… after they approve
// the venue. This URL must be registered with Wolt exactly as WOLT_REDIRECT_URL.
export async function GET(req) {
  if (!(await isAdmin())) return NextResponse.redirect(appUrl('/admin/login', req))

  const p = req.nextUrl.searchParams
  const { redirect } = await handleCallback(
    {
      code: p.get('code'),
      state: p.get('state'),
      error: p.get('error'),
      cookieState: req.cookies.get(STATE_COOKIE)?.value ?? null,
    },
    { exchange: (code) => exchangeCode(code), store: { upsertConnection } }
  )

  const res = NextResponse.redirect(appUrl(redirect, req))
  res.cookies.set(STATE_COOKIE, '', { path: STATE_COOKIE_PATH, maxAge: 0 })
  return res
}
