// Everything the bridge remembers lives on disk, so a restart loses nothing:
//   data/pending/<id>.jpg   the photo, waiting for the next flush
//   data/pending/<id>.json  who sent it and when
//   data/state.json         ids already uploaded, and the last flush time
import fs from 'node:fs'
import path from 'node:path'
import { config } from './config.mjs'

export function ensureDirs() {
  fs.mkdirSync(config.pendingDir, { recursive: true })
  fs.mkdirSync(config.authDir, { recursive: true })
}

const emptyState = { processed: [], failed: {}, lastFlushAt: null, linkedAt: null }

export function readState() {
  try {
    return { ...emptyState, ...JSON.parse(fs.readFileSync(config.statePath, 'utf8')) }
  } catch {
    return { ...emptyState }
  }
}

export function writeState(state) {
  // Written via a temp file: a crash mid-write must not leave a corrupt state.
  const tmp = `${config.statePath}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2))
  fs.renameSync(tmp, config.statePath)
}

export function alreadyProcessed(state, id) {
  return state.processed.includes(id)
}

export function markProcessed(state, id) {
  state.processed.push(id)
  if (state.processed.length > config.processedHistory) {
    state.processed = state.processed.slice(-config.processedHistory)
  }
  delete state.failed[id]
  writeState(state)
}

export function markFailed(state, id, error) {
  const prev = state.failed[id] || { attempts: 0 }
  state.failed[id] = { attempts: prev.attempts + 1, lastError: String(error).slice(0, 300) }
  writeState(state)
  return state.failed[id].attempts
}

export function queuePhoto(id, bytes, meta) {
  const jpg = path.join(config.pendingDir, `${id}.jpg`)
  const json = path.join(config.pendingDir, `${id}.json`)
  if (fs.existsSync(jpg)) return false
  fs.writeFileSync(jpg, bytes)
  fs.writeFileSync(json, JSON.stringify(meta, null, 2))
  return true
}

export function listPending() {
  if (!fs.existsSync(config.pendingDir)) return []
  return fs
    .readdirSync(config.pendingDir)
    .filter((f) => f.endsWith('.jpg'))
    .map((f) => {
      const id = f.slice(0, -4)
      const jsonPath = path.join(config.pendingDir, `${id}.json`)
      let meta = {}
      try {
        meta = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
      } catch {
        /* a photo with no sidecar still uploads */
      }
      return { id, jpgPath: path.join(config.pendingDir, f), meta }
    })
    .sort((a, b) => String(a.meta.sentAt).localeCompare(String(b.meta.sentAt)))
}

export function dropPending(id) {
  for (const ext of ['.jpg', '.json']) {
    const p = path.join(config.pendingDir, `${id}${ext}`)
    if (fs.existsSync(p)) fs.unlinkSync(p)
  }
}

export function parkPending(id) {
  const parked = path.join(config.dataDir, 'parked')
  fs.mkdirSync(parked, { recursive: true })
  for (const ext of ['.jpg', '.json']) {
    const from = path.join(config.pendingDir, `${id}${ext}`)
    if (fs.existsSync(from)) fs.renameSync(from, path.join(parked, `${id}${ext}`))
  }
}
