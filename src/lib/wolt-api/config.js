import 'server-only'

// Wolt partner API hosts per environment. WOLT_ENV picks one. Development
// is Wolt's sandbox (test venue, no real couriers); production is live.
const HOSTS = {
  development: {
    integrate: 'https://developer.development.dev.woltapi.com/integrate',
    token: 'https://integrations-authentication-service.development.dev.woltapi.com/oauth2/token',
    orders: 'https://pos-integration-service.development.dev.woltapi.com',
  },
  production: {
    integrate: 'https://developer.wolt.com/integrate',
    token: 'https://integrations-authentication-service.wolt.com/oauth2/token',
    orders: 'https://pos-integration-service.wolt.com',
  },
}

export function woltUrls(env = process.env.WOLT_ENV) {
  const hosts = HOSTS[env]
  if (!hosts) throw new Error(`WOLT_ENV must be "development" or "production", got "${env}"`)
  return { ...hosts, env }
}

// True when the app has what it needs to start the OAuth flow. The admin
// card uses this to say "not configured" instead of failing.
export function woltConfigured() {
  return Boolean(
    HOSTS[process.env.WOLT_ENV] &&
      process.env.WOLT_CLIENT_ID &&
      process.env.WOLT_CLIENT_SECRET &&
      process.env.WOLT_REDIRECT_URL &&
      process.env.SUPABASE_SECRET_KEY
  )
}

// Settings that do not block connecting but break something later. The
// admin card lists them so a missing secret does not silently drop orders.
const MIN_SECRET_LEN = 32
export function woltConfigWarnings() {
  const warnings = []
  if ((process.env.WOLT_WEBHOOK_SECRET || '').length < MIN_SECRET_LEN)
    warnings.push('WOLT_WEBHOOK_SECRET is not set (or shorter than 32 characters): Wolt order notifications will be rejected and lost.')
  if ((process.env.WOLT_CRON_SECRET || '').length < MIN_SECRET_LEN)
    warnings.push('WOLT_CRON_SECRET is not set (or shorter than 32 characters): the daily keep-alive cannot run.')
  return warnings
}

// The link that sends the owner to Wolt to approve the integration for one
// venue (self-service integration onboarding). redirect_url must be one of
// the URLs registered with Wolt, character for character.
export function buildIntegrateUrl({ state, venueName }) {
  const url = new URL(woltUrls().integrate)
  url.searchParams.set('client_id', process.env.WOLT_CLIENT_ID)
  url.searchParams.set('redirect_url', process.env.WOLT_REDIRECT_URL)
  url.searchParams.set('state', state)
  if (venueName) url.searchParams.set('venue_name', venueName)
  return url.toString()
}
