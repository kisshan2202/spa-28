# Spa 28: massage and cupping website

A website for a massage therapist with online booking:

- **Home page**: photo and video slideshow, treatments with prices, gallery, salons with hours and phone numbers, and a WhatsApp button.
- **Booking**: customers pick a treatment, a salon and a day, and see only the times he is free.
  - He is one person, so a booking at one salon also blocks that time at the others.
  - A short break is kept after each booking.
- **WhatsApp alert**: every booking sends a message to his own WhatsApp number.
- **Admin page** at `/admin` (password protected, works on a phone):
  - **Bookings**: new, upcoming and past. Mark each one done, didn't come, or cancelled.
  - **Availability**:
    - usual weekly hours at each salon
    - for any date: a day off, different hours, or busy times
    - booking rules: break after a booking, notice needed, how far ahead people can book
  - **Themes**: four looks (Sand & Clay, Forest Spa, Ocean Calm, Midnight Gold). Preview, then publish to customers.
  - **Treatments** and **Salons & contact**: names, prices, durations, addresses, phone numbers, map links.
  - **Photos & videos**: upload from a phone or add YouTube links, and choose which ones play in the slideshow.
  - **WhatsApp alerts**: his number and CallMeBot key, with a test button.

The business name, treatments, prices, salon and hours start as placeholders ("Healing Hands", Rs prices, Mauritius). Change them all in the admin page.

## Run locally

Needs Node.js 20 or later.

```bash
npm install
```

```bash
ADMIN_PASSWORD=choose-one npm run dev
```

Open http://localhost:3000 for the site and http://localhost:3000/admin for the admin page. Locally, data is kept in `./data`, and photos and videos in `./data/media`.

```bash
npm test
```

## Deploy on Cloud Run

The `Dockerfile` builds and runs the app on port 3000 (Cloud Run sets `PORT`).

Set these on the service (secrets via Secret Manager):

| Name | Value |
|---|---|
| `ADMIN_PASSWORD` (secret) | Password for the admin page. If unset, the admin page is switched off (customers can still book) |
| `ADMIN_SESSION_SECRET` (secret) | Long random string, e.g. `openssl rand -hex 32`. Keeps him logged in across restarts |
| `DATA_STORE` | `firestore` |
| `FIRESTORE_DATABASE_ID` | Your Firestore database name, if not `(default)` |
| `MEDIA_GITHUB_TOKEN` (secret) | GitHub fine-grained key with **Contents: Read and write** on this repository only. Lets the admin page publish photos and videos |
| `TIMEZONE` (optional) | Time zone for bookings. Defaults to `Indian/Mauritius` |

The service account needs **Cloud Datastore User** (`roles/datastore.user`) on the project, and **Secret Manager Secret Accessor** on the secrets.

Without `DATA_STORE=firestore`, bookings and settings are kept in local files, which Cloud Run wipes on every deploy or restart.

Data is in two Firestore collections:
- `spa_settings`: site content, schedule, and private settings (WhatsApp key)
- `spa_days`: one document per date with its bookings, changed in a transaction so two people can't book the same time

### Photos and videos

Uploads are committed to `public/media` in this repository (one commit each time he presses **Save and publish**). They stay live through every deploy. Until the next deploy includes them, the server serves new files straight from GitHub.

Limits: photos are resized in the browser and can be at most 8 MB. Videos can be at most 25 MB, so for longer videos, use YouTube links.

## WhatsApp alerts (CallMeBot)

Alerts use [CallMeBot](https://www.callmebot.com/blog/free-api-whatsapp-messages/). It's free, but it can only message the number that signed up, which is all this needs.

1. On his phone, follow CallMeBot's instructions: add their number to his contacts and send it the activation message on WhatsApp. He gets a reply with his API key.
2. In the admin page, under **WhatsApp alerts**, enter his WhatsApp number (with country code, e.g. `+230 5…`) and the key, then press **Send test**.

The key is stored in the database, not in an environment variable. If an alert fails, the booking still goes through, and the admin page marks that booking's alert as failed.

## Other settings

| Name | Value |
|---|---|
| `TRUST_PROXY` | Number of proxy hops in front of the app. Set automatically to `1` on Cloud Run |
| `MEDIA_GITHUB_REPO` / `MEDIA_GITHUB_BRANCH` | Where photos are committed. Defaults to `kisshan2202/spa-28` / `main` |

## Code

- `server.ts`: the web server
- `server/spa.ts`: the booking and admin API, WhatsApp alerts, photo uploads
- `server/slots.ts`: works out free times; no I/O, tested in `tests/slots.test.ts`
- `server/storage.ts`: Firestore and local-file storage
- `server/adminAuth.ts`: admin password login with a signed cookie and wrong-password limits
- `public/`: the site (`index.html`) and admin page (`admin.html`), plain HTML, CSS and JavaScript
