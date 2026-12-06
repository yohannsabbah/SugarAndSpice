// Checks the parts that do not need WhatsApp: the on-disk queue, the
// never-send-twice rule, the retry/park behaviour and the flush schedule.
//
//   node verify.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-verify-'))
process.env.DATA_DIR = tmp
process.env.GROUP_JID = '120363410975806017@g.us'
process.env.API_URL = 'http://127.0.0.1:9/api/receipts' // nothing listens here
process.env.FLUSH_TIMES = '10:00,15:00,21:00'
process.env.TIME_ZONE = 'Asia/Jerusalem'
process.env.MAX_UPLOAD_ATTEMPTS = '3'
process.env.PROCESSED_HISTORY = '5'

const { config } = await import('./config.mjs')
const store = await import('./store.mjs')
const { dueSlots, describeNextFlush, localNow } = await import('./schedule.mjs')
const { uploadPhoto } = await import('./upload.mjs')
const { capturable } = await import('./filter.mjs')

let pass = 0
let fail = 0
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (ok) {
    pass++
    console.log(`  ok   ${name}`)
  } else {
    fail++
    console.log(`  FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
  }
}

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46])

console.log('\nqueue')
store.ensureDirs()
check(
  'a photo is parked',
  store.queuePhoto('msgA', JPEG, { id: 'msgA', sentAt: '2026-11-11T08:00:00Z', sender: 'Ira' }),
  true,
)
check(
  'the same photo is not parked twice',
  store.queuePhoto('msgA', JPEG, { id: 'msgA', sentAt: '2026-11-11T08:00:00Z', sender: 'Ira' }),
  false,
)
store.queuePhoto('msgB', JPEG, { id: 'msgB', sentAt: '2026-11-10T08:00:00Z', sender: 'Lucie' })
check('pending comes back oldest first', store.listPending().map((p) => p.id), ['msgB', 'msgA'])
check('the sidecar survives', store.listPending()[0].meta.sender, 'Lucie')

console.log('\nnever send twice')
let state = store.readState()
check('a new id is not processed', store.alreadyProcessed(state, 'msgA'), false)
store.markProcessed(state, 'msgA')
check('a sent id is remembered', store.alreadyProcessed(store.readState(), 'msgA'), true)
for (const id of ['1', '2', '3', '4', '5', '6', '7']) store.markProcessed(state, id)
check('history is pruned to the cap', store.readState().processed.length, 5)
check('the oldest ids are dropped first', store.readState().processed, ['3', '4', '5', '6', '7'])

console.log('\nupload failure handling')
let threw = null
try {
  await uploadPhoto({ jpgPath: store.listPending()[0].jpgPath, meta: { sender: 'Lucie' } })
} catch (e) {
  threw = e.message
}
check('a dead endpoint throws rather than losing the photo', typeof threw, 'string')
check('the photo is still parked after a failure', store.listPending().length, 2)

state = store.readState()
check('first failure counts 1', store.markFailed(state, 'msgB', 'boom'), 1)
check('second failure counts 2', store.markFailed(state, 'msgB', 'boom'), 2)
check('third failure reaches the cap', store.markFailed(state, 'msgB', 'boom'), config.maxUploadAttempts)
store.parkPending('msgB')
check('a parked photo leaves the queue', store.listPending().map((p) => p.id), ['msgA'])
check('a parked photo is kept on disk', fs.existsSync(path.join(tmp, 'parked', 'msgB.jpg')), true)

console.log('\nschedule (Asia/Jerusalem, flush at 10:00 / 15:00 / 21:00)')
const at = (iso) => new Date(iso)
// 06:30 Israel = 04:30 UTC in winter.
check('nothing is due before the first slot', dueSlots({ ranSlots: [] }, at('2026-11-11T04:30:00Z')), [])
check(
  'the 10:00 slot is due at 10:30',
  dueSlots({ ranSlots: [] }, at('2026-11-11T08:30:00Z')),
  ['2026-11-11 10:00'],
)
check(
  'a slot already run is not repeated',
  dueSlots({ ranSlots: ['2026-11-11 10:00'] }, at('2026-11-11T08:30:00Z')),
  [],
)
check(
  'a missed slot is caught up after a restart',
  dueSlots({ ranSlots: [] }, at('2026-11-11T14:30:00Z')),
  ['2026-11-11 10:00', '2026-11-11 15:00'],
)
check(
  'only the missed one is caught up',
  dueSlots({ ranSlots: ['2026-11-11 10:00'] }, at('2026-11-11T14:30:00Z')),
  ['2026-11-11 15:00'],
)
check('next flush before the first slot', describeNextFlush(at('2026-11-11T04:30:00Z')), 'today 10:00')
check('next flush after the last slot', describeNextFlush(at('2026-11-11T20:30:00Z')), 'tomorrow 10:00')
check('the day rolls in Israel time, not UTC', localNow(at('2026-11-11T22:30:00Z')).date, '2026-11-12')

console.log('\nwhich messages are captured')
const GROUP = process.env.GROUP_JID
const msg = (jid, content) => ({ key: { id: 'x', remoteJid: jid }, message: content })
const photo = { imageMessage: { mimetype: 'image/jpeg' } }

check('a photo posted while we are connected', capturable('notify', msg(GROUP, photo)), true)
check(
  'a photo replayed after the machine was off',
  capturable('append', msg(GROUP, photo)),
  true,
)
check('a photo inside a disappearing message', capturable('notify', msg(GROUP, {
  ephemeralMessage: { message: photo },
})), true)
check('a photo in another group is ignored', capturable('notify', msg('1111@g.us', photo)), false)
check('a private photo is ignored', capturable('notify', msg('9725@s.whatsapp.net', photo)), false)
check('text in the group is ignored', capturable('notify', msg(GROUP, {
  conversation: 'hello',
})), false)
check('a PDF in the group is ignored', capturable('notify', msg(GROUP, {
  documentMessage: { mimetype: 'application/pdf' },
})), false)
check('an unknown delivery route is ignored', capturable('prepend', msg(GROUP, photo)), false)

fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
