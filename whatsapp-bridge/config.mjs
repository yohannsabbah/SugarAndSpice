import fs from 'node:fs'
import path from 'node:path'

const HERE = path.dirname(new URL(import.meta.url).pathname)

// .env is read by hand so the bridge has no dependency just for this.
const envFile = path.join(HERE, '.env')
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#') || !t.includes('=')) continue
    const i = t.indexOf('=')
    const key = t.slice(0, i).trim()
    if (process.env[key] === undefined) process.env[key] = t.slice(i + 1).trim()
  }
}

function required(name) {
  const v = process.env[name]
  if (!v) {
    console.error(`Missing ${name}. Copy .env.example to .env and fill it in.`)
    process.exit(1)
  }
  return v
}

// "10:00,15:00,21:00" -> [{h:10,m:0}, ...], in Israel time.
function parseSchedule(raw) {
  const times = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(s)
      if (!m) {
        console.error(`Bad time in FLUSH_TIMES: "${s}". Use HH:MM, e.g. 10:00`)
        process.exit(1)
      }
      return { h: Number(m[1]), m: Number(m[2]) }
    })
  if (!times.length) {
    console.error('FLUSH_TIMES is empty')
    process.exit(1)
  }
  return times.sort((a, b) => a.h - b.h || a.m - b.m)
}

export const config = {
  // The one group the bridge is allowed to read. Everything else is ignored.
  groupJid: required('GROUP_JID'),
  apiUrl: required('API_URL'),

  flushTimes: parseSchedule(process.env.FLUSH_TIMES || '10:00,15:00,21:00'),
  timeZone: process.env.TIME_ZONE || 'Asia/Jerusalem',

  dataDir: process.env.DATA_DIR || path.join(HERE, 'data'),
  get authDir() {
    return path.join(this.dataDir, 'auth')
  },
  get pendingDir() {
    return path.join(this.dataDir, 'pending')
  },
  get statePath() {
    return path.join(this.dataDir, 'state.json')
  },
  get qrPath() {
    return path.join(this.dataDir, 'qr.png')
  },

  // A photo that keeps failing to upload is parked rather than retried forever.
  maxUploadAttempts: Number(process.env.MAX_UPLOAD_ATTEMPTS || 5),
  // How many message ids to remember, so the same photo is never re-sent.
  processedHistory: Number(process.env.PROCESSED_HISTORY || 5000),
}

export const HERE_DIR = HERE
