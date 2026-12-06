# Frontend Deployment Guide

The storefront and the backoffice are one Nuxt application. It is rendered on the server and talks to
the Django API from the browser only — there is no server-side data fetching, so one public API origin
is enough and no internal host alias is needed.

## Prerequisites

- Node 22 LTS (Nuxt 4 requires 20.19+ or 22.12+).
- A deployed backend. See `backend/docs/DEPLOYMENT.md`.

## Environment

| Variable | Production value |
|---|---|
| `NUXT_PUBLIC_API_BASE` | Public HTTPS origin of the API, e.g. `https://api.example.com`, no trailing slash |
| `NUXT_PUBLIC_MOCK_PAYMENT` | `false` |
| `NUXT_PUBLIC_MOCK_OTP` | `false` |

Both mock flags must stay off. A production build refuses to compile with either enabled
(`nuxt.config.ts`) and the app refuses to boot with either enabled (`app/api/config.ts`). Do not
weaken those guards.

`NUXT_PUBLIC_API_BASE` is read at runtime by the Node server, so changing it needs a restart, not a
rebuild. In the static build below it is baked in at build time instead.

## Build and run

```bash
npm ci
npm run build
node .output/server/index.mjs
```

The server listens on `PORT` (default 3000) and `HOST` (default `0.0.0.0`). Put it behind a reverse
proxy that terminates TLS.

To ship the app as static files instead:

```bash
npm run generate
```

The output is `.output/public`, servable from any static host. The trade-off is that every
`NUXT_PUBLIC_*` value is fixed at build time, so a different API origin means a different build.

## What the backend has to allow

- `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` must list the frontend origin exactly, scheme and
  port included. Credentialed requests are used, so a wildcard will not work.
- Backoffice authentication is a Django session cookie sent with `credentials: 'include'`
  (`app/api/client.ts`). Keep the frontend and the API on the same registrable domain, or the cookie
  needs `SameSite=None; Secure` on the backend. The customer storefront uses a bearer JWT and is
  unaffected by this.

## Media

Product, category and CMS images arrive as `/media/...` and are rewritten against
`NUXT_PUBLIC_API_BASE` in `app/api/media.ts` before any store sees them. The **API origin** therefore
has to serve `/media/`. Django does that only when `DEBUG=True`; with `DEBUG=False` put nginx, or a
bucket plus a proxy rule, in front of it. The same applies to `/static/`.

## Server-sent events

The customer order stream (`/orders/{pk}/stream/`) and the backoffice live stream
(`/backoffice/orders/live/stream/`) are long-lived `text/event-stream` responses. The backend sends
`Cache-Control: no-cache` and `X-Accel-Buffering: no` and writes a comment frame every 15 seconds.
Whatever proxy sits in front of the API must pass those headers through and hold the connection open
longer than the keepalive — with nginx, `proxy_buffering off;` and `proxy_read_timeout 3600s;`.

## Smoke test after a deploy

1. `GET /health/` on the API returns `{"success": true, ...}`.
2. `/menu` lists products that exist in the database.
3. OTP login delivers a real SMS. With `DEBUG=False` and no `SMS_IR_API_KEY` / `SMS_IR_SENDER` the
   backend logs the message instead of sending it and login cannot succeed.
4. Checkout reaches Zarinpal and returns to `/payment/result` with the order id.
5. `/backoffice/login` opens the orders list, and a new order appears in it without a page reload.
