import fs from 'node:fs'
import { config } from './config.mjs'

// Keeps the admin page readable: "whatsapp 2026-11-11 Ira.jpg".
function fileNameFor(meta) {
  const day = (meta.sentAt || '').slice(0, 10) || 'undated'
  const who = String(meta.sender || 'unknown')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 40)
  return `whatsapp ${day} ${who || 'unknown'}.jpg`
}

// Posts one photo to the app's existing receipts endpoint — the same one the
// employee screen uses. The app stores it, reads it with Claude and blocks
// duplicates by SHA-256, so a repeated send is harmless.
export async function uploadPhoto({ jpgPath, meta }) {
  const bytes = fs.readFileSync(jpgPath)
  const form = new FormData()
  form.append('photo', new Blob([bytes], { type: 'image/jpeg' }), 'receipt.jpg')
  form.append('fileName', fileNameFor(meta))

  const res = await fetch(config.apiUrl, { method: 'POST', body: form })
  const text = await res.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    body = { raw: text.slice(0, 300) }
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.error || body.raw || 'upload failed'}`)
  if (!body.id) throw new Error(`No receipt id in response: ${text.slice(0, 200)}`)
  return body.id
}
