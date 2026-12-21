# Deploying Nine Lives Bookshelf

Nine Lives Bookshelf is one container (FastAPI serves the API and the frontend) plus
a PostgreSQL database. It honours the host-injected `PORT` and reads
`DATABASE_URL` from the environment.

> **Accounts:** Nine Lives Bookshelf requires login; each user has their own
> bookshelf. Registration is invite-only by default — set
> `REGISTRATION_OPEN=true` in the environment only while inviting someone,
> then unset it to close registration again.

## Option A — Free: Render + Neon

1. Create a free Postgres project at neon.tech and copy its connection
   string (it looks like `postgresql://…neon.tech/…?sslmode=require`).
2. In Render: **New → Blueprint**, select this repository. `render.yaml`
   defines the free Docker web service.
3. When prompted, paste the Neon connection string as `DATABASE_URL`.
4. Deploy. You get an HTTPS URL like `https://nine-lives-bookshelf.onrender.com`.

Free-tier trade-off: the Render service sleeps after ~15 minutes idle and
takes about a minute to wake. Neon free Postgres does not expire, unlike
Render's free Postgres (30 days), which is why the database lives on Neon.

## Option B — Always-on: Railway (~$5/month)

Railway Hobby is $5/month including $5 of usage. Create a project from
this repo (it uses the root `Dockerfile`), add a Postgres database in the
same project, and set `DATABASE_URL` on the app service to the database's
connection string. No sleeping.

## Use it like an app

- **iPhone:** open the live URL in Safari → Share → *Add to Home Screen*.
  Nine Lives Bookshelf is an installable PWA (manifest + service worker + icons).
- **Android APK:** an APK is just a wrapper around the live site, so the
  site must be live on HTTPS first. Then go to pwabuilder.com, enter the
  URL, and generate the Android package (a Trusted Web Activity). It also
  gives you an `assetlinks.json` to serve at `/.well-known/assetlinks.json`
  so the app opens full-screen. Publishing to Google Play additionally
  needs a one-time $25 developer account; sideloading the APK does not.
- **iOS App Store:** needs an Apple Developer account ($99/year) and a Mac
  to build/submit. The PWA home-screen install gives the same experience
  for personal use without that cost.
