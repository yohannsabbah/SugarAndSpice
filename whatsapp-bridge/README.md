# WhatsApp receipts bridge

Watches the **Sugar & spice invoices** WhatsApp group and posts every receipt
photo to the app, three times a day.

## Why it is a separate service

The app runs on Amplify as Lambda functions. Nothing stays running between
requests, so nothing can hold a WhatsApp login. This needs its own always-on
machine. It is deliberately small and dumb: it holds the session, catches
photos, and posts them to the app. All the real work — S3, Claude extraction,
duplicate detection — stays in the app and is untouched.

If this service breaks or the number gets banned, the app is unaffected.

## How it actually works

WhatsApp is **not polled**. The bridge opens one websocket and keeps it open.
WhatsApp pushes each new message down that pipe the moment it is sent, so a
photo is downloaded within seconds of being posted and parked on disk.

The *three times a day* is only the upload schedule. Nothing is ever missed
while waiting, because the photos are already on this machine.

```
WhatsApp group ──push──> bridge ──parks on disk──> 10:00 / 15:00 / 21:00
                                                         │
                                                         ▼
                                            POST /api/receipts  (the app)
                                                         │
                                            S3 + Claude + duplicate check
```

## Setup

```bash
npm install
cp .env.example .env     # fill in API_URL
npm run link             # scan the QR with the phone that is in the group
npm start
```

`npm run link` is needed once. The session is kept in `data/auth` and survives
restarts.

## Commands

| Command | What it does |
|---|---|
| `npm run link` | Link the phone by QR, then exit |
| `npm start` | Run the bridge |
| `npm run status` | What is parked, when the next flush is |
| `npm run flush` | Upload what is parked right now, then exit |

## Deploying to EC2

A `t4g.nano` is enough — the bridge idles at about 150 MB and near-zero CPU.
It does not run a browser.

```bash
# on the instance (Amazon Linux 2023, arm64)
sudo dnf install -y nodejs git
git clone <repo> && cd SugarAndSpice/whatsapp-bridge
npm install --omit=dev
cp .env.example .env && nano .env          # set API_URL
npm run link                                # scan the QR over SSH
```

Then keep it running with systemd:

```ini
# /etc/systemd/system/sugarspice-bridge.service
[Unit]
Description=Sugar & Spice WhatsApp receipts bridge
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=ec2-user
WorkingDirectory=/home/ec2-user/SugarAndSpice/whatsapp-bridge
Environment=DATA_DIR=/var/lib/sugarspice-bridge
ExecStart=/usr/bin/node index.mjs
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

```bash
sudo mkdir -p /var/lib/sugarspice-bridge
sudo chown ec2-user /var/lib/sugarspice-bridge
sudo systemctl enable --now sugarspice-bridge
journalctl -u sugarspice-bridge -f
```

**Point `DATA_DIR` at a path that survives a redeploy.** It holds the session.
Lose it and you have to scan the QR again.

### Back the session up

`data/auth` is the linked-device identity. Copy it somewhere safe so a dead
instance does not mean a new QR scan:

```bash
aws s3 sync /var/lib/sugarspice-bridge/auth s3://<bucket>/bridge-auth/
```

Worth running on a daily cron. Treat that folder like a password — anyone
holding it can read the WhatsApp account.

## What it reads

**Only `GROUP_JID`, and only photos.** The linked account can see every group
on the phone; this service ignores all of them. That filter is in
`watchMessages()` in `index.mjs` and should never be loosened.

## What happens when things go wrong

| Situation | Behaviour |
|---|---|
| Connection drops | Reconnects with backoff, keeps the session |
| Machine was off over a flush time | Catches up on the next check |
| Machine was off when a photo was posted | WhatsApp replays it on reconnect (see below) |
| App returns an error | Retries at the next flush, up to 5 times |
| Still failing after 5 tries | Moved to `data/parked`, logged, not retried |
| The same photo arrives twice | The app blocks it by SHA-256 |
| Phone unlinks the device | Logs `LOGGED OUT` and exits — run `npm run link` |

Nothing is deleted from disk until the app has confirmed a receipt id.

## Known limits

- **It cannot fetch old messages.** A linked device starts empty and WhatsApp
  will not serve history to it. The one-time backfill has to come from a phone
  chat export.
- **A short outage is survivable, a long one is not.** WhatsApp queues what a
  linked device missed and replays it on reconnect, marked `append` rather than
  `notify`. The bridge takes both, so a photo posted while the machine was off
  is still caught. How long WhatsApp holds that queue is not documented —
  treat it as hours or a few days, never weeks. Keep the service running.
- **It is an unofficial client.** WhatsApp's Cloud API cannot read normal
  groups, so there is no supported way to do this. The account running it can
  be banned. That risk sits with whichever number is linked.
- **The sender is recorded as text only** — in the file name, e.g.
  `whatsapp 2026-11-11 Ira.jpg`. It is not matched to an employee record,
  because a wrong attribution would be worse than none.
