@AGENTS.md

# CLAUDE.md — evotech-web

This file provides guidance to Claude Code (claude.ai/code) when working in this repository.

## What this is

`evotech-web` is the **frontend** of the EVOTECH Platform: the public marketing site
(products, services, pricing, per-product privacy policies, device-app downloads) **and**
the staff dashboard. The Laravel API lives in the sibling `evotech-core` repo.
Architecture is governed by `evotech-core/docs/ARCHITECTURE.md` (§8 Frontend) and
`evotech-core/docs/ROADMAP.md` + `ROADMAP-DASHBOARD.md`; ADR 0001 records the
decoupled/single-domain/self-hosted decision. ADR numbers cited in code comments refer to
`evotech-core/docs/adr/`.

## Commands

```bash
npm ci                              # install — never `npm install` (it rewrites package-lock.json)
npm run dev                         # Dev server (Turbopack) → http://localhost:3000
npm run build                       # Production build
npm run start                       # Serve the production build
npx tsc --noEmit                    # Typecheck   ┐
npx eslint src --max-warnings=0     # Lint        ├ the CI gates (.github/workflows/deploy.yml)
npm run build                       # Build       ┘
```

There are no tests. Warnings fail CI lint, so `npm run lint` passing is not enough.

## Layout

- `src/app/[locale]/(marketing)/` — public pages: `products/[slug]`, `services`, `pricing`,
  `about`, `contact`, `privacy/[product]`, and `s/[token]` (shared customer statement).
- `src/app/[locale]/dashboard/` — staff dashboard (see below).
- `src/app/config/[app]/route.ts` — **outside** `[locale]`: serves `/config/<app>.json` to the mobile apps.
- `src/features/<area>/` — screens and dialogs per feature (`dashboard/devices`,
  `dashboard/releases`, …); `app/` pages stay thin and render these.
- `src/lib/` — data access: `api/` (authed dashboard client), `catalog.ts`, `device-apps.ts`,
  `statements.ts` (public server-side fetches), `auth/`.
- `src/content/` — static content and **fallback snapshots** used when the API is down.
- `src/components/ui/` — shadcn/ui (style `new-york`; add with the shadcn CLI).

## Data flow

The API is the source of truth for catalog data. Each public fetch has a fallback so the
marketing site never breaks when the API is down:

| Data | Source | Cache | Fallback |
|---|---|---|---|
| Products + plans | `lib/catalog.ts` → `GET /v1/products` | ISR 300 s | `content/catalog-fallback.ts` |
| Device-app plans + download links | `lib/device-apps.ts` → `/{slug}/getPlans`, `/{slug}/remote-config` | 300 s | "no plans / no download" in the UI |
| Shared statement | `lib/statements.ts` → `GET /v1/statements/{token}` | none (`force-dynamic`) | shown as an expired link |
| App startup config | `app/config/[app]/route.ts` → `/{slug}/remote-config` | 300 s | `content/device-config-fallback.ts`, always 200 |

Rules that are easy to break:
- **`/config/<app>.json` must keep the `.json` suffix.** `src/proxy.ts` skips paths with a
  dot; without it the request is redirected to `/ar/config/...` and the shipped app gets HTML.
  A new app needs an entry in `device-config-fallback.ts` or the route returns 404.
- **`/s/[token]` must never be cached** and carries `no-store` / `no-referrer` / `noindex`
  headers from `next.config.ts`. `/config/*` caching headers are also set there.
- API shapes from `/{slug}/*` are the frozen device-app contract
  (`evotech-core/docs/api/fawateer-device-contract.md`); map them in `lib/`, don't reshape the API.

## Dashboard

Lives under `src/app/[locale]/dashboard/` (path-based; maps to `app.<domain>` at deploy time).
Sections: `clients`, `subscriptions`, `products`, `plans` (device-app plan editor),
`devices` (activate/decline/delete device purchases, referrals, shared statement links),
`releases` (Download Center: upload/import artifacts, publish, archive), `notifications` (FCM push).

- `dashboard/login/` — public login. `dashboard/(app)/` — the protected shell (sidebar +
  topbar); its layout is a **client** component that redirects to login when unauthenticated.
- `dashboard/layout.tsx` wraps everything in `QueryProvider` (TanStack Query) + `AuthProvider`.
- **Auth is token-based** (Sanctum Bearer): `src/lib/auth/` holds token storage
  (localStorage) + `AuthProvider`. `src/lib/api/client.ts` (`apiFetch`) attaches the token and
  throws `ApiError` from the standard `{error:{code,message,details}}` envelope. All
  dashboard endpoints are wrapped in `src/lib/api/resources.ts`; types in `src/lib/api/types.ts`.
  Pass `FormData` as the body for uploads — `apiFetch` leaves its Content-Type unset on purpose.
- API base URL: `NEXT_PUBLIC_API_URL` (defaults to `http://localhost:8000/api`, no `/v1`;
  inlined at build time). `CONFIG_API_URL` overrides it at runtime for the config route only.
- To run against the backend: start the Laravel API (`php artisan serve`, port 8000) +
  `npm run dev`. Login = the admin seeded in core from `ADMIN_EMAIL` / `ADMIN_PASSWORD`
  (defaults `admin@evotech.local` / `password`). Core's `.env` must have
  `CORS_EXTRA_ORIGINS=http://localhost:3000` (it is in core's `.env.example`), or the
  browser blocks the dashboard's API calls.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS v4 · shadcn/ui ·
next-intl (i18n) · next-themes (dark/light) · motion (animations) · lucide-react (icons) ·
TanStack Query · sonner (toasts).

## Architecture notes (read before editing)

- **i18n is first-class.** Locales are `ar` (default, RTL) and `en` (LTR), defined in
  `src/i18n/routing.ts`. Every page route is under `src/app/[locale]/`. The locale prefix is
  always present; `src/proxy.ts` (Next 16's renamed middleware) redirects `/` → `/ar`.
  - Use `Link`, `useRouter`, `usePathname` from **`@/i18n/navigation`** — never
    `next/link` / `next/navigation` directly (they lose the locale).
  - Every page **and** layout must call `setRequestLocale(locale)` before using
    translations, or the route falls back to dynamic rendering instead of SSG.
- **Copy vs. data:** UI chrome + marketing copy → `src/messages/{ar,en}.json` (next-intl).
  Bilingual data is `{ ar, en }` objects (`LocalizedText`), both in `src/content/*.ts` and in
  API responses, resolved with `localized(field, locale)`.
- **Design tokens** live in `src/app/globals.css` (`:root` + `.dark`, oklch). Brand =
  violet/white with a `--brand-2` accent for gradients. **Never hard-code colors** — use
  token-backed classes (`bg-primary`, `text-gradient-brand`, etc.). Light + dark parity is required.
- **RTL:** prefer logical utilities (`ms/me`, `ps/pe`, `start-*`, `end-*`, `border-s/e`) over
  physical (`ml/mr`, `left/right`) so Arabic mirrors correctly. The Sheet has logical `side="start|end"`.
- **Icons in content/API data** are stored as string names and resolved by `src/components/icon.tsx`.

## Deployment

Self-hosted on the company Contabo VPS (no Vercel), shared with an unrelated restaurant
system — don't disturb it (separate Nginx server block + internal port).

**A push to `main` deploys to production.** `.github/workflows/deploy.yml` runs the
typecheck → lint → build gates, then SSHes to the VPS, runs `git pull --ff-only` and
`./deploy.sh`, then checks `/ar` and `/config/fawateer.json` on the public URL.
`deploy.sh` refuses a dirty working tree, runs `npm ci`, builds, restarts `npm start`
with `nohup` on the port the old process used (no PM2), and health-checks locally.
The header of `deploy.sh` explains why each step exists — read it before changing deploy.
