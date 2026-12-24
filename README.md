# Pinclips ✨ — Your social world

Ek casual, **liquid-glass** social app (photos, vibes, clips aur Pinclips) — Next.js 16 + PostgreSQL + Drizzle ORM.
UI "Pulse · Liquid Glass Dashboard" ke design par bana hai: animated colour blobs, glass cards, aur wo signature
**liquid pill** jo sidebar / mobile tab bar / segmented controls me stretch-pinch hoke move karti hai.

> Ye Instagram ka copy nahi hai — naam, bhasha (Hinglish) aur design apna hai. Features wahi jo ek social app me chahiye.

## ✨ Features

| Area | Kya kya hai |
| --- | --- |
| **Auth** | Signup / login / logout, secure httpOnly session cookie, scrypt password hashing |
| **Feed** | Infinite scroll, multi-photo/video carousel (swipe), double-tap like + heart burst, save, share, caption `#hashtags` `@mentions` `links`, filters, location |
| **Vibes (stories)** | 24h vibes, seen/unseen rings, progress bars, tap/hold/keys navigation, camera recording with face-tracked AR effects, reply via DM, like, viewers list, photo / video / text-gradient vibes, delete |
| **Highlights** | Purani vibes se profile highlights banao / hatao |
| **Clips (reels)** | Vertical snap-scroll, autoplay-in-view, mute toggle, double-tap like, progress bar, on-device face-tracked AR effects (shades, cat ears, puppy), follow, comments, share |
| **Create** | Post (10 tak photos/videos, drag & drop, filters, caption, location, hide likes, comments off), Vibe, Clip — client-side image compression + upload progress; AR face effects (Shades, Cat ears, Puppy) in camera recorder |
| **Comments** | Replies (threaded), comment likes, delete (own / post owner), mentions |
| **Explore & Search** | Mosaic grid, trending tags, suggestions, live search (people + tags), recent searches, `⌘K` / `/` shortcut, hashtag pages |
| **Messages** | One-to-one DMs and group chats (up to 32 members), group admins, add/remove/leave members, text/photo/video messages, reactions, unread counts, read tracking, seen receipts, post/audio sharing in DMs, unsend, typing indicator and vibe replies |
| **Live rooms** | Host-to-viewer WebRTC video/audio broadcast with signalling, live links, viewer count and up to 4 concurrent viewers |
| **Shopping links** | Product tags on posts and clips with product name, optional price and secure external seller URL; checkout remains on the seller site |
| **Push notifications** | Web Push for supported browsers and installed PWAs, with VAPID encryption and per-device subscription management |
| **Activity** | Likes, comments, replies, mentions, follows, follow requests (confirm / delete), unread badge |
| **Profile** | Stats, followers/following lists, Posts / Clips / Saved / Tagged tabs, bio links, verified badge, private accounts, follow requests |
| **Safety** | Private account, block / unblock, report, hide like counts, comments off; browser push notifications for supported events |
| **Settings** | Edit profile + avatar upload, password change, accent colours (5 themes), calm mode (kam animations), blocked list, delete account, per-device Web Push enable/disable |
| **Performance** | `content-visibility` on feed cards, lightweight glass on lists, native scroll-snap carousels, optimistic UI, lazy media, IntersectionObserver-driven video |

Demo seed data is disabled in production. For local development only, set `ENABLE_DEMO_SEED=true` before starting the app; seeded demo accounts use the sample password `pulse123` and must never be enabled on a public deployment.

## 🧱 Stack

- **Next.js 16** (App Router, Turbopack) · **React 19** · TypeScript
- **PostgreSQL** + **Drizzle ORM** (`src/db/schema.ts`)
- Plain CSS (liquid glass design system in `src/app/globals.css`) + Tailwind v4 baseline
- Koi external UI library nahi — icons, modals, carousel, story viewer sab custom

## 🚀 Local setup

```bash
# 1. dependencies
npm install

# 2. database (Postgres chalna chahiye)
cp .env.example .env            # DATABASE_URL apne hisaab se badlo
npm run db:push                 # tables ban jayenge

# 3. run
npm run dev                     # http://localhost:3000
# production:  npm run build && npm start
```

Production requires a configured `DATABASE_URL`. Demo data is opt-in for local development only. Production media storage must be a persistent object store; local `./uploads` is for development only.
Local development uploads `./uploads` folder me jaate hain (gitignored) aur `/api/media/<file>` se serve hote hain. Do not use local disk uploads in serverless production.

### 📦 Source ZIP (phone se code lena ho to)

App chalte waqt `GET /api/source` poore project ka ZIP deta hai (sirf source + configs, `node_modules`/`.env`/uploads ke bina) — chal raha preview bhi isi URL se le sakte ho.

## 🗂️ Structure

```
src/
  app/
    (app)/            feed, explore, clips, messages, activity, [username], p/[id], tag/[tag], settings
    login/            auth screen
    api/              [[...path]] catch-all router, upload, media, health
  components/         Shell, Liquid (pill), PostCard, PostModal, StoryViewer, CreateModal, ...
  server/             auth, registry (tiny router), h_core / h_posts / h_social handlers, seed
  db/schema.ts        Drizzle tables
  lib/                client helpers, hooks, shared types
```

## 📤 GitHub pe daalna

```bash
git init
git add .
git commit -m "Pinclips: liquid glass social app"
git branch -M main
git remote add origin https://github.com/<tumhara-username>/gupshup.git
git push -u origin main
```

`.env`, `uploads/`, `node_modules/` aur `.next/` already `.gitignore` me hain.

## ⚠️ Notes

- Seed images/videos Pexels se aate hain (internet chahiye). Apni uploads local `uploads/` me rehti hain — production me persistent disk / S3-style storage use karo.
- Group chats are available after applying `supabase/migrations/20261224010000_group_chats.sql`. Local development can create the same tables from `src/db/schema.ts` with `npm run db:push`.
- Web Push notifications support browsers/PWAs. Apply `supabase/migrations/20261224020000_web_push.sql`, run `npm run generate:vapid-keys`, and configure `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_JWK`, and `WEB_PUSH_SUBJECT` as encrypted server-side environment variables. The private JWK must never be exposed to client code. Native iOS/Android push (APNs/FCM) is separate and not included.
- Shoppable post/clip product tags with external seller links are available; in-app product catalogs, checkout and payment processing are not implemented. Advanced third-party AR lenses/face beautification and in-app shopping catalog/checkout/payment processing are not implemented. Face-effect tracking runs on-device; the MediaPipe package may send usage/performance metrics as described in its [privacy notice](https://goo.gle/mediapipe-privacy).
- Chat/notifications polling se update hote hain (2.5s chat, 12s counts) — simple aur reliable.


## Pinclips production storage

Media uploads use the private Supabase Storage bucket `pixora-media`. The bucket is limited to 50 MB per object and accepts only supported image/video MIME types. The application proxies media reads through its authenticated server route; do not make this bucket public.

Required server-only environment variables:
- `SUPABASE_URL`: Pinclips Supabase project URL.
- `SUPABASE_SECRET_KEY`: Supabase secret key. Keep it server-side only; never prefix it with `NEXT_PUBLIC_`, commit it, or expose it to browser code.

For local development, place these values in an untracked `.env.local`. For deployment, configure them as encrypted server-side secrets in the hosting platform. Uploads return HTTP 503 until both are configured.


## Cloudflare deployment architecture

The Next.js application is prepared for the Cloudflare OpenNext adapter. The Next.js server is packaged as a Cloudflare Pages advanced-mode `_worker.js` using OpenNext. Pages keeps the public `pages.dev` address while its Worker runtime handles SSR and API routes directly. The Pages project receives the existing Cloudflare Hyperdrive binding `HYPERDRIVE` to reach the Pinclips Supabase PostgreSQL database.

Cloudflare build files:
- `wrangler.worker.jsonc`: OpenNext build configuration and Hyperdrive binding used by local preview/CI.
- `open-next.config.ts`: OpenNext adapter.
- `public/_headers`: immutable caching for hashed Next.js static assets.

The Cloudflare Pages project `pixora` is linked to this repository at `pixora-diy.pages.dev`. Production deployments are enabled after the OpenNext Pages advanced-mode package passed CI. The Pages project runs the Next.js Worker itself; no public `workers.dev` address is required.


For local OpenNext development, add `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` to your untracked `.dev.vars` and set it to the same local Postgres URL as `DATABASE_URL`. CI supplies this value automatically using its temporary Postgres service.
\n\n## Group chat and Web Push database setup\n\nApply the new migrations to the same PostgreSQL database used by the app before using these features:\n\n- `supabase/migrations/20261224010000_group_chats.sql`\n- `supabase/migrations/20261224020000_web_push.sql`\n\nGenerate VAPID keys with `npm run generate:vapid-keys`, then set `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_JWK`, and `WEB_PUSH_SUBJECT` as server-only deployment secrets. Never expose the private JWK to client code. Each user must enable notifications separately on each supported browser/device from Settings.\n