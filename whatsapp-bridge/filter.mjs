// Decides which incoming messages are receipt photos worth keeping.
//
// Baileys reports how a message reached us in `type`:
//   'notify' — it arrived while the socket was open
//   'append' — it arrived while we were offline, and WhatsApp replayed it
//              when we reconnected
//
// Both carry real photos. Taking only 'notify' loses every photo posted while
// the bridge was down, which is the case this service exists for. See
// node_modules/@whiskeysockets/baileys/lib/Socket/messages-recv.js:681.
//
// normalizeMessageContent() unwraps disappearing, view-once and
// sent-from-another-device envelopes, so a photo inside one still counts.
import { normalizeMessageContent } from '@whiskeysockets/baileys'
import { config } from './config.mjs'

export const CAPTURED_TYPES = new Set(['notify', 'append'])

export function imageOf(m) {
  const content = normalizeMessageContent(m?.message)
  return content?.imageMessage || null
}

export function capturable(type, m) {
  if (!CAPTURED_TYPES.has(type)) return false
  if (m?.key?.remoteJid !== config.groupJid) return false
  return Boolean(imageOf(m))
}
