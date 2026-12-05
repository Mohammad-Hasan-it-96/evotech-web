# evotech-web

The website and staff dashboard of the **EVOTECH Platform**:

- **Public site** (Arabic first, plus English): products, services, pricing,
  privacy policies, device-app downloads, and shared customer statements (`/s/<token>`).
- **Dashboard** (`/<locale>/dashboard`): clients, subscriptions, products, device-app
  plans, devices, releases (Download Center) and push notifications.
- **`/config/<app>.json`**: the startup config the mobile apps read.

All data comes from the API in the
[`evotech-core`](https://github.com/Mohammad-Hasan-it-96/evotech-core) repo (Laravel).

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 ·
shadcn/ui · next-intl · TanStack Query.

## Quick start

```bash
npm ci
npm run dev        # http://localhost:3000 (redirects to /ar)
```

The API URL comes from `NEXT_PUBLIC_API_URL` (default `http://localhost:8000/api`).
Run `evotech-core` locally on port 8000 to use the dashboard. Its `.env` needs
`CORS_EXTRA_ORIGINS=http://localhost:3000`.

## Checks (all run in CI)

```bash
npx tsc --noEmit
npx eslint src --max-warnings=0
npm run build
```

## Deployment

A push to `main` runs the checks, then deploys to the company VPS through
[`deploy.sh`](deploy.sh). There is no Vercel.
