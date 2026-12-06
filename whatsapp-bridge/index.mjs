// Sugar & Spice — WhatsApp receipts bridge.
//
// Stays connected to WhatsApp all day. WhatsApp pushes each new message down
// an open socket, so nothing is polled. Every photo posted in the invoices
// group is downloaded straight away and parked on disk. Three times a day the
// parked photos are posted to the app's /api/receipts endpoint, which stores
// them, reads them with Claude and blocks duplicates.
//
//   node index.mjs --link        link the phone (QR), then exit
//   node index.mjs               run the bridge
//   node index.mjs --flush-now   upload whatever is parked, then exit
//   node index.mjs --status      print what is parked and when the next flush is
import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys'
import qrTerminal from 'qrcode-terminal'
import QRCode from 'qrcode'
import pino from 'pino'
import fs from 'node:fs'

import { config } from './config.mjs'
import {
  ensureDirs,
  readState,
  writeState,
  alreadyProcessed,
  markProcessed,
  markFailed,
  queuePhoto,
  listPending,
  dropPending,
  parkPending,
} from './store.mjs'
import { uploadPhoto } from './upload.mjs'
import { dueSlots, describeNextFlush, hhmm } from './schedule.mjs'
import { capturable, imageOf } from './filter.mjs'

const MODE = process.argv.find((a) => a.startsWith('--')) || '--run'
const logger = pino({ level: 'silent' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function log(...a) {
  console.log(new Date().toISOString().replace('T', ' ').slice(0, 19), '|', ...a)
}

// ── flushing ───────────────────────────────────────────────────────────────
let flushing = false

async function flush(reason) {
  if (flushing) return
  flushing = true
  try {
    const state = readState()
    const pending = listPending()
    if (!pending.length) {
      log(`flush (${reason}): nothing parked`)
      state.lastFlushAt = new Date().toISOString()
      writeState(state)
      return
    }
    log(`flush (${reason}): ${pending.length} photo(s) to send`)
    let ok = 0
    let failed = 0

    for (const item of pending) {
      try {
        const receiptId = await uploadPhoto(item)
        markProcessed(state, item.id)
        dropPending(item.id)
        ok++
        log(`  sent ${item.meta.sentAt?.slice(0, 10) || '?'} ${item.meta.sender || ''} -> receipt ${receiptId}`)
      } catch (e) {
        const attempts = markFailed(state, item.id, e.message)
        failed++
        log(`  FAILED (${attempts}/${config.maxUploadAttempts}) ${item.id}: ${e.message}`)
        if (attempts >= config.maxUploadAttempts) {
          parkPending(item.id)
          log(`  parked ${item.id} in data/parked — it will not be retried`)
        }
      }
      await sleep(500) // gentle on the app
    }

    state.lastFlushAt = new Date().toISOString()
    writeState(state)
    log(`flush done: ${ok} sent, ${failed} failed, ${listPending().length} still parked`)
  } finally {
    flushing = false
  }
}

// ── whatsapp ───────────────────────────────────────────────────────────────
function attachHandlers(sock, { onQr, onOpen, onClose }) {
  sock.ev.on('connection.update', async (u) => {
    if (u.qr && onQr) await onQr(u.qr)
    if (u.connection === 'open' && onOpen) onOpen()
    if (u.connection === 'close' && onClose) {
      onClose(u.lastDisconnect?.error?.output?.statusCode)
    }
  })
}

// Only this group, only photos. Everything else on the account is ignored.
// capturable() takes both live and replayed-after-downtime messages, so a
// photo posted while this machine was off is still caught on reconnect.
function watchMessages(sock) {
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    for (const m of messages) {
      if (!capturable(type, m)) continue
      const img = imageOf(m)

      const id = m.key.id
      const state = readState()
      if (alreadyProcessed(state, id)) continue

      const meta = {
        id,
        sentAt: new Date(Number(m.messageTimestamp?.low ?? m.messageTimestamp ?? 0) * 1000).toISOString(),
        sender: m.pushName || m.key.participant || null,
        caption: img.caption || null,
        // 'append' means WhatsApp replayed it to us after downtime.
        route: type,
      }

      try {
        const bytes = await downloadMediaMessage(
          m,
          'buffer',
          {},
          { logger, reuploadRequest: sock.updateMediaMessage },
        )
        if (queuePhoto(id, bytes, meta)) {
          const late = type === 'append' ? ' [posted while we were offline]' : ''
          log(`parked photo from ${meta.sender || 'someone'} (${Math.round(bytes.length / 1024)} KB)${late} — next flush ${describeNextFlush()}`)
        }
      } catch (e) {
        log(`could not download a photo from ${meta.sender || 'someone'}: ${e.message}`)
      }
    }
  })
}

async function connect({ allowQr }) {
  ensureDirs()
  const { state: auth, saveCreds } = await useMultiFileAuthState(config.authDir)
  const { version } = await fetchLatestBaileysVersion()

  const sock = makeWASocket({
    auth,
    version,
    logger,
    browser: ['SugarSpice Bridge', 'Safari', '1.0.0'],
    // Never true on an already-linked device: WhatsApp kills the socket (428).
    syncFullHistory: false,
  })
  sock.ev.on('creds.update', saveCreds)

  const outcome = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, code: 'timeout' }), 120000)
    attachHandlers(sock, {
      onQr: async (qr) => {
        if (!allowQr) return
        await QRCode.toFile(config.qrPath, qr, { width: 600, margin: 2 })
        console.log(`\n──── scan this (also saved as ${config.qrPath}) ────`)
        console.log('WhatsApp -> Settings -> Linked devices -> Link a device\n')
        qrTerminal.generate(qr, { small: true })
      },
      onOpen: () => {
        clearTimeout(timer)
        resolve({ ok: true })
      },
      onClose: (code) => {
        clearTimeout(timer)
        resolve({ ok: false, code })
      },
    })
  })

  return { sock, outcome }
}

async function runLink() {
  log('linking — a QR code will appear below')
  const { outcome } = await connect({ allowQr: true })
  if (!outcome.ok) {
    log(`link failed (${outcome.code}). Run it again.`)
    process.exit(1)
  }
  const state = readState()
  state.linkedAt = new Date().toISOString()
  writeState(state)
  if (fs.existsSync(config.qrPath)) fs.unlinkSync(config.qrPath)
  log('linked. Start the bridge with: npm start')
  process.exit(0)
}

async function runBridge() {
  log(`bridge starting — group ${config.groupJid}`)
  log(`flush times (${config.timeZone}): ${config.flushTimes.map(hhmm).join(', ')}`)

  let backoff = 0
  const dial = async () => {
    const { sock, outcome } = await connect({ allowQr: false })
    if (!outcome.ok) {
      if (outcome.code === DisconnectReason.loggedOut) {
        log('LOGGED OUT — the phone unlinked this device. Run: npm run link')
        process.exit(1)
      }
      backoff = Math.min(60, (backoff || 2) * 2)
      log(`connect failed (${outcome.code}) — retrying in ${backoff}s`)
      await sleep(backoff * 1000)
      return dial()
    }

    backoff = 0
    log('connected — listening. Nothing is polled; WhatsApp pushes to us.')
    watchMessages(sock)

    // One socket lives for as long as WhatsApp allows; when it drops, dial again.
    attachHandlers(sock, {
      onClose: async (code) => {
        if (code === DisconnectReason.loggedOut) {
          log('LOGGED OUT — run: npm run link')
          process.exit(1)
        }
        log(`connection dropped (${code}) — reconnecting`)
        await sleep(3000)
        dial()
      },
    })
  }

  await dial()

  // The schedule runs independently of the socket: a flush can still happen
  // while WhatsApp is reconnecting, because the photos are already on disk.
  setInterval(async () => {
    const state = readState()
    const due = dueSlots(state)
    if (!due.length) return
    const latest = due[due.length - 1]
    await flush(`scheduled ${latest.slice(11)}`)
    const after = readState()
    after.ranSlots = [...(after.ranSlots || []), ...due].slice(-30)
    writeState(after)
  }, 30000)

  setInterval(() => {
    const n = listPending().length
    log(`idle — ${n} photo(s) parked, next flush ${describeNextFlush()}`)
  }, 15 * 60 * 1000)
}

function runStatus() {
  const state = readState()
  const pending = listPending()
  console.log(`group:        ${config.groupJid}`)
  console.log(`api:          ${config.apiUrl}`)
  console.log(`flush times:  ${config.flushTimes.map(hhmm).join(', ')} (${config.timeZone})`)
  console.log(`linked at:    ${state.linkedAt || 'never — run: npm run link'}`)
  console.log(`last flush:   ${state.lastFlushAt || 'never'}`)
  console.log(`next flush:   ${describeNextFlush()}`)
  console.log(`parked now:   ${pending.length}`)
  console.log(`uploaded:     ${state.processed.length} (remembered)`)
  const failed = Object.keys(state.failed || {}).length
  if (failed) console.log(`failing:      ${failed} — see data/state.json`)
  for (const p of pending.slice(0, 10)) {
    console.log(`   ${p.meta.sentAt?.slice(0, 16) || '?'}  ${p.meta.sender || ''}`)
  }
}

process.on('SIGINT', () => {
  log('stopping')
  process.exit(0)
})

ensureDirs()
if (MODE === '--link') await runLink()
else if (MODE === '--flush-now') {
  await flush('manual')
  process.exit(0)
} else if (MODE === '--status') runStatus()
else await runBridge()
